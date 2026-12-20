'use strict';
const test = require('node:test');
const assert = require('node:assert');
const d = require('../src/pipeline/detect');
const { parseJavaParams } = require('../src/pipeline/artifacts');

test('finds the class that really contains main()', () => {
  const src = `import java.util.*;\npublic class Main {\n  static class Pair { int a; Pair(int a) { this.a = a; } }\n  public static void main(String[] args) { System.out.println(1); }\n}`;
  const p = d.prepareJava(src, 'stdin');
  assert.strictEqual(p.className, 'Main');
  assert.strictEqual(p.fileName, 'Main.java');
  assert.strictEqual(d.detectMode('java', src), 'stdin');
});

test('nested main class gets its binary name', () => {
  const src = `class Outer {\n  static class Inner {\n    public static void main(String[] a) {}\n  }\n}`;
  assert.strictEqual(d.javaInfo(src).mainClass, 'Outer$Inner');
});

test('LeetCode-style Java: method, ListNode support, line numbers kept', () => {
  const src = `/**\n * public class ListNode { int val; ListNode next; }\n */\nclass Solution {\n  public Solution() {}\n  private int helper(int x) { return x; }\n  public ListNode removeNthFromEnd(ListNode head, int n) {\n    if (head == null) { return null; }\n    return head;\n  }\n}`;
  const p = d.prepareJava(src, 'fn');
  assert.strictEqual(p.className, 'Solution');
  assert.strictEqual(p.method, 'removeNthFromEnd');
  assert.deepStrictEqual(p.extraSources, ['ListNode.java']);
  assert.strictEqual(p.source.split('\n').length, src.split('\n').length);
  assert.ok(p.source.startsWith(d.JAVA_IMPORTS));
  assert.strictEqual(d.detectMode('java', src), 'fn');
});

test('package line is removed without shifting lines', () => {
  const src = `package com.x;\nclass Solution { public int f(int a) { return a; } }`;
  const p = d.prepareJava(src, 'fn');
  assert.ok(!/package/.test(p.source));
  assert.strictEqual(p.source.split('\n').length, 2);
});

test('JS function detection and stdin detection', () => {
  const info = d.jsInfo('var twoSum = function(nums, t) { const f = (x) => x; };\nfunction helper(a) {}');
  assert.deepStrictEqual(info.functions, ['twoSum', 'helper']);
  assert.strictEqual(info.readsStdin, false);
  assert.strictEqual(d.jsInfo('const s = require("fs").readFileSync(0, "utf8");').readsStdin, true);
  assert.strictEqual(d.jsInfo('const rl = require("readline").createInterface({input: process.stdin});').readsStdin, true);
  assert.strictEqual(d.jsParamCount('var f = function(a, b, c) {}', 'f'), 3);
  assert.strictEqual(d.jsParamCount('const g = (x) => x', 'g'), 1);
});

test('language detection', () => {
  assert.strictEqual(d.detectLanguage('class Solution { public int[] twoSum(int[] nums, int target) { return new int[0]; } }'), 'java');
  assert.strictEqual(d.detectLanguage('var twoSum = function(nums, target) { return []; };'), 'javascript');
});

test('comments and strings do not confuse detection', () => {
  const s = d.stripComments('int a = 1; // class Fake {\n String s = "class X {"; /* main( */');
  assert.ok(!/class Fake/.test(s) && !/class X/.test(s) && !/main/.test(s));
});

test('Java parameter parsing handles generics', () => {
  assert.deepStrictEqual(parseJavaParams('int[] nums, List<List<Integer>> grid, final int k'), [
    { type: 'int[]', name: 'nums' }, { type: 'List<List<Integer>>', name: 'grid' }, { type: 'int', name: 'k' },
  ]);
});
