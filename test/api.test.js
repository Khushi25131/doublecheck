'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { createApp } = require('../src/app');
const { Engine } = require('../src/pipeline/engine');
const { LlmClient } = require('../src/llm/client');
const { MemoryStore } = require('../src/store');
const { loadExample } = require('../src/examples');
const { testSandbox } = require('./helpers');

async function withServer(fn) {
  const sandbox = testSandbox();
  const llm = new LlmClient({ provider: 'openai', model: '', cacheMode: 'off' });
  const app = createApp({ engine: new Engine({ sandbox, llm }), store: new MemoryStore(), sandbox, llm, config: { maxConcurrentRuns: 2, rateLimitPerMinute: 100, storeCode: true } });
  const server = app.listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  const base = 'http://127.0.0.1:' + server.address().port;
  try { await fn(base); } finally { server.close(); }
}

const json = async (res) => ({ status: res.status, body: await res.json() });

test('API: health, examples, run an example end to end, report', { timeout: 120000 }, async () => {
  await withServer(async (base) => {
    const h = await json(await fetch(base + '/api/health'));
    assert.strictEqual(h.body.ok, true);
    assert.strictEqual(h.body.llm.configured, false);

    const list = await json(await fetch(base + '/api/examples'));
    assert.ok(list.body.length >= 8);
    const ex = await json(await fetch(base + '/api/examples/03-longest-unique-substring'));
    assert.ok(ex.body.problem && ex.body.code);
    assert.strictEqual((await fetch(base + '/api/examples/nope')).status, 404);

    // own code without an LLM is refused with a helpful message
    const refused = await json(await fetch(base + '/api/runs', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ problem: 'p', code: 'var f = function(a) { return a; }' }) }));
    assert.strictEqual(refused.status, 400);
    assert.match(refused.body.error, /No GenAI model/);

    const e = loadExample('03-longest-unique-substring');
    const created = await json(await fetch(base + '/api/runs', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ problem: e.problem, code: e.code, language: 'javascript', exampleSlug: e.slug }) }));
    assert.strictEqual(created.status, 202);
    const id = created.body.id;

    // the event stream ends with "done"
    const sse = await (await fetch(base + '/api/runs/' + id + '/events')).text();
    assert.match(sse, /"type":"done"/);
    assert.match(sse, /"stage":"run"/);

    const run = await json(await fetch(base + '/api/runs/' + id));
    assert.strictEqual(run.body.status, 'done');
    assert.strictEqual(run.body.verdict, 'BUG_FOUND');
    assert.strictEqual(run.body.result.failures[0].input, '["abba"]');

    const md = await fetch(base + '/api/runs/' + id + '/report.md');
    assert.strictEqual(md.status, 200);
    const text = await md.text();
    assert.match(text, /Smallest failing input/);
    assert.match(text, /व्याख्या/);

    const hist = await json(await fetch(base + '/api/runs'));
    assert.ok(hist.body.some((x) => x.id === id && x.verdict === 'BUG_FOUND'));
    assert.strictEqual((await fetch(base + '/api/runs/doesnotexist')).status, 404);
  });
});

test('API: bad input is rejected', async () => {
  await withServer(async (base) => {
    const r1 = await json(await fetch(base + '/api/runs', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ problem: 'x', code: '   ' }) }));
    assert.strictEqual(r1.status, 400);
    const r2 = await fetch(base + '/api/runs', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{bad json' });
    assert.strictEqual(r2.status, 400);
    const page = await fetch(base + '/');
    assert.strictEqual(page.status, 200);
    assert.match(page.headers.get('content-security-policy') || '', /default-src 'self'/);
  });
});
