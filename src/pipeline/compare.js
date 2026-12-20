'use strict';
/**
 * Output comparison.
 *
 * Function-mode outputs are JSON text. We parse them with an exact parser
 * (integers become BigInt) so a Java `long` like 9007199254740993 is never
 * rounded. Non-integer numbers are compared with a small tolerance.
 * Stdin-mode outputs are compared token by token.
 */

const FLOAT_EPS = 1e-6;

/** JSON parser that keeps integers exact (BigInt) and floats as Number. */
function parseExact(text) {
  let p = 0;
  const s = String(text);
  const ws = () => { while (p < s.length && /\s/.test(s[p])) p++; };
  function value() {
    ws();
    const c = s[p];
    if (c === '{') {
      p++;
      const o = {};
      ws();
      if (s[p] === '}') { p++; return o; }
      for (;;) {
        ws();
        const k = str();
        ws();
        if (s[p++] !== ':') throw new SyntaxError('Expected : at ' + (p - 1));
        o[k] = value();
        ws();
        const ch = s[p++];
        if (ch === '}') return o;
        if (ch !== ',') throw new SyntaxError('Expected , or } at ' + (p - 1));
      }
    }
    if (c === '[') {
      p++;
      const a = [];
      ws();
      if (s[p] === ']') { p++; return a; }
      for (;;) {
        a.push(value());
        ws();
        const ch = s[p++];
        if (ch === ']') return a;
        if (ch !== ',') throw new SyntaxError('Expected , or ] at ' + (p - 1));
      }
    }
    if (c === '"') return str();
    if (s.startsWith('true', p)) { p += 4; return true; }
    if (s.startsWith('false', p)) { p += 5; return false; }
    if (s.startsWith('null', p)) { p += 4; return null; }
    const m = /^-?(?:0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?/.exec(s.slice(p));
    if (!m) throw new SyntaxError('Unexpected token at ' + p);
    p += m[0].length;
    if (m[1] || m[2]) return Number(m[0]);
    return BigInt(m[0]);
  }
  function str() {
    if (s[p] !== '"') throw new SyntaxError('Expected string at ' + p);
    let q = p + 1;
    let esc = false;
    while (q < s.length) {
      if (esc) esc = false;
      else if (s[q] === '\\') esc = true;
      else if (s[q] === '"') break;
      q++;
    }
    const raw = s.slice(p, q + 1);
    p = q + 1;
    return JSON.parse(raw);
  }
  const v = value();
  ws();
  if (p !== s.length) throw new SyntaxError('Unexpected trailing text at ' + p);
  return v;
}

function isFloatBox(v) { return v && typeof v === 'object' && '__float' in v && Object.keys(v).length === 1; }

function numVal(v) {
  if (typeof v === 'bigint') return v;
  if (typeof v === 'number') return v;
  if (isFloatBox(v)) return v.__float;
  return undefined;
}

function numbersEqual(a, b) {
  if (typeof a === 'bigint' && typeof b === 'bigint') return a === b;
  // A Java double like 2.0 equals integer 2; otherwise use tolerance.
  if (typeof a === 'bigint') {
    if (Number.isInteger(b) && Math.abs(b) <= Number.MAX_SAFE_INTEGER) return a === BigInt(b);
    a = Number(a);
  }
  if (typeof b === 'bigint') {
    if (Number.isInteger(a) && Math.abs(a) <= Number.MAX_SAFE_INTEGER) return b === BigInt(a);
    b = Number(b);
  }
  if (a === b) return true;
  const diff = Math.abs(a - b);
  return diff <= FLOAT_EPS || diff <= FLOAT_EPS * Math.max(Math.abs(a), Math.abs(b));
}

/** Stable canonical string used to sort values for unordered comparison. */
function canon(v) {
  const n = numVal(v);
  if (n !== undefined) return 'n:' + (typeof n === 'bigint' ? n.toString() : (Number.isInteger(n) ? String(n) : n.toPrecision(10)));
  if (v === null) return 'null';
  if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
  if (typeof v === 'object') return '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}';
  return typeof v + ':' + String(v);
}

function sortDeep(v, deep) {
  if (!Array.isArray(v)) return v;
  const kids = deep ? v.map((x) => sortDeep(x, true)) : v.slice();
  return kids.sort((x, y) => (canon(x) < canon(y) ? -1 : canon(x) > canon(y) ? 1 : 0));
}

function deepEqual(a, b, opts) {
  const na = numVal(a);
  const nb = numVal(b);
  if (na !== undefined || nb !== undefined) return na !== undefined && nb !== undefined && numbersEqual(na, nb);
  if (a === null || b === null) return a === b;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (!deepEqual(a[i], b[i], opts)) return false;
    return true;
  }
  if (typeof a === 'object' && typeof b === 'object') {
    const ka = Object.keys(a).sort();
    const kb = Object.keys(b).sort();
    if (ka.length !== kb.length || ka.some((k, i) => k !== kb[i])) return false;
    return ka.every((k) => deepEqual(a[k], b[k], opts));
  }
  if (typeof a === 'string' && typeof b === 'string' && opts && opts.caseInsensitive) return a.toLowerCase() === b.toLowerCase();
  return a === b;
}

function compareJson(textA, textB, comparison, opts) {
  let a, b;
  try { a = parseExact(textA); } catch (e) { return textA === textB; }
  try { b = parseExact(textB); } catch (e) { return false; }
  if (comparison === 'unordered') { a = sortDeep(a, false); b = sortDeep(b, false); }
  else if (comparison === 'unordered_deep') { a = sortDeep(a, true); b = sortDeep(b, true); }
  return deepEqual(a, b, opts);
}

const NUM_RE = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
const INT_RE = /^[+-]?\d+$/;

function tokenEqual(x, y, opts) {
  if (x === y) return true;
  if (INT_RE.test(x) && INT_RE.test(y)) return false; // integers must match exactly, like a strict judge
  if (NUM_RE.test(x) && NUM_RE.test(y) && (/[.eE]/.test(x) || /[.eE]/.test(y))) return numbersEqual(Number(x), Number(y));
  if (opts && opts.caseInsensitive) return x.toLowerCase() === y.toLowerCase();
  return false;
}

function compareStdin(a, b, comparison, opts) {
  let ta = String(a).split(/\s+/).filter(Boolean);
  let tb = String(b).split(/\s+/).filter(Boolean);
  if (ta.length !== tb.length) return false;
  if (comparison === 'unordered' || comparison === 'unordered_deep') {
    ta = ta.slice().sort();
    tb = tb.slice().sort();
  }
  for (let i = 0; i < ta.length; i++) if (!tokenEqual(ta[i], tb[i], opts)) return false;
  return true;
}

/** Compare two program outputs under the problem's comparison rule. */
function sameOutput(a, b, spec) {
  if (a === undefined || b === undefined || a === null || b === null) return false;
  const comparison = (spec && spec.comparison) || 'exact';
  const opts = { caseInsensitive: !!(spec && spec.caseInsensitive) };
  if (spec && spec.ioMode === 'stdin') return compareStdin(a, b, comparison, opts);
  return compareJson(a, b, comparison, opts);
}

/** Make an output readable for humans (pretty JSON for function mode). */
function display(out, ioMode, max = 600) {
  if (out === undefined || out === null) return '';
  let s = String(out);
  if (ioMode === 'stdin') s = s.replace(/\s+$/, '');
  return s.length > max ? s.slice(0, max) + ' …(' + (s.length - max) + ' more chars)' : s;
}

module.exports = { parseExact, sameOutput, compareStdin, compareJson, display, canon };
