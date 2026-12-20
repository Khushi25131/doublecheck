'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { parseExact, sameOutput } = require('../src/pipeline/compare');

const fn = (cmp) => ({ ioMode: 'fn', comparison: cmp || 'exact' });
const io = (cmp) => ({ ioMode: 'stdin', comparison: cmp || 'exact' });

test('exact JSON parser keeps big integers exact', () => {
  assert.strictEqual(parseExact('9007199254740993'), 9007199254740993n);
  assert.deepStrictEqual(parseExact('[1, "a", null, true, {"k": 2.5}]'), [1n, 'a', null, true, { k: 2.5 }]);
  assert.throws(() => parseExact('[1,'));
});

test('function outputs: integers, doubles and nesting', () => {
  assert.ok(!sameOutput('9007199254740993', '9007199254740992', fn()));
  assert.ok(sameOutput('2.0', '2', fn()));
  assert.ok(sameOutput('0.30000000000000004', '0.3', fn()));
  assert.ok(!sameOutput('[1,2]', '[1,2,3]', fn()));
  assert.ok(!sameOutput('[1,2]', '[2,1]', fn()));
  assert.ok(sameOutput('"abc"', '"abc"', fn()));
  assert.ok(!sameOutput('"abc"', '"ABC"', fn()));
  assert.ok(sameOutput('"abc"', '"ABC"', Object.assign(fn(), { caseInsensitive: true })));
  assert.ok(!sameOutput(undefined, '1', fn()));
});

test('unordered comparisons', () => {
  assert.ok(sameOutput('[[1,2],[3]]', '[[3],[1,2]]', fn('unordered')));
  assert.ok(!sameOutput('[[2,1],[3]]', '[[3],[1,2]]', fn('unordered')));
  assert.ok(sameOutput('[[2,1],[3]]', '[[3],[1,2]]', fn('unordered_deep')));
  assert.ok(!sameOutput('[[1,1],[3]]', '[[3],[1,2]]', fn('unordered_deep')));
});

test('stdin outputs are compared token by token', () => {
  assert.ok(sameOutput('3\n 4 5\n', '3 4 5', io()));
  assert.ok(!sameOutput('YES', 'yes', io()));
  assert.ok(sameOutput('YES', 'yes', Object.assign(io(), { caseInsensitive: true })));
  assert.ok(sameOutput('1.0000001', '1', io()));
  assert.ok(!sameOutput('10', '010', io()));
  assert.ok(!sameOutput('1 2', '1 2 3', io()));
  assert.ok(sameOutput('2 1 3', '1 2 3', io('unordered')));
});
