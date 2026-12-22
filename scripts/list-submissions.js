'use strict';
// List benchmark solutions that still need a LeetCode verdict, and add their rows to bench/ground_truth.csv.
const fs = require('fs');
const path = require('path');
const P = 'bench/problems';
const CSV = 'bench/ground_truth.csv';
let t = fs.readFileSync(CSV, 'utf8').replace(/\r\n/g, '\n');
if (!t.endsWith('\n')) t += '\n';
const done = new Set(t.split('\n').filter((l) => /^[\w-]+,(AC|WA|TLE|RE|MLE|CE),/i.test(l)).map((l) => l.split(',')[0]));
let n = 0;
for (const d of fs.readdirSync(P).sort()) {
  if (!fs.existsSync(path.join(P, d, 'solution.java')) || done.has(d)) continue;
  const m = JSON.parse(fs.readFileSync(path.join(P, d, 'meta.json'), 'utf8'));
  console.log(`${d}\n   ${m.url}\n   code ${P}/${d}/solution.java`);
  if (!t.includes('\n' + d + ',')) t += d + ',,,\n';
  n++;
}
fs.writeFileSync(CSV, t);
console.log(n ? `\n${n} solution(s) still need a LeetCode verdict. Fill their rows in ${CSV}.` : 'Every solution has a verdict.');
