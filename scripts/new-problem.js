#!/usr/bin/env node
'use strict';
/**
 * Create a benchmark problem folder.
 *   node scripts/new-problem.js <slug> --title "..." --url https://... --difficulty hard --language java --mode fn --date 2026-12-14
 * Then paste the statement into bench/problems/<slug>/statement.md (and the starter code into starter.txt for LeetCode-style problems).
 */
const fs = require('fs');
const path = require('path');
const { PROBLEMS, args, writeJson } = require('./lib');

const a = args();
const slug = a._[0];
if (!slug || !/^[a-z0-9][a-z0-9-]*$/.test(slug)) {
  console.error('Usage: node scripts/new-problem.js <slug-in-kebab-case> --title "Title" --url URL --difficulty medium|hard --language java|javascript --mode fn|stdin [--date YYYY-MM-DD]');
  process.exit(2);
}
const dir = path.join(PROBLEMS, slug);
if (fs.existsSync(dir)) { console.error('Already exists: ' + dir); process.exit(1); }
fs.mkdirSync(dir, { recursive: true });
writeJson(path.join(dir, 'meta.json'), {
  slug,
  title: a.title || slug,
  url: a.url || '',
  source: a.url ? new URL(a.url).hostname.replace(/^www\./, '') : '',
  difficulty: a.difficulty || '',
  date: a.date || '',
  language: a.language === 'javascript' ? 'javascript' : 'java',
  ioMode: a.mode === 'stdin' ? 'stdin' : 'fn',
});
fs.writeFileSync(path.join(dir, 'statement.md'), '');
fs.writeFileSync(path.join(dir, 'starter.txt'), '');
console.log('Created ' + path.relative(process.cwd(), dir));
console.log('Next: paste the problem text into statement.md (and the starter code, if any, into starter.txt).');
