'use strict';
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const { UserError } = require('./pipeline/engine');
const { listExamples, loadExample, presetFor } = require('./examples');
const { renderMarkdown } = require('./report');

/**
 * @param {{engine, store, sandbox, llm, config}} deps
 */
function createApp(deps) {
  const { engine, store, sandbox, llm, config } = deps;
  const app = express();
  app.disable('x-powered-by');
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'"],
        imgSrc: ["'self'", 'data:'],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        frameAncestors: ["'self'"],
        upgradeInsecureRequests: null,
      },
    },
  }));
  app.use(express.json({ limit: '300kb' }));

  // ---- live runs: events for Server-Sent Events
  const live = new Map(); // id -> {events: [], listeners: Set, done: bool}
  let running = 0;
  const queue = [];
  const maxRuns = Math.max(1, config.maxConcurrentRuns || 2);

  function emit(id, ev) {
    const l = live.get(id);
    if (!l) return;
    const e = Object.assign({ t: Date.now() }, ev);
    l.events.push(e);
    for (const res of l.listeners) res.write(`data: ${JSON.stringify(e)}\n\n`);
  }

  function finishLive(id) {
    const l = live.get(id);
    if (!l) return;
    l.done = true;
    for (const res of l.listeners) res.end();
    l.listeners.clear();
    setTimeout(() => live.delete(id), 10 * 60 * 1000).unref();
  }

  function pump() {
    while (running < maxRuns && queue.length) {
      const job = queue.shift();
      running++;
      job().finally(() => { running--; pump(); });
    }
  }

  app.get('/api/health', (req, res) => {
    res.json({
      ok: true,
      sandbox: sandbox.describe(),
      llm: llm.describe(),
      store: store.kind,
      running, queued: queue.length,
    });
  });

  app.get('/api/examples', (req, res) => res.json(listExamples()));

  app.get('/api/examples/:slug', (req, res) => {
    const e = loadExample(req.params.slug);
    if (!e) return res.status(404).json({ error: 'Example not found' });
    res.json({ slug: e.slug, title: e.title, language: e.language, style: e.style, expect: e.expect, bug: e.bug, teaches: e.teaches, problem: e.problem, code: e.code });
  });

  const limiter = rateLimit({ windowMs: 60 * 1000, limit: config.rateLimitPerMinute || 20, standardHeaders: 'draft-7', legacyHeaders: false, message: { error: 'Too many runs from this address, please wait a minute.' } });

  app.post('/api/runs', limiter, async (req, res) => {
    const b = req.body || {};
    const problem = typeof b.problem === 'string' ? b.problem : '';
    const code = typeof b.code === 'string' ? b.code : '';
    if (!code.trim()) return res.status(400).json({ error: 'Paste the code you want to check.' });
    const language = ['java', 'javascript', 'auto'].includes(b.language) ? b.language : 'auto';
    const exampleSlug = typeof b.exampleSlug === 'string' ? b.exampleSlug : null;
    const preset = exampleSlug ? presetFor(exampleSlug, problem, code) : null;
    if (!preset && !llm.configured && llm.cacheMode !== 'readonly') {
      return res.status(400).json({ error: 'No GenAI model is configured on this server, so only the unedited built-in examples can run. Add LLM_PROVIDER, LLM_MODEL and LLM_API_KEY to .env to check your own code.' });
    }
    const id = crypto.randomBytes(6).toString('hex');
    const firstLine = (problem.split('\n').find((l) => l.trim()) || 'Untitled').replace(/^#+\s*/, '').slice(0, 100);
    const run = {
      _id: id,
      createdAt: new Date(),
      status: 'queued',
      title: firstLine,
      language,
      exampleSlug: preset ? exampleSlug : null,
      input: { problem, code: config.storeCode ? code : '(not stored)', language, functionName: b.functionName || null, tests: b.tests || null, seed: b.seed || null },
      verdict: null,
      result: null,
      error: null,
    };
    await store.save(run);
    live.set(id, { events: [], listeners: new Set(), done: false });
    emit(id, { type: 'queued', position: queue.length + (running >= maxRuns ? 1 : 0) });
    queue.push(async () => {
      run.status = 'running';
      emit(id, { type: 'started' });
      try {
        const result = await engine.check({
          problem, code, language, preset,
          functionName: typeof b.functionName === 'string' && /^[A-Za-z_$][\w$]*$/.test(b.functionName) ? b.functionName : undefined,
          tests: b.tests, seed: b.seed,
        }, (ev) => emit(id, ev));
        run.status = 'done';
        run.verdict = result.verdict;
        run.language = result.language;
        if (result.spec && result.spec.title && result.spec.title !== 'Untitled problem') run.title = result.spec.title;
        run.result = result;
        await store.save(run);
        emit(id, { type: 'done', verdict: result.verdict });
      } catch (e) {
        run.status = 'error';
        run.error = e instanceof UserError ? e.message : 'Something went wrong while checking: ' + e.message;
        await store.save(run).catch(() => {});
        emit(id, { type: 'error', message: run.error });
        if (!(e instanceof UserError)) console.error('[run ' + id + ']', e);
      } finally {
        finishLive(id);
      }
    });
    pump();
    res.status(202).json({ id });
  });

  app.get('/api/runs', async (req, res) => {
    res.json(await store.list(30));
  });

  app.get('/api/runs/:id', async (req, res) => {
    const run = await store.get(req.params.id);
    if (!run) return res.status(404).json({ error: 'Run not found' });
    res.json(run);
  });

  app.get('/api/runs/:id/events', (req, res) => {
    const l = live.get(req.params.id);
    res.set({ 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive', 'x-accel-buffering': 'no' });
    res.flushHeaders();
    if (!l) {
      res.write(`data: ${JSON.stringify({ type: 'gone' })}\n\n`);
      return res.end();
    }
    for (const e of l.events) res.write(`data: ${JSON.stringify(e)}\n\n`);
    if (l.done) return res.end();
    l.listeners.add(res);
    const ping = setInterval(() => res.write(': ping\n\n'), 15000);
    req.on('close', () => { clearInterval(ping); l.listeners.delete(res); });
  });

  app.get('/api/runs/:id/report.md', async (req, res) => {
    const run = await store.get(req.params.id);
    if (!run || !run.result) return res.status(404).send('Report not ready');
    res.set('content-type', 'text/markdown; charset=utf-8');
    res.set('content-disposition', `attachment; filename="doublecheck-${run._id}.md"`);
    res.send(renderMarkdown(run));
  });

  app.get('/api/runs/:id/report.json', async (req, res) => {
    const run = await store.get(req.params.id);
    if (!run || !run.result) return res.status(404).json({ error: 'Report not ready' });
    res.set('content-disposition', `attachment; filename="doublecheck-${run._id}.json"`);
    res.json(run);
  });

  app.use(express.static(path.resolve(__dirname, '..', 'public'), { extensions: ['html'], maxAge: '1h' }));

  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err && err.type === 'entity.too.large') return res.status(413).json({ error: 'Request too large (limit 300 KB).' });
    if (err && err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON body.' });
    console.error(err);
    res.status(500).json({ error: 'Internal error' });
  });

  return app;
}

module.exports = { createApp };
