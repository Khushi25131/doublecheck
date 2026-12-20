'use strict';
const fs = require('fs');
const path = require('path');

const BENCH = path.resolve(__dirname, '..', 'bench');
const PROBLEMS = path.join(BENCH, 'problems');

function args(argv = process.argv.slice(2)) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const k = a.slice(2);
      const v = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true;
      out[k] = v;
    } else out._.push(a);
  }
  return out;
}

function readJson(p, dflt) {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { return dflt; }
}

function writeJson(p, v) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(v, null, 2) + '\n');
}

function listProblems(only) {
  if (!fs.existsSync(PROBLEMS)) return [];
  return fs.readdirSync(PROBLEMS)
    .filter((d) => fs.existsSync(path.join(PROBLEMS, d, 'meta.json')))
    .filter((d) => !only || d === only || d.startsWith(only))
    .sort()
    .map((slug) => {
      const dir = path.join(PROBLEMS, slug);
      const meta = readJson(path.join(dir, 'meta.json'), {});
      const solJava = path.join(dir, 'solution.java');
      const solJs = path.join(dir, 'solution.js');
      const solution = fs.existsSync(solJava) ? solJava : fs.existsSync(solJs) ? solJs : null;
      const statementFile = path.join(dir, 'statement.md');
      return {
        slug, dir, meta,
        statement: fs.existsSync(statementFile) ? fs.readFileSync(statementFile, 'utf8') : '',
        solution,
        code: solution ? fs.readFileSync(solution, 'utf8') : '',
        artifactsDir: path.join(dir, 'artifacts'),
        resultFile: path.join(dir, 'result.json'),
      };
    });
}

function readCsv(file) {
  if (!fs.existsSync(file)) return [];
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/).filter((l) => l.trim() && !l.trim().startsWith('#'));
  if (!lines.length) return [];
  const split = (l) => {
    const out = [];
    let cur = '', q = false;
    for (let i = 0; i < l.length; i++) {
      const c = l[i];
      if (q) { if (c === '"' && l[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
      else if (c === '"') q = true;
      else if (c === ',') { out.push(cur); cur = ''; }
      else cur += c;
    }
    out.push(cur);
    return out.map((s) => s.trim());
  };
  const head = split(lines[0]);
  return lines.slice(1).map((l) => { const v = split(l); const o = {}; head.forEach((h, i) => { o[h] = v[i] || ''; }); return o; });
}

module.exports = { BENCH, PROBLEMS, args, readJson, writeJson, listProblems, readCsv };
