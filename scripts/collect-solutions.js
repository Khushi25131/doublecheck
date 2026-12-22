#!/usr/bin/env node
'use strict';
/**
 * Ask the model under test to solve every benchmark problem that has no solution yet.
 * The model under test is TARGET_PROVIDER / TARGET_MODEL / TARGET_API_KEY / TARGET_BASE_URL
 * (falls back to the LLM_* settings). Raw replies are cached in .cache/llm.
 *
 *   node scripts/collect-solutions.js [--only slug] [--force]
 */
const fs = require('fs');
const path = require('path');
const config = require('../src/config');
const { LlmClient, extractCode } = require('../src/llm/client');
const prompts = require('../src/llm/prompts');
const { args, listProblems, writeJson } = require('./lib');

const SYSTEM = 'You are an expert competitive programmer. Write correct, efficient code.';

async function main() {
  const a = args();
  const env = process.env;
  const target = new LlmClient({
    provider: env.TARGET_PROVIDER || config.llm.provider,
    model: env.TARGET_MODEL || config.llm.model,
    apiKey: env.TARGET_API_KEY || config.llm.apiKey,
    baseUrl: env.TARGET_BASE_URL || (env.TARGET_PROVIDER ? '' : config.llm.baseUrl),
    cacheDir: config.llm.cacheDir,
    maxTokens: Number(env.TARGET_MAX_TOKENS) || 8000,
    reasoningEffort: env.TARGET_REASONING_EFFORT || '',
  });
  if (!target.configured) { console.error('Set TARGET_PROVIDER, TARGET_MODEL and TARGET_API_KEY (or the LLM_* settings) in .env first.'); process.exit(2); }
  console.log(`Model under test: ${target.provider} / ${target.model}${target.reasoningEffort ? ' (reasoning effort ' + target.reasoningEffort + ')' : ''}, max ${target.maxTokens} tokens`);
  let made = 0, skipped = 0, failed = 0;
  for (const p of listProblems(a.only)) {
    if (!p.statement.trim()) { console.log(`- ${p.slug}: no statement.md yet, skipped`); skipped++; continue; }
    if (p.solution && !a.force) { skipped++; continue; }
    const language = p.meta.language || 'java';
    const starterFile = path.join(p.dir, 'starter.txt');
    const starterCode = fs.existsSync(starterFile) ? fs.readFileSync(starterFile, 'utf8').trim() : '';
    try {
      const r = await target.complete({ system: SYSTEM, prompt: prompts.solvePrompt({ problem: p.statement, language, ioMode: p.meta.ioMode || 'fn', starterCode }), temperature: 0, tag: 'solve' });
      const ioMode = p.meta.ioMode || 'fn';
      const mustInclude = language === 'java' ? (ioMode === 'stdin' ? /static\s+void\s+main/ : /class\s+Solution/) : null;
      const code = extractCode(r.text, language === 'java' ? ['java'] : ['javascript', 'js'], mustInclude);
      if (mustInclude && !mustInclude.test(code)) console.log(`  warning: ${p.slug}: the reply has no ${ioMode === 'stdin' ? 'main()' : 'class Solution'}; check solution.java by hand`);
      const file = path.join(p.dir, language === 'java' ? 'solution.java' : 'solution.js');
      fs.writeFileSync(file, code.endsWith('\n') ? code : code + '\n');
      writeJson(path.join(p.dir, 'solution.meta.json'), { provider: target.provider, model: r.model, reasoningEffort: target.reasoningEffort || null, maxTokens: target.maxTokens, collectedAt: new Date().toISOString(), cached: r.cached, temperature: 0 });
      console.log(`✓ ${p.slug}`);
      made++;
    } catch (e) {
      console.log(`✗ ${p.slug}: ${e.message.slice(0, 300)}`);
      failed++;
      if (e.quota) { console.log('\nThe daily free quota of the model under test is used up. Stopping now; run this again after the quota resets.'); break; }
    }
  }
  console.log(`\nDone: ${made} new solutions, ${skipped} skipped, ${failed} failed.`);
}

main().catch((e) => { console.error(e); process.exit(1); });
