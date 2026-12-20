'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { testSandbox, hasJava } = require('./helpers');

const sandbox = testSandbox();
const isDocker = sandbox.describe().kind === 'docker';

const PROBE = `
const fs = require('fs');
const out = {};
out.secret = process.env.LLM_API_KEY || 'none';
try { fs.writeFileSync('/job/pwned', 'x'); out.jobWrite = 'ok'; } catch (e) { out.jobWrite = e.code; }
try { out.uid = process.getuid ? process.getuid() : -1; } catch (e) { out.uid = -1; }
const net = require('net');
const s = net.connect({ host: '1.1.1.1', port: 80, timeout: 1500 });
s.on('connect', () => { out.net = 'open'; done(); });
s.on('error', (e) => { out.net = e.code; done(); });
s.on('timeout', () => { out.net = 'timeout'; done(); });
function done() { s.destroy(); console.log(JSON.stringify(out)); process.exit(0); }
`;

test('candidate code never sees server secrets', { timeout: 60000 }, async () => {
  process.env.LLM_API_KEY = 'super-secret-key';
  try {
    const r = await sandbox.run({ steps: [{ id: 'p', kind: 'js-stdin', file: 'p.js', tests: 't.json', timeMs: 5000 }] }, { 'p.js': PROBE, 't.json': JSON.stringify([JSON.stringify('')]) });
    const res = r.p.results[0];
    assert.strictEqual(res.status, 'ok', JSON.stringify(res));
    const o = JSON.parse(res.out);
    assert.strictEqual(o.secret, 'none');
    if (isDocker) {
      assert.notStrictEqual(o.jobWrite, 'ok', 'job folder must be read-only');
      assert.strictEqual(o.uid, 65534);
      assert.notStrictEqual(o.net, 'open', 'network must be disabled');
    }
  } finally {
    delete process.env.LLM_API_KEY;
  }
});

test('infinite loops, memory bombs and crashes are contained', { timeout: 120000 }, async () => {
  const code = 'var f = function(n) { if (n === 1) { while (true) {} } if (n === 2) { const a = []; while (true) a.push(new Array(1e6).fill(7)); } if (n === 3) return f(n); return n * 2; };';
  const tests = ['[1]', '[2]', '[3]', '[4]'];
  const r = await sandbox.run({ steps: [{ id: 'c', kind: 'js', file: 'c.js', ioMode: 'fn', entry: 'f', tests: 't.json', timeMs: 800, maxTle: 5 }] }, { 'c.js': code, 't.json': JSON.stringify(tests) });
  const s = r.c.results.map((x) => x.status);
  assert.deepStrictEqual(s, ['tle', 're', 're', 'ok']);
  assert.strictEqual(r.c.results[3].out, '8');
  assert.match(r.c.results[2].err, /call stack/i);
});

test('Java: System.exit, time-outs and static state are handled', { skip: !hasJava() && 'javac not installed', timeout: 120000 }, async () => {
  const src = `import java.io.*;
public class Main {
  static int calls = 0;
  public static void main(String[] a) throws IOException {
    int n = Integer.parseInt(new BufferedReader(new InputStreamReader(System.in)).readLine().trim());
    calls++;
    if (n == 7) { System.out.println("bye"); System.exit(0); }
    if (n == 9) { while (true) {} }
    System.out.println(n * 2 + " " + calls);
  }
}`;
  const tests = ['3', '7', '5', '9', '6'].map((x) => JSON.stringify(x + '\n'));
  const r = await sandbox.run({ steps: [{ id: 'j', kind: 'java', source: 'Main.java', className: 'Main', ioMode: 'stdin', tests: 't.json', timeMs: 1000 }] }, { 'Main.java': src, 't.json': JSON.stringify(tests) });
  const res = r.j.results;
  assert.deepStrictEqual(res.map((x) => x.status), ['ok', 'ok', 'ok', 'tle', 'ok']);
  assert.deepStrictEqual([res[0].out.trim(), res[1].out.trim(), res[2].out.trim(), res[4].out.trim()], ['6 1', 'bye', '10 1', '12 1']);
});

test('Java compile errors are reported', { skip: !hasJava() && 'javac not installed', timeout: 60000 }, async () => {
  const r = await sandbox.run({ steps: [{ id: 'j', kind: 'java', source: 'Main.java', className: 'Main', ioMode: 'stdin', tests: 't.json' }] }, { 'Main.java': 'public class Main { void x( }', 't.json': '[]' });
  assert.strictEqual(r.j.status, 'compile_error');
  assert.match(r.j.error, /error/);
});
