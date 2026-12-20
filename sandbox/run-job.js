'use strict';
/*
 * DoubleCheck sandbox supervisor. Runs INSIDE the isolation boundary
 * (a locked-down Docker container, or a plain child process in local mode).
 *
 *   node run-job.js <jobDir>
 *
 * Reads <jobDir>/job.json, executes its steps and prints exactly one line
 *   @@DCRESULT {...json...}
 * plus optional progress lines "@@DCPROGRESS {...}". The job directory is
 * treated as read-only; all scratch work happens in a private temp folder.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');

const HERE = __dirname;
const HARNESS_JS = path.join(HERE, 'js-harness.js');
const HARNESS_JAVA = path.join(HERE, 'JavaHarness.java');

const jobDir = path.resolve(process.argv[2] || '.');
const job = JSON.parse(fs.readFileSync(path.join(jobDir, 'job.json'), 'utf8'));
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'dcw-'));
const MEM_MB = Math.max(128, Number(job.memMb) || 512);
const CPUS = Math.max(1, Math.min(4, (os.cpus() || []).length || 1));

function childEnv() {
  const env = {};
  for (const k of ['PATH', 'Path', 'SystemRoot', 'SYSTEMROOT', 'TEMP', 'TMP', 'JAVA_HOME', 'LANG']) {
    if (process.env[k] !== undefined) env[k] = process.env[k];
  }
  env.HOME = work;
  if (!env.LANG) env.LANG = 'C.UTF-8';
  return env;
}

function progress(obj) {
  process.stdout.write('@@DCPROGRESS ' + JSON.stringify(obj) + '\n');
}

/**
 * Spawn a process, feed stdin, stream stdout lines, enforce an idle timeout
 * (no new output) and a total timeout.
 */
function spawnLines(cmd, args, opts) {
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(cmd, args, { cwd: opts.cwd || work, env: childEnv(), stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    } catch (e) {
      resolve({ code: -1, signal: null, killedBy: null, stderr: String(e.message), stdout: '' });
      return;
    }
    let buf = '';
    let stdoutAll = '';
    let stdoutBytes = 0;
    let stderr = '';
    let killedBy = null;
    let idleTimer = null;
    let finished = false;
    const kill = (why) => {
      if (killedBy || finished) return;
      killedBy = why;
      try { child.kill('SIGKILL'); } catch (e) { /* ignore */ }
    };
    const resetIdle = () => {
      if (!opts.idleMs) return;
      clearTimeout(idleTimer);
      idleTimer = setTimeout(() => kill('idle'), opts.idleMs);
    };
    const totalTimer = opts.totalMs ? setTimeout(() => kill('total'), opts.totalMs) : null;
    if (opts.control) opts.control.kill = () => kill('aborted');
    resetIdle();
    child.stdout.on('data', (d) => {
      resetIdle();
      const s = d.toString('utf8');
      stdoutBytes += d.length;
      if (opts.collect) {
        if (stdoutBytes > (opts.maxBytes || 1 << 21)) kill('output');
        else stdoutAll += s;
      }
      if (opts.onLine) {
        buf += s;
        let idx;
        while ((idx = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, idx);
          buf = buf.slice(idx + 1);
          if (line.trim()) opts.onLine(line);
        }
      }
    });
    child.stderr.on('data', (d) => {
      if (stderr.length < 8000) stderr += d.toString('utf8');
    });
    child.on('error', (e) => {
      stderr += String(e.message);
    });
    child.on('close', (code, signal) => {
      finished = true;
      clearTimeout(idleTimer);
      if (totalTimer) clearTimeout(totalTimer);
      if (opts.onLine && buf.trim()) opts.onLine(buf);
      resolve({ code, signal, killedBy, stderr: cleanStderr(stderr), stdout: stdoutAll });
    });
    child.stdin.on('error', () => {});
    if (opts.input !== undefined) child.stdin.end(opts.input);
    else child.stdin.end();
  });
}

function cleanStderr(s) {
  return s
    .split('\n')
    .filter((l) => !/^Picked up (JAVA_TOOL_OPTIONS|_JAVA_OPTIONS)/.test(l))
    .join('\n')
    .trim()
    .slice(0, 4000);
}

function sha256(s) {
  return crypto.createHash('sha256').update(s).digest('hex');
}

// ------------------------------------------------------------------ Java
let harnessDirPromise = null;
function javaHarnessDir() {
  if (harnessDirPromise) return harnessDirPromise;
  harnessDirPromise = (async () => {
    const src = fs.readFileSync(HARNESS_JAVA, 'utf8');
    const sha = sha256(src);
    const pre = process.env.DC_PREBUILT_CLASSES || '/opt/dc-classes';
    try {
      if (fs.readFileSync(path.join(pre, 'harness.sha'), 'utf8').trim() === sha && fs.existsSync(path.join(pre, 'JavaHarness.class'))) return pre;
    } catch (e) { /* not prebuilt */ }
    const cache = path.join(os.tmpdir(), 'dc-harness-' + sha.slice(0, 16));
    if (fs.existsSync(path.join(cache, 'JavaHarness.class'))) return cache;
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dc-harness-build-'));
    const r = await spawnLines('javac', ['-J-Xmx256m', '-encoding', 'UTF-8', '-nowarn', '-d', tmp, HARNESS_JAVA], { totalMs: 60000, collect: true });
    if (r.code !== 0) throw new Error('Could not compile the Java harness: ' + r.stderr);
    try {
      fs.renameSync(tmp, cache);
    } catch (e) {
      if (!fs.existsSync(path.join(cache, 'JavaHarness.class'))) return tmp;
    }
    return cache;
  })();
  return harnessDirPromise;
}

const compileCache = new Map();
function compileJava(step) {
  const key = step.source + '|' + (step.extraSources || []).join(',');
  if (compileCache.has(key)) return compileCache.get(key);
  const p = (async () => {
    const dir = fs.mkdtempSync(path.join(work, 'java-'));
    const srcDir = path.join(dir, 'src');
    const outDir = path.join(dir, 'classes');
    fs.mkdirSync(srcDir);
    fs.mkdirSync(outDir);
    const files = [];
    const main = path.join(srcDir, path.basename(step.source));
    fs.copyFileSync(path.join(jobDir, step.source), main);
    files.push(main);
    for (const extra of step.extraSources || []) {
      const name = path.basename(extra);
      if (!/^[A-Za-z]+\.java$/.test(name)) continue;
      const dest = path.join(srcDir, name);
      fs.copyFileSync(path.join(HERE, 'lc', name), dest);
      files.push(dest);
    }
    const r = await spawnLines('javac', ['-J-Xmx384m', '-encoding', 'UTF-8', '-nowarn', '-g', '-d', outDir, ...files], { totalMs: 90000, collect: true });
    if (r.code !== 0) {
      const msg = (r.stderr || r.stdout || 'javac failed').split(srcDir + path.sep).join('');
      return { ok: false, error: msg.slice(0, 4000) };
    }
    return { ok: true, classes: outDir };
  })();
  compileCache.set(key, p);
  return p;
}

async function runJava(step) {
  const comp = await compileJava(step);
  if (!comp.ok) return { status: 'compile_error', error: comp.error };
  const hdir = await javaHarnessDir();
  const testsFile = path.join(jobDir, step.tests);
  const tests = JSON.parse(fs.readFileSync(testsFile, 'utf8'));
  const timeMs = step.timeMs || 2000;
  const jvm = ['-Xmx' + MEM_MB + 'm', '-XX:+UseSerialGC', '-XX:-UsePerfData', '-Xshare:auto'];
  const harnessArgs = (start, file) => [
    ...jvm, '-cp', hdir, 'JavaHarness',
    step.ioMode === 'stdin' ? 'stdin' : 'fn',
    comp.classes, step.className, step.method || '-', file, String(start), String(timeMs),
    String(Number.isInteger(step.inPlace) ? step.inPlace : -1), step.noOutput ? '1' : '0',
  ];
  const isolated = async (i) => {
    if (step.ioMode === 'stdin') {
      const input = JSON.parse(tests[i]);
      const t0 = Date.now();
      const r = await spawnLines('java', [...jvm, '-cp', comp.classes, step.className], {
        input, totalMs: timeMs + 4000, collect: true, maxBytes: 1 << 20,
      });
      const ms = Date.now() - t0;
      if (r.killedBy === 'total') return { i, status: 'tle', ms };
      if (r.killedBy === 'output') return { i, status: 'ole', ms };
      if (r.code === 0) return { i, status: 'ok', ms, out: step.noOutput ? undefined : r.stdout };
      return { i, status: 're', ms, err: firstLine(r.stderr) || ('process exited with code ' + r.code) };
    }
    const single = path.join(work, 'single-' + step.id + '-' + i + '.json');
    fs.writeFileSync(single, JSON.stringify([tests[i]]));
    let got = null;
    const r = await spawnLines('java', harnessArgs(0, single), {
      idleMs: timeMs + 8000, totalMs: timeMs + 15000,
      onLine: (l) => { const o = parseLine(l); if (o && o.i === 0) got = o; },
    });
    if (got) return Object.assign(got, { i });
    return { i, status: 're', ms: 0, err: firstLine(r.stderr) || 'The program terminated the JVM (System.exit or crash)' };
  };
  return runBatched(step, tests, (start) => ({ cmd: 'java', args: harnessArgs(start, testsFile) }), isolated, timeMs + 8000);
}

function firstLine(s) {
  if (!s) return '';
  const lines = s.split('\n').map((l) => l.trim()).filter(Boolean);
  const ex = lines.find((l) => /(Exception|Error)\b/.test(l));
  return (ex || lines[0] || '').slice(0, 400);
}

function parseLine(l) {
  try {
    return JSON.parse(l);
  } catch (e) {
    return null;
  }
}

/**
 * Run a batch harness that emits one result per test in order. If the
 * process dies mid-way, run the missing test in isolation and resume.
 */
async function runBatched(step, tests, makeCmd, isolated, idleMs) {
  const n = tests.length;
  const results = new Array(n).fill(null);
  const maxTle = step.maxTle || 3;
  let tleCount = 0;
  let start = 0;
  let done = 0;
  let restarts = 0;
  const record = (o) => {
    results[o.i] = o;
    done++;
    if (o.status === 'tle') tleCount++;
    if (done % 25 === 0 || done === n) progress({ step: step.id, done, total: n });
  };
  while (start < n && tleCount < maxTle) {
    const { cmd, args } = makeCmd(start);
    let fatal = null;
    let lastStatus = null;
    const control = {};
    await spawnLines(cmd, args, {
      idleMs,
      control,
      onLine: (l) => {
        const o = parseLine(l);
        if (!o) return;
        if (o.fatal) { fatal = o.fatal; return; }
        if (Number.isInteger(o.i) && o.i >= 0 && o.i < n && !results[o.i]) {
          record(o);
          lastStatus = o.status;
          if (tleCount >= maxTle && control.kill) control.kill();
        }
      },
    });
    if (fatal) return { status: 'error', error: fatal };
    let next = start;
    while (next < n && results[next]) next++;
    if (next >= n || tleCount >= maxTle) break;
    restarts++;
    if (restarts > 200) break;
    if (lastStatus === 'tle') {
      // The harness halted on purpose after a time-out: just resume.
      start = next;
      continue;
    }
    // The process died while running test `next`: run it alone to learn why.
    record(await isolated(next));
    start = next + 1;
  }
  for (let i = 0; i < n; i++) {
    if (!results[i]) results[i] = { i, status: 'skipped', ms: 0, err: tleCount >= maxTle ? 'stopped after repeated time-outs' : 'not run' };
  }
  return { status: 'ok', results, tleCount };
}

// ------------------------------------------------------------------ JS
function jsArgs(extra) {
  return ['--stack-size=4000', '--max-old-space-size=' + MEM_MB, ...extra];
}

async function runJs(step) {
  const testsFile = path.join(jobDir, step.tests);
  const tests = JSON.parse(fs.readFileSync(testsFile, 'utf8'));
  const timeMs = step.timeMs || 2000;
  const optsFile = path.join(work, 'opts-' + step.id + '.json');
  fs.writeFileSync(optsFile, JSON.stringify({
    ioMode: step.ioMode, entry: step.entry, paramTypes: step.paramTypes || [], inPlace: Number.isInteger(step.inPlace) ? step.inPlace : -1,
    timeMs, filename: step.filename || 'solution.js', noOutput: !!step.noOutput,
  }));
  const codeFile = path.join(jobDir, step.file);
  const isolated = async (i) => {
    const single = path.join(work, 'single-' + step.id + '-' + i + '.json');
    fs.writeFileSync(single, JSON.stringify([tests[i]]));
    let got = null;
    const r = await spawnLines(process.execPath, jsArgs([HARNESS_JS, 'run', codeFile, single, optsFile, '0']), {
      idleMs: timeMs + 5000, totalMs: timeMs + 10000,
      onLine: (l) => { const o = parseLine(l); if (o && o.i === 0) got = o; },
    });
    if (got) return Object.assign(got, { i });
    const oom = /heap out of memory|Allocation failed/i.test(r.stderr);
    return { i, status: 're', ms: 0, err: oom ? 'Out of memory' : (firstLine(r.stderr) || 'The program crashed') };
  };
  return runBatched(step, tests, (start) => ({
    cmd: process.execPath,
    args: jsArgs([HARNESS_JS, 'run', codeFile, testsFile, optsFile, String(start)]),
  }), isolated, timeMs + 5000);
}

// JS programs that read stdin: one process per test (node starts in ~40 ms).
async function runJsStdin(step) {
  const tests = JSON.parse(fs.readFileSync(path.join(jobDir, step.tests), 'utf8'));
  const timeMs = step.timeMs || 2000;
  const codeFile = path.join(work, 'stdin-' + step.id + '.js');
  fs.copyFileSync(path.join(jobDir, step.file), codeFile);
  const results = new Array(tests.length).fill(null);
  let next = 0;
  let done = 0;
  const maxTle = step.maxTle || 3;
  let tleCount = 0;
  const worker = async () => {
    while (next < tests.length && tleCount < maxTle) {
      const i = next++;
      const input = JSON.parse(tests[i]);
      const t0 = Date.now();
      const r = await spawnLines(process.execPath, jsArgs([codeFile]), { input, totalMs: timeMs + 500, collect: true, maxBytes: 1 << 20 });
      const ms = Date.now() - t0;
      let rec;
      if (r.killedBy === 'total') { rec = { i, status: 'tle', ms }; tleCount++; }
      else if (r.killedBy === 'output') rec = { i, status: 'ole', ms };
      else if (r.code === 0) rec = { i, status: 'ok', ms, out: step.noOutput ? undefined : r.stdout };
      else {
        const m = r.stderr.match(/stdin-[\w-]+\.js:(\d+)/);
        rec = { i, status: 're', ms, err: firstLine(r.stderr) || ('exit code ' + r.code) };
        if (m) rec.line = Number(m[1]);
      }
      results[i] = rec;
      done++;
      if (done % 25 === 0 || done === tests.length) progress({ step: step.id, done, total: tests.length });
    }
  };
  await Promise.all(Array.from({ length: Math.min(CPUS, 4) }, worker));
  for (let i = 0; i < tests.length; i++) {
    if (!results[i]) results[i] = { i, status: 'skipped', ms: 0, err: 'stopped after repeated time-outs' };
  }
  return { status: 'ok', results, tleCount };
}

async function runGenerate(step) {
  const cfgFile = path.join(work, 'gen-' + step.id + '.json');
  fs.writeFileSync(cfgFile, JSON.stringify(step.config));
  const tests = [];
  let summary = null;
  let fatal = null;
  const r = await spawnLines(process.execPath, jsArgs([HARNESS_JS, 'generate', path.join(jobDir, step.module), cfgFile]), {
    idleMs: 15000, totalMs: 120000,
    onLine: (l) => {
      const o = parseLine(l);
      if (!o) return;
      if (o.t) tests.push(o.t);
      else if (o.done) summary = o;
      else if (o.fatal) fatal = o.fatal;
    },
  });
  if (fatal) return { status: 'error', error: fatal, tests };
  if (!summary) return { status: 'error', error: 'Generator stopped early: ' + (firstLine(r.stderr) || r.killedBy || 'unknown'), tests };
  return { status: 'ok', tests, errors: summary.errors, errorSamples: summary.errorSamples };
}

async function runValidate(step) {
  const out = [];
  let fatal = null;
  await spawnLines(process.execPath, jsArgs([HARNESS_JS, 'validate', path.join(jobDir, step.module), path.join(jobDir, step.tests)]), {
    idleMs: 15000, totalMs: 120000,
    onLine: (l) => {
      const o = parseLine(l);
      if (!o) return;
      if (o.fatal) fatal = o.fatal;
      else if (Number.isInteger(o.i)) out[o.i] = !!o.valid;
    },
  });
  if (fatal) return { status: 'error', error: fatal };
  return { status: 'ok', valid: out };
}

async function runStep(step) {
  try {
    switch (step.kind) {
      case 'generate': return await runGenerate(step);
      case 'validate': return await runValidate(step);
      case 'js': return await runJs(step);
      case 'js-stdin': return await runJsStdin(step);
      case 'java': return await runJava(step);
      default: return { status: 'error', error: 'unknown step kind ' + step.kind };
    }
  } catch (e) {
    return { status: 'error', error: String(e && e.message ? e.message : e) };
  }
}

async function main() {
  const out = {};
  const groups = new Map();
  for (const s of job.steps) {
    const g = s.group || 0;
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push(s);
  }
  for (const g of [...groups.keys()].sort((a, b) => a - b)) {
    const steps = groups.get(g);
    const res = await Promise.all(steps.map(runStep));
    steps.forEach((s, k) => { out[s.id] = res[k]; });
  }
  process.stdout.write('@@DCRESULT ' + JSON.stringify({ ok: true, steps: out }) + '\n');
}

main()
  .catch((e) => {
    process.stdout.write('@@DCRESULT ' + JSON.stringify({ ok: false, error: String(e && e.message ? e.message : e) }) + '\n');
  })
  .finally(() => {
    try { fs.rmSync(work, { recursive: true, force: true }); } catch (e) { /* ignore */ }
  });
