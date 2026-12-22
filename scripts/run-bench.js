#!/usr/bin/env node
'use strict';
/**
 * Run DoubleCheck on every benchmark problem that has a solution.
 *
 * The first run uses GenAI to create the spec, both references and the generator, and saves
 * them to <problem>/artifacts/. Later runs reuse the saved artifacts, so anyone can reproduce
 * the results without an API key:  node scripts/run-bench.js --replay
 *
 *   --only <slug>   run one problem (or a slug prefix)
 *   --replay        only use saved artifacts, never call an API
 *   --fresh         ignore saved artifacts and regenerate them
 *   --tests N       random tests per problem (default 300)
 *   --seed S        seed (default 2027)
 */
const fs = require('fs');
const path = require('path');
const config = require('../src/config');
const { Engine } = require('../src/pipeline/engine');
const { Sandbox } = require('../src/sandbox');
const { LlmClient } = require('../src/llm/client');
const { args, listProblems, readJson, writeJson } = require('./lib');

function loadArtifacts(dir) {
  const f = (n) => path.join(dir, n);
  if (!['spec.json', 'refA.js', 'refB.js', 'generator.js'].every((n) => fs.existsSync(f(n)))) return null;
  return { spec: readJson(f('spec.json')), refA: fs.readFileSync(f('refA.js'), 'utf8'), refB: fs.readFileSync(f('refB.js'), 'utf8'), generator: fs.readFileSync(f('generator.js'), 'utf8') };
}

function saveArtifacts(dir, r) {
  fs.mkdirSync(dir, { recursive: true });
  writeJson(path.join(dir, 'spec.json'), r.spec);
  fs.writeFileSync(path.join(dir, 'refA.js'), r.artifacts.refA + '\n');
  fs.writeFileSync(path.join(dir, 'refB.js'), r.artifacts.refB + '\n');
  fs.writeFileSync(path.join(dir, 'generator.js'), r.artifacts.generator + '\n');
  writeJson(path.join(dir, 'provenance.json'), { createdAt: new Date().toISOString(), llm: r.llm, references: r.references, notes: r.notes });
}

function compact(r) {
  return {
    verdict: r.verdict,
    language: r.language,
    ioMode: r.ioMode,
    functionName: r.functionName,
    seed: r.seed,
    failureCount: r.failureCount || 0,
    failures: (r.failures || []).slice(0, 3),
    passedStatementExamples: !(r.failures || []).some((f) => f.failsSample),
    compileError: r.compileError || null,
    speed: r.speed || null,
    references: r.references || null,
    stats: r.stats || null,
    explanation: r.explanation || null,
    llm: r.llm,
    sandbox: r.sandbox,
    notes: r.notes,
    totalMs: r.totalMs,
    finishedAt: new Date().toISOString(),
  };
}

async function main() {
  const a = args();
  const sandbox = new Sandbox(config.sandbox).init();
  const llm = new LlmClient(Object.assign({}, config.llm, a.replay ? { cacheMode: 'readonly' } : {}));
  const llmB = config.llmB.model ? new LlmClient(Object.assign({}, config.llmB, { cacheMode: a.replay ? 'readonly' : config.llm.cacheMode, cacheDir: config.llm.cacheDir })) : null;
  const engine = new Engine({ sandbox, llm, llmB });
  const problems = listProblems(a.only).filter((p) => p.solution);
  console.log(`DoubleCheck benchmark: ${problems.length} problems · sandbox ${sandbox.describe().kind} · GenAI ${llm.configured ? llm.provider + '/' + llm.model : 'none'}${a.replay ? ' · replay mode' : ''}\n`);
  if (!sandbox.describe().isolated) console.log('  Note: ' + sandbox.describe().note + '\n');
  const tally = {};
  for (const [k, p] of problems.entries()) {
    const preset = a.fresh ? null : loadArtifacts(p.artifactsDir);
    if (!preset && a.replay) { console.log(`[${k + 1}/${problems.length}] ${p.slug}: no saved artifacts, skipped (replay mode)`); continue; }
    if (!preset && !p.statement.trim()) { console.log(`[${k + 1}/${problems.length}] ${p.slug}: no statement.md, skipped`); continue; }
    const t = Date.now();
    try {
      const r = await engine.check({
        problem: p.statement, code: p.code, language: p.meta.language || 'auto', preset,
        tests: a.tests ? Number(a.tests) : 300, seed: a.seed !== undefined ? Number(a.seed) : 2027,
        explain: !!a.explain && !a.replay && llm.configured, // off by default to save GenAI quota
      });
      if (!preset) saveArtifacts(p.artifactsDir, r);
      writeJson(p.resultFile, compact(r));
      tally[r.verdict] = (tally[r.verdict] || 0) + 1;
      const f = r.failures && r.failures[0];
      console.log(`[${k + 1}/${problems.length}] ${p.slug.padEnd(34)} ${r.verdict.padEnd(13)} ${((Date.now() - t) / 1000).toFixed(1).padStart(6)}s  ${f ? f.status + ' on ' + f.inputText.replace(/\s+/g, ' ').slice(0, 50) : (r.stats && r.stats.compared ? r.stats.compared + ' tests passed' : '')}${r.speed && r.speed.verdict && r.speed.verdict !== 'ok' ? '  [speed: ' + r.speed.verdict + ']' : ''}`);
    } catch (e) {
      if (e.quota) {
        console.log(`[${k + 1}/${problems.length}] ${p.slug}: GenAI daily quota used up. Stopping; run again after it resets (finished problems are kept).`);
        break;
      }
      writeJson(p.resultFile, { verdict: 'ERROR', error: e.message, finishedAt: new Date().toISOString() });
      tally.ERROR = (tally.ERROR || 0) + 1;
      console.log(`[${k + 1}/${problems.length}] ${p.slug.padEnd(34)} ERROR  ${e.message}`);
    }
  }
  console.log('\nVerdicts: ' + Object.entries(tally).map(([k, v]) => `${k} ${v}`).join(', '));
  console.log('Next: fill bench/ground_truth.csv with the judge verdicts, then run: npm run bench:report');
}

main().catch((e) => { console.error(e); process.exit(1); });
