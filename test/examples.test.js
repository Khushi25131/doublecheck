'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { Engine } = require('../src/pipeline/engine');
const { LlmClient } = require('../src/llm/client');
const { listExamples, loadExample, presetFor } = require('../src/examples');
const { hasJava, testSandbox } = require('./helpers');

const engine = new Engine({ sandbox: testSandbox(), llm: new LlmClient({ provider: 'openai', model: '', cacheMode: 'off' }) });

// What each example must find, as [status, input] of the smallest failing test.
const EXPECT = {
  '01-max-subarray': ['WA', '[[-1]]'],
  '02-max-pair-product': ['WA', null],
  '03-longest-unique-substring': ['WA', '["abba"]'],
  '04-merge-intervals': ['WA', null],
  '05-remove-nth-from-end': ['RE', '[[1],1]'],
  '06-search-insert': ['WA', null],
  '07-integer-sqrt': ['TLE', '[1]'],
};

test('there are built-in examples, including one correct solution', () => {
  const list = listExamples();
  assert.ok(list.length >= 8);
  assert.ok(list.some((e) => e.expect === 'NO_BUG_FOUND'));
});

test('presets apply only to unedited examples', () => {
  const e = loadExample('01-max-subarray');
  assert.ok(presetFor('01-max-subarray', e.problem, e.code));
  assert.strictEqual(presetFor('01-max-subarray', e.problem, e.code + '\n// edited'), null);
  assert.strictEqual(presetFor('../etc', 'a', 'b'), null);
});

for (const ex of listExamples()) {
  test(`example ${ex.slug} gives ${ex.expect}`, { skip: ex.language === 'java' && !hasJava() && 'javac not installed', timeout: 180000 }, async () => {
    const e = loadExample(ex.slug);
    const r = await engine.check({ problem: e.problem, code: e.code, language: e.language, preset: e.preset });
    assert.strictEqual(r.verdict, e.expect);
    assert.strictEqual(r.references.A.status, 'verified');
    assert.strictEqual(r.references.B.status, 'verified');
    assert.strictEqual(r.references.agreement, 1);
    if (EXPECT[ex.slug]) {
      const [status, input] = EXPECT[ex.slug];
      assert.strictEqual(r.failures[0].status, status);
      if (input) assert.strictEqual(r.failures[0].input, input);
      assert.ok(r.explanation && r.explanation.en.summary && r.explanation.hi.summary);
    } else {
      assert.strictEqual(r.failures.length, 0);
      assert.ok(r.stats.compared > 100);
    }
  });
}
