'use strict';
/*
 * DoubleCheck JS harness. Runs INSIDE the sandbox, never on the host.
 *
 * Modes
 *   generate <module.js> <config.json>            -> one JSON line per generated test
 *   validate <module.js> <tests.json>             -> {"i":k,"valid":bool}
 *   run      <code.js>   <tests.json> <opts.json> <startIndex>
 *                                                 -> {"i":k,"status":"ok|re|tle","out":"...","ms":n}
 *
 * Every piece of user or LLM code is executed in a fresh vm context with a
 * timeout. The context has no require/process, so function-mode code cannot
 * touch the file system or network even before the container boundary.
 */
const fs = require('fs');
const vm = require('vm');

const PRELUDE = String.raw`
globalThis.console = { log() {}, error() {}, warn() {}, info() {}, debug() {}, table() {}, dir() {} };
globalThis.module = { exports: {} };
globalThis.exports = globalThis.module.exports;
globalThis.ListNode = function ListNode(val, next) {
  this.val = (val === undefined ? 0 : val);
  this.next = (next === undefined ? null : next);
};
globalThis.TreeNode = function TreeNode(val, left, right) {
  this.val = (val === undefined ? 0 : val);
  this.left = (left === undefined ? null : left);
  this.right = (right === undefined ? null : right);
};
globalThis.__dc = (function () {
  const LIMIT = 1000000;
  function mkList(v, next) { const n = new ListNode(v); n.val = v; n.next = next; return n; }
  function mkTree(v) { const n = new TreeNode(v); n.val = v; n.left = null; n.right = null; return n; }
  function toList(arr) {
    if (arr == null) return null;
    let head = null;
    for (let i = arr.length - 1; i >= 0; i--) head = mkList(arr[i], head);
    return head;
  }
  function toTree(arr) {
    if (arr == null || arr.length === 0 || arr[0] == null) return null;
    const root = mkTree(arr[0]);
    const q = [root];
    let i = 1, h = 0;
    while (h < q.length && i < arr.length) {
      const node = q[h++];
      if (i < arr.length) { const v = arr[i++]; if (v != null) { node.left = mkTree(v); q.push(node.left); } }
      if (i < arr.length) { const v = arr[i++]; if (v != null) { node.right = mkTree(v); q.push(node.right); } }
    }
    return root;
  }
  function conv(v, type) {
    if (!type) return v;
    const t = String(type).replace(/\s+/g, '');
    if (t === 'ListNode') return toList(v);
    if (t === 'TreeNode') return toTree(v);
    const arr = t.match(/^(.*)\[\]$/);
    if (arr && Array.isArray(v)) return v.map((x) => conv(x, arr[1]));
    const list = t.match(/^List<(.*)>$/);
    if (list && Array.isArray(v)) return v.map((x) => conv(x, list[1]));
    return v;
  }
  function isList(o) { return o && typeof o === 'object' && 'val' in o && 'next' in o && !('left' in o); }
  function isTree(o) { return o && typeof o === 'object' && 'val' in o && ('left' in o || 'right' in o); }
  function ser(v) {
    if (v === undefined || v === null) return 'null';
    switch (typeof v) {
      case 'bigint': return v.toString();
      case 'number':
        if (!Number.isFinite(v)) return JSON.stringify(String(v));
        if (Object.is(v, -0)) return '0';
        return JSON.stringify(v);
      case 'string': return JSON.stringify(v);
      case 'boolean': return v ? 'true' : 'false';
      case 'function': return '"<function>"';
      case 'symbol': return JSON.stringify(String(v));
    }
    if (Array.isArray(v) || ArrayBuffer.isView(v)) {
      const parts = [];
      for (let i = 0; i < v.length; i++) parts.push(ser(v[i]));
      return '[' + parts.join(',') + ']';
    }
    if (v instanceof Set) return ser(Array.from(v));
    if (v instanceof Map) return ser(Array.from(v.entries()));
    if (isList(v)) {
      const parts = [];
      let cur = v, n = 0;
      while (cur != null) {
        if (++n > LIMIT) return '"<cycle or list too long>"';
        parts.push(ser(cur.val));
        cur = cur.next;
      }
      return '[' + parts.join(',') + ']';
    }
    if (isTree(v)) {
      const out = [];
      const q = [v];
      let h = 0, n = 0;
      while (h < q.length) {
        const node = q[h++];
        if (++n > LIMIT) return '"<cycle or tree too large>"';
        if (node == null) { out.push('null'); continue; }
        out.push(ser(node.val));
        q.push(node.left == null ? null : node.left);
        q.push(node.right == null ? null : node.right);
      }
      while (out.length && out[out.length - 1] === 'null') out.pop();
      return '[' + out.join(',') + ']';
    }
    const keys = Object.keys(v).sort();
    return '{' + keys.map((k) => JSON.stringify(k) + ':' + ser(v[k])).join(',') + '}';
  }
  return { toList, toTree, conv, ser };
})();
`;

// Seeded RNG (mulberry32 + 53-bit combine), evaluated inside the context so
// everything a generator touches belongs to the same realm.
const RNG_SRC = String.raw`
globalThis.__makeRng = function (seed) {
  let s = (seed >>> 0) || 0x9e3779b9;
  function u32() {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0);
  }
  function random() { return ((u32() >>> 5) * 67108864 + (u32() >>> 6)) / 9007199254740992; }
  const rng = {
    random,
    int(lo, hi) {
      lo = Math.ceil(lo); hi = Math.floor(hi);
      if (hi < lo) throw new Error('rng.int: empty range ' + lo + '..' + hi);
      return lo + Math.floor(random() * (hi - lo + 1));
    },
    // Like int(), but 30% of the time returns a boundary-ish value.
    intEdge(lo, hi) {
      if (random() < 0.3) {
        const c = [lo, hi, lo + 1, hi - 1, 0, 1, -1].filter((x) => x >= lo && x <= hi);
        return c[Math.floor(random() * c.length)];
      }
      return rng.int(lo, hi);
    },
    float(lo, hi) { return lo + random() * (hi - lo); },
    bool(p) { return random() < (p === undefined ? 0.5 : p); },
    pick(arr) { return arr[Math.floor(random() * arr.length)]; },
    shuffle(arr) {
      for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); const t = arr[i]; arr[i] = arr[j]; arr[j] = t; }
      return arr;
    },
    array(n, fn) { const a = []; for (let i = 0; i < n; i++) a.push(fn(i)); return a; },
    string(n, alphabet) {
      alphabet = alphabet || 'abcdefghijklmnopqrstuvwxyz';
      let s = '';
      for (let i = 0; i < n; i++) s += alphabet[Math.floor(random() * alphabet.length)];
      return s;
    },
    permutation(n) { return rng.shuffle(Array.from({ length: n }, (_, i) => i + 1)); },
    distinctInts(n, lo, hi) {
      if (hi - lo + 1 < n) throw new Error('rng.distinctInts: range too small');
      const set = new Set();
      while (set.size < n) set.add(rng.int(lo, hi));
      return Array.from(set);
    },
  };
  return rng;
};
`;

const preludeScript = new vm.Script(PRELUDE, { filename: 'dc-prelude.js' });
const rngScript = new vm.Script(RNG_SRC, { filename: 'dc-rng.js' });

function emit(obj) {
  process.stdout.write(JSON.stringify(obj) + '\n');
}

function errMessage(e) {
  if (e && typeof e === 'object') {
    const name = e.name || 'Error';
    const msg = e.message !== undefined ? String(e.message) : String(e);
    return (name + ': ' + msg).slice(0, 500);
  }
  return String(e).slice(0, 500);
}

function errLine(e, filename) {
  const stack = e && e.stack ? String(e.stack) : '';
  const m = stack.match(new RegExp(filename.replace('.', '\\.') + ':(\\d+)'));
  return m ? Number(m[1]) : null;
}

function isTimeout(e) {
  return e && (e.code === 'ERR_SCRIPT_EXECUTION_TIMEOUT' || /Script execution timed out/.test(String(e.message)));
}

function newContext() {
  const ctx = vm.createContext({});
  preludeScript.runInContext(ctx);
  return ctx;
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function safeName(name) {
  if (!/^[A-Za-z_$][\w$]*$/.test(name)) throw new Error('Invalid function name: ' + name);
  return name;
}

// ---------------------------------------------------------------- generate
function modeGenerate(moduleFile, configFile) {
  const cfg = readJson(configFile);
  const code = fs.readFileSync(moduleFile, 'utf8');
  const script = new vm.Script(code, { filename: 'generator.js' });
  const ctx = newContext();
  rngScript.runInContext(ctx);
  script.runInContext(ctx, { timeout: cfg.timeMs || 2000 });
  const has = (name) => vm.runInContext('typeof ' + name + " === 'function'", ctx);
  const callTimeout = cfg.timeMs || 2000;
  const expectString = cfg.ioMode === 'stdin';

  function check(input) {
    if (expectString && typeof input !== 'string') throw new Error('stdin-mode generator must return a string, got ' + typeof input);
    if (!expectString && !Array.isArray(input)) throw new Error('function-mode generator must return an array of arguments');
  }
  function validate(text) {
    if (!has('validate')) return true;
    ctx.__dcInput = text;
    try {
      return !!vm.runInContext('validate(JSON.parse(__dcInput))', ctx, { timeout: callTimeout });
    } catch (e) {
      return false;
    }
  }
  function serialize(input) {
    ctx.__dcValue = input;
    return vm.runInContext('__dc.ser(__dcValue)', ctx, { timeout: callTimeout });
  }

  const seen = new Set();
  let errors = 0;
  const errorSamples = [];
  function push(kind, size, fn) {
    let text;
    try {
      const input = fn();
      check(input);
      text = serialize(input);
    } catch (e) {
      errors++;
      if (errorSamples.length < 5) errorSamples.push(kind + ': ' + errMessage(e));
      return;
    }
    if (kind !== 'max' && seen.has(text)) return;
    seen.add(text);
    emit({ t: { kind, size, input: text, valid: validate(text) } });
  }

  if (cfg.edge && has('edgeCases')) {
    let list = [];
    try {
      list = vm.runInContext('edgeCases()', ctx, { timeout: callTimeout * 2 });
    } catch (e) {
      errors++;
      errorSamples.push('edgeCases: ' + errMessage(e));
    }
    if (Array.isArray(list)) {
      for (let i = 0; i < list.length && i < 200; i++) {
        const v = list[i];
        push('edge', 0, () => v);
      }
    }
  }
  if (has('generate')) {
    for (let i = 0; i < cfg.count; i++) {
      const size = cfg.sizes[i % cfg.sizes.length];
      ctx.__dcSeed = (cfg.seed * 1000003 + i * 7919) >>> 0;
      ctx.__dcSize = size;
      push('random', size, () => vm.runInContext('generate(__makeRng(__dcSeed), __dcSize)', ctx, { timeout: callTimeout }));
    }
  }
  if (cfg.max > 0 && has('maxCase')) {
    for (let i = 0; i < cfg.max; i++) {
      ctx.__dcSeed = (cfg.seed * 7 + 99991 * (i + 1)) >>> 0;
      push('max', -1, () => vm.runInContext('maxCase(__makeRng(__dcSeed))', ctx, { timeout: callTimeout * 5 }));
    }
  }
  emit({ done: true, errors, errorSamples });
}

// ---------------------------------------------------------------- validate
function modeValidate(moduleFile, testsFile) {
  const tests = readJson(testsFile);
  const code = fs.readFileSync(moduleFile, 'utf8');
  const script = new vm.Script(code, { filename: 'generator.js' });
  const ctx = newContext();
  rngScript.runInContext(ctx);
  script.runInContext(ctx, { timeout: 2000 });
  const hasValidate = vm.runInContext("typeof validate === 'function'", ctx);
  for (let i = 0; i < tests.length; i++) {
    let valid = true;
    if (hasValidate) {
      ctx.__dcInput = tests[i];
      try {
        valid = !!vm.runInContext('validate(JSON.parse(__dcInput))', ctx, { timeout: 2000 });
      } catch (e) {
        valid = false;
      }
    }
    emit({ i, valid });
  }
}

// ---------------------------------------------------------------- run
function buildCallSource(opts) {
  const ioMode = opts.ioMode;
  if (ioMode === 'stdin') {
    const name = safeName(opts.entry || 'solve');
    return `globalThis.__dcOut = (function () {
      const __r = ${name}(JSON.parse(__dcInput));
      return __r === undefined || __r === null ? '' : String(__r);
    })();`;
  }
  const name = safeName(opts.entry);
  return `globalThis.__dcOut = (function () {
    let __fn = null;
    if (typeof ${name} === 'function') __fn = ${name};
    else if (typeof Solution === 'function' && Solution.prototype && typeof Solution.prototype[${JSON.stringify(name)}] === 'function') {
      const __s = new Solution(); __fn = __s[${JSON.stringify(name)}].bind(__s);
    } else if (typeof module.exports === 'function') __fn = module.exports;
    else if (module.exports && typeof module.exports[${JSON.stringify(name)}] === 'function') __fn = module.exports[${JSON.stringify(name)}];
    if (!__fn) throw new Error('Function ${name} was not found in the code');
    const __raw = JSON.parse(__dcInput);
    if (!Array.isArray(__raw)) throw new Error('function-mode input must be an argument array');
    const __args = __raw.map((v, i) => __dc.conv(v, __dcTypes[i]));
    const __r = __fn.apply(null, __args);
    return __dc.ser(__dcInPlace >= 0 ? __args[__dcInPlace] : __r);
  })();`;
}

function modeRun(codeFile, testsFile, optsFile, startIndex) {
  const tests = readJson(testsFile);
  const opts = readJson(optsFile);
  const filename = opts.filename || 'solution.js';
  const code = fs.readFileSync(codeFile, 'utf8');
  const timeMs = opts.timeMs || 2000;
  let userScript;
  try {
    userScript = new vm.Script(code, { filename });
  } catch (e) {
    // Syntax errors: report the same compile error for every test.
    for (let i = startIndex; i < tests.length; i++) emit({ i, status: 're', ms: 0, err: errMessage(e), line: errLine(e, filename), compile: true });
    return;
  }
  const callScript = new vm.Script(buildCallSource(opts), { filename: 'dc-call.js' });
  const types = Array.isArray(opts.paramTypes) ? opts.paramTypes : [];
  const inPlace = Number.isInteger(opts.inPlace) ? opts.inPlace : -1;
  const maxOut = opts.maxOut || 1 << 20;

  for (let i = startIndex; i < tests.length; i++) {
    const ctx = newContext();
    ctx.__dcInput = tests[i];
    ctx.__dcTypes = types;
    ctx.__dcInPlace = inPlace;
    const t0 = process.hrtime.bigint();
    let status = 'ok', out = '', err, line;
    try {
      userScript.runInContext(ctx, { timeout: timeMs });
      const elapsed = Number(process.hrtime.bigint() - t0) / 1e6;
      const left = Math.max(1, Math.round(timeMs - elapsed));
      callScript.runInContext(ctx, { timeout: left });
      out = ctx.__dcOut;
      if (typeof out !== 'string') out = String(out);
      if (out.length > maxOut) { status = 'ole'; out = out.slice(0, 2000); }
    } catch (e) {
      if (isTimeout(e)) status = 'tle';
      else { status = 're'; err = errMessage(e); line = errLine(e, filename); }
    }
    const ms = Math.round(Number(process.hrtime.bigint() - t0) / 1e6);
    if (status === 'ok' && ms > timeMs) status = 'tle';
    const rec = { i, status, ms };
    if (status === 'ok' && !opts.noOutput) rec.out = out;
    if (err) rec.err = err;
    if (line) rec.line = line;
    emit(rec);
  }
}

function main() {
  const [mode, a, b, c, d] = process.argv.slice(2);
  try {
    if (mode === 'generate') modeGenerate(a, b);
    else if (mode === 'validate') modeValidate(a, b);
    else if (mode === 'run') modeRun(a, b, c, Number(d || 0));
    else throw new Error('unknown mode ' + mode);
  } catch (e) {
    emit({ fatal: errMessage(e) });
    process.exitCode = 2;
  }
}

main();
