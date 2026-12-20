'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { shrinkCandidates } = require('../src/pipeline/shrink');
const { judgeAll } = require('../src/pipeline/engine');

test('shrink candidates only get simpler and keep the argument count', () => {
  const c = shrinkCandidates([[5, -3, 8, 1], 7]);
  assert.ok(c.length > 0);
  for (const x of c) {
    assert.strictEqual(x.length, 2);
    assert.ok(JSON.stringify(x).length <= JSON.stringify([[5, -3, 8, 1], 7]).length);
  }
  assert.ok(c.some((x) => x[0].length === 2));
  assert.ok(c.some((x) => x[1] === 0));
});

test('shrink handles strings and nested arrays', () => {
  const c = shrinkCandidates([['ab', 'cd'], 'xyz']);
  assert.ok(c.some((x) => x[1] === 'xy' || x[1] === 'yz'));
  assert.ok(c.some((x) => x[0].length === 1));
});

const spec = { ioMode: 'fn', comparison: 'exact', params: [{ name: 'a' }] };
const ok = (out) => ({ status: 'ok', out });

test('a bug needs both references to agree', () => {
  const tests = [{ id: 'R1', kind: 'random', input: '[1]' }, { id: 'R2', kind: 'random', input: '[2]' }, { id: 'R3', kind: 'random', input: '[3]' }];
  const cand = [ok('1'), ok('9'), ok('3')];
  const A = [ok('1'), ok('2'), ok('4')];
  const B = [ok('1'), ok('2'), ok('5')];
  const r = judgeAll(tests, cand, A, B, spec);
  assert.strictEqual(r.failures.length, 1);
  assert.strictEqual(r.failures[0].testId, 'R2');
  assert.strictEqual(r.stats.inconclusive, 1); // R3: references disagree
  assert.strictEqual(r.stats.passed, 1);
});

test('runtime errors and time-outs count only with a confirmed answer', () => {
  const tests = [{ id: 'R1', kind: 'random', input: '[1]' }, { id: 'R2', kind: 'random', input: '[2]' }];
  const cand = [{ status: 're', err: 'boom' }, { status: 'tle' }];
  const A = [ok('1'), ok('2')];
  const r = judgeAll(tests, cand, A, null, spec); // only one reference
  assert.strictEqual(r.failures.length, 0);
  assert.strictEqual(r.stats.inconclusive, 2);
  const r2 = judgeAll(tests, cand, A, A, spec);
  assert.deepStrictEqual(r2.failures.map((f) => f.status), ['RE', 'TLE']);
});

test('the statement example acts as a third vote', () => {
  const tests = [{ id: 'S1', kind: 'sample', input: '[1]', expected: '7' }];
  const r = judgeAll(tests, [ok('6')], [ok('7')], [ok('8')], spec);
  assert.strictEqual(r.failures.length, 1);
  assert.strictEqual(r.failures[0].failsSample, true);
});
