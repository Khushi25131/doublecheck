'use strict';
/**
 * End-to-end test of the GenAI path with a scripted fake model:
 * spec -> references -> generator -> sandbox -> a wrong reference is caught on the
 * statement's examples and rewritten -> vote -> shrink -> LLM explanation.
 */
const test = require('node:test');
const assert = require('node:assert');
const os = require('os');
const path = require('path');
const fs = require('fs');
const { Engine } = require('../src/pipeline/engine');
const { LlmClient } = require('../src/llm/client');
const { hasJava, testSandbox, fakeOpenAI, js } = require('./helpers');

const PROBLEM = `Maximum Subarray Sum
Given an integer array nums, return the largest sum of a non-empty contiguous subarray.
Constraints: 1 <= nums.length <= 10^5, -10^4 <= nums[i] <= 10^4
Example 1: nums = [-2,1,-3,4,-1,2,1,-5,4] -> 6
Example 2: nums = [5,4,-1,7,8] -> 23`;

const JAVA = `class Solution {
    public int maxSubArray(int[] nums) {
        int best = 0, cur = 0;
        for (int x : nums) {
            cur = Math.max(0, cur + x);
            best = Math.max(best, cur);
        }
        return best;
    }
}`;

const SPEC = {
  title: 'Maximum Subarray Sum', functionName: 'maxSubArray', params: [{ name: 'nums', type: 'int[]' }], returnType: 'int', inPlaceParam: null,
  inputFormat: 'array', outputFormat: 'int', constraints: ['1 <= n <= 1e5'],
  samples: [{ input: [[-2, 1, -3, 4, -1, 2, 1, -5, 4]], output: 6 }, { input: [[5, 4, -1, 7, 8]], output: 23 }],
  comparison: 'exact', timeLimitMs: 2000,
};

const WRONG_REF = 'function solve(nums) { return Math.max(...nums); }';
const GOOD_REF_A = 'function solve(nums) { let b = -Infinity; for (let i = 0; i < nums.length; i++) { let s = 0; for (let j = i; j < nums.length; j++) { s += nums[j]; b = Math.max(b, s); } } return b; }';
const GOOD_REF_B = 'function solve(nums) { let b = null; for (let L = 1; L <= nums.length; L++) for (let i = 0; i + L <= nums.length; i++) { const s = nums.slice(i, i + L).reduce((x, y) => x + y, 0); if (b === null || s > b) b = s; } return b; }';
// No edge cases and at least 3 elements, so the first failure is never minimal: shrinking must do the work.
const GENERATOR = `function generate(rng, size) {
  const n = rng.int(3, size + 3);
  const neg = rng.bool(0.4);
  return [rng.array(n, () => neg ? rng.int(-50, -1) : rng.int(-20, 20))];
}
function validate(input) {
  return Array.isArray(input) && input.length === 1 && Array.isArray(input[0]) && input[0].length >= 1 && input[0].length <= 100000 &&
    input[0].every((x) => Number.isInteger(x) && x >= -10000 && x <= 10000);
}
function maxCase(rng) { return [rng.array(100000, () => rng.int(-10000, 10000))]; }`;

test('GenAI pipeline: fixes a wrong reference, shrinks, explains', { skip: !hasJava() && 'javac not installed', timeout: 240000 }, async () => {
  let refBAttempts = 0;
  const { fetch, calls } = fakeOpenAI((prompt) => {
    if (prompt.includes('describe it as JSON')) return '```json\n' + JSON.stringify(SPEC) + '\n```';
    if (prompt.includes('gives wrong answers on the official examples')) return js(GOOD_REF_A);
    if (prompt.includes('Use the most direct brute force')) return js(WRONG_REF);
    if (prompt.includes('Use a DIFFERENT method')) {
      refBAttempts++;
      return refBAttempts === 1 ? js('function solve(nums) { return ; ) }') : js(GOOD_REF_B);
    }
    if (prompt.includes('TEST GENERATOR')) return js(GENERATOR);
    if (prompt.includes('Explain the bug')) {
      return JSON.stringify({ en: { summary: 'best starts at 0.', why: 'For an all-negative array the code never goes below 0.', fix: 'Start best at nums[0].' }, hi: { summary: 'best 0 से शुरू होता है।', why: 'सब negative होने पर code 0 से नीचे नहीं जाता।', fix: 'best को nums[0] से शुरू करें।' }, suspectLine: 3 });
    }
    throw new Error('unexpected prompt: ' + prompt.slice(0, 80));
  });
  const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dc-cache-'));
  const llm = new LlmClient({ provider: 'openai', apiKey: 'test', model: 'fake-model', fetch, cacheDir });
  const engine = new Engine({ sandbox: testSandbox(), llm });
  const events = [];
  const r = await engine.check({ problem: PROBLEM, code: JAVA, language: 'java', tests: 120 }, (e) => events.push(e));

  assert.strictEqual(r.verdict, 'BUG_FOUND');
  // reference A was wrong on the examples and got rewritten once
  assert.strictEqual(r.references.A.status, 'verified');
  assert.strictEqual(r.references.A.fixes, 1);
  assert.strictEqual(r.references.B.status, 'verified');
  assert.ok(r.notes.some((n) => /Reference A failed/.test(n)));
  assert.strictEqual(refBAttempts, 2, 'broken reference B code is retried');
  // shrinking produced a one-element all-negative array
  const f = r.failures[0];
  assert.strictEqual(f.minimized, true);
  const args = JSON.parse(f.input);
  assert.strictEqual(args[0].length, 1);
  assert.ok(args[0][0] < 0);
  assert.strictEqual(f.actual, '0');
  // the explanation came from the model
  assert.strictEqual(r.explanation.source, 'llm');
  assert.strictEqual(r.explanation.suspectLine, 3);
  // the code under test never reaches the reference / generator prompts
  for (const c of calls) {
    if (/REFERENCE solution|TEST GENERATOR|corrected reference/.test(c.prompt)) assert.ok(!c.prompt.includes('Math.max(0, cur + x)'), 'candidate code leaked into a reference prompt');
  }
  assert.ok(events.some((e) => e.type === 'progress'));
  assert.ok(events.some((e) => e.type === 'stage' && e.stage === 'shrink' && e.status === 'done'));

  // Second run: everything comes from the cache, no new API calls.
  const before = calls.length;
  const r2 = await engine.check({ problem: PROBLEM, code: JAVA, language: 'java', tests: 120 });
  assert.strictEqual(calls.length, before);
  assert.strictEqual(r2.verdict, 'BUG_FOUND');
  assert.strictEqual(r2.failures[0].input, f.input);
});

test('a model reply without any configured model gives a clear error', async () => {
  const engine = new Engine({ sandbox: testSandbox(), llm: new LlmClient({ provider: 'openai', model: '', apiKey: '' }) });
  await assert.rejects(engine.check({ problem: 'x', code: 'var f = function(a) { return a; }' }), /No GenAI model is configured/);
});

test('an oversized generator (size * 1000) is caught and rewritten', { skip: !hasJava() && 'javac not installed', timeout: 240000 }, async () => {
  const BIG = `function generate(rng, size) { const n = rng.int(3, size * 1000); return [rng.array(n, () => rng.int(-50, 50))]; }
function validate(input) { return Array.isArray(input) && input.length === 1 && Array.isArray(input[0]) && input[0].length >= 1 && input[0].length <= 100000; }`;
  let genCalls = 0;
  const { fetch } = fakeOpenAI((prompt) => {
    if (prompt.includes('describe it as JSON')) return '```json\n' + JSON.stringify(SPEC) + '\n```';
    if (prompt.includes('Use the most direct brute force')) return js(GOOD_REF_A);
    if (prompt.includes('Use a DIFFERENT method')) return js(GOOD_REF_B);
    if (prompt.includes('TEST GENERATOR')) {
      genCalls++;
      assert.ok(prompt.includes('SIZE RULE'), 'the prompt states the size rule');
      if (genCalls === 1) return js(BIG);
      assert.ok(/far too large/.test(prompt), 'the rewrite gets the size problem as feedback');
      return js(GENERATOR);
    }
    if (prompt.includes('Explain the bug')) return JSON.stringify({ en: { summary: 's', why: 'w', fix: 'f' }, hi: { summary: 's', why: 'w', fix: 'f' }, suspectLine: null });
    throw new Error('unexpected prompt');
  });
  const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dc-cache-'));
  const engine = new Engine({ sandbox: testSandbox(), llm: new LlmClient({ provider: 'openai', apiKey: 't', model: 'fake', fetch, cacheDir }) });
  const t0 = Date.now();
  const r = await engine.check({ problem: PROBLEM, code: JAVA, language: 'java', tests: 120 });
  assert.strictEqual(genCalls, 2);
  assert.strictEqual(r.verdict, 'BUG_FOUND');
  assert.ok(r.stats.compared > 100, 'most tests are compared, not skipped (' + r.stats.compared + ')');
  assert.ok(r.notes.some((n) => /regenerated/.test(n)));
  assert.ok(Date.now() - t0 < 120000);
});
