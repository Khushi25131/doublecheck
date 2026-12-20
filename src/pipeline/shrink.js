'use strict';
/**
 * Test-case shrinking for function-mode inputs (an array of arguments).
 * Produces simpler variants of an input; the engine keeps a variant only if
 * the generator's validate() accepts it AND both references still agree that
 * the candidate is wrong on it. So shrinking can never invent a fake bug.
 */

function clone(v) {
  return JSON.parse(JSON.stringify(v));
}

function setAt(root, path, value) {
  const copy = clone(root);
  let cur = copy;
  for (let i = 0; i < path.length - 1; i++) cur = cur[path[i]];
  cur[path[path.length - 1]] = value;
  return copy;
}

function getAt(root, path) {
  let cur = root;
  for (const k of path) cur = cur[k];
  return cur;
}

/** Collect paths of arrays, strings and integers below the top-level argument list. */
function walk(v, path, acc) {
  if (Array.isArray(v)) {
    if (path.length > 0) acc.arrays.push(path);
    v.forEach((x, i) => walk(x, path.concat(i), acc));
  } else if (typeof v === 'string') {
    if (path.length > 0 && v.length > 0) acc.strings.push(path);
  } else if (typeof v === 'number' && Number.isInteger(v)) {
    if (path.length > 0) acc.ints.push(path);
  }
  return acc;
}

function shrinkCandidates(args, limit = 60) {
  if (!Array.isArray(args)) return [];
  const out = [];
  const seen = new Set([JSON.stringify(args)]);
  const add = (v) => {
    const k = JSON.stringify(v);
    if (!seen.has(k)) { seen.add(k); out.push(v); }
  };
  const acc = walk(args, [], { arrays: [], strings: [], ints: [] });
  // 1) remove chunks of arrays (largest arrays first)
  const arrays = acc.arrays.slice().sort((p, q) => getAt(args, q).length - getAt(args, p).length);
  for (const p of arrays) {
    const a = getAt(args, p);
    if (a.length >= 2) {
      const h = Math.floor(a.length / 2);
      add(setAt(args, p, a.slice(h)));
      add(setAt(args, p, a.slice(0, h)));
    }
  }
  for (const p of arrays) {
    const a = getAt(args, p);
    for (let i = 0; i < a.length && i < 30; i++) add(setAt(args, p, a.slice(0, i).concat(a.slice(i + 1))));
  }
  // 2) shorten strings
  for (const p of acc.strings) {
    const s = getAt(args, p);
    if (s.length >= 2) {
      const h = Math.floor(s.length / 2);
      add(setAt(args, p, s.slice(h)));
      add(setAt(args, p, s.slice(0, h)));
    }
    for (let i = 0; i < s.length && i < 20; i++) add(setAt(args, p, s.slice(0, i) + s.slice(i + 1)));
  }
  // 3) simplify integers towards 0
  for (const p of acc.ints) {
    const v = getAt(args, p);
    if (v === 0) continue;
    const opts = [0, Math.sign(v), Math.trunc(v / 2), v - Math.sign(v)];
    for (const o of opts) if (o !== v && Math.abs(o) < Math.abs(v)) add(setAt(args, p, o));
  }
  return out.slice(0, limit);
}

/** Size used to rank inputs: shorter JSON is simpler. */
function inputSize(text) {
  return String(text).length;
}

module.exports = { shrinkCandidates, inputSize };
