#!/usr/bin/env node
'use strict';
/**
 * DoubleCheck command line.
 *
 *   doublecheck check -p problem.md -c Solution.java [-l java] [-f methodName] [-n 300] [-s 2027] [--md report.md] [--json report.json]
 *   doublecheck examples [slug-prefix]       run the built-in examples (works offline)
 */
const fs = require('fs');
const path = require('path');
const config = require('../src/config');
const { Engine } = require('../src/pipeline/engine');
const { Sandbox } = require('../src/sandbox');
const { LlmClient } = require('../src/llm/client');
const { listExamples, loadExample } = require('../src/examples');
const { renderMarkdown } = require('../src/report');

const tty = process.stdout.isTTY;
const c = (code) => (s) => (tty ? `\x1b[${code}m${s}\x1b[0m` : String(s));
const red = c('31'), green = c('32'), yellow = c('33'), bold = c('1'), dim = c('2'), cyan = c('36');

function parseArgs(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => argv[++i];
    if (a === '-p' || a === '--problem') out.problem = next();
    else if (a === '-c' || a === '--code') out.code = next();
    else if (a === '-l' || a === '--language') out.language = next();
    else if (a === '-f' || a === '--function') out.functionName = next();
    else if (a === '-n' || a === '--tests') out.tests = Number(next());
    else if (a === '-s' || a === '--seed') out.seed = Number(next());
    else if (a === '--md') out.md = next();
    else if (a === '--json') out.json = next();
    else if (a === '--no-explain') out.explain = false;
    else if (a === '--no-shrink') out.shrink = false;
    else if (a === '-h' || a === '--help') out.help = true;
    else out._.push(a);
  }
  return out;
}

function makeEngine() {
  const sandbox = new Sandbox(config.sandbox).init();
  const llm = new LlmClient(config.llm);
  const llmB = config.llmB.model ? new LlmClient(Object.assign({}, config.llmB, { cacheMode: config.llm.cacheMode, cacheDir: config.llm.cacheDir })) : null;
  return { engine: new Engine({ sandbox, llm, llmB }), sandbox, llm };
}

const STAGES = { read: 'Reading code', spec: 'Understanding the problem', genai: 'Writing references + test generator', tests: 'Generating tests', run: 'Running in sandbox', verify: 'Checking references on examples', judge: 'Comparing outputs', shrink: 'Shrinking the failing input', explain: 'Explaining' };

function progressPrinter() {
  return (ev) => {
    if (!tty) return;
    if (ev.type === 'stage' && ev.status === 'start') process.stderr.write(dim(`  … ${STAGES[ev.stage] || ev.stage}\n`));
    if (ev.type === 'stage' && ev.status === 'error') process.stderr.write(red(`  ✗ ${STAGES[ev.stage] || ev.stage}: ${ev.message}\n`));
  };
}

function printResult(r) {
  const v = r.verdict;
  const label = v === 'BUG_FOUND' ? red(bold('✗ BUG FOUND')) : v === 'NO_BUG_FOUND' ? green(bold('✓ NO COUNTEREXAMPLE FOUND')) : v === 'COMPILE_ERROR' ? red(bold('✗ COMPILE ERROR')) : yellow(bold('? UNSURE'));
  console.log('\n' + label + dim(`  (${r.language}, ${r.ioMode === 'stdin' ? 'stdin program' : 'function ' + r.functionName}, ${(r.totalMs / 1000).toFixed(1)} s)`));
  if (r.stats && r.stats.tests) {
    const t = r.stats.tests;
    console.log(dim(`  ${t.total} tests (${t.sample} examples, ${t.edge} edge, ${t.random} random) · compared ${r.stats.compared} · failed ${r.stats.failed} · references agree ${r.references && r.references.agreement !== null ? (r.references.agreement * 100).toFixed(1) + '%' : 'n/a'}`));
  }
  if (v === 'COMPILE_ERROR') console.log('\n' + r.compileError);
  const f = r.failures && r.failures[0];
  if (f) {
    console.log('\n' + bold('  Smallest failing input') + (f.minimized ? dim(' (shrunk)') : '') + (f.failsSample ? yellow(' — an example from the statement!') : ''));
    console.log('  ' + cyan(f.inputText.replace(/\n/g, '\n  ')));
    if (f.expected !== undefined) console.log('  expected: ' + green(f.expected.replace(/\n/g, ' ')));
    if (f.actual !== undefined) console.log('  got:      ' + red(f.actual.replace(/\n/g, ' ')));
    if (f.error) console.log('  error:    ' + red(f.error + (f.line ? ` (line ${f.line})` : '')));
    if (f.status === 'TLE') console.log('  got:      ' + red('time limit exceeded'));
    if (r.explanation) {
      console.log('\n  ' + bold('EN ') + r.explanation.en.summary + '\n     ' + dim(r.explanation.en.why));
      console.log('  ' + bold('HI ') + r.explanation.hi.summary + '\n     ' + dim(r.explanation.hi.why));
    }
  }
  if (r.speed && r.speed.findings && r.speed.findings.length) {
    console.log('\n  ' + yellow('Speed: ') + r.speed.findings.map((s) => s.message).join('\n         '));
  }
  for (const n of r.notes || []) console.log(dim('  note: ' + n));
}

async function cmdCheck(args) {
  if (!args.problem || !args.code) {
    console.error('Usage: doublecheck check -p problem.md -c solution.(java|js) [-l java|javascript] [-f methodName] [-n tests] [-s seed] [--md out.md] [--json out.json]');
    process.exit(2);
  }
  const { engine, sandbox, llm } = makeEngine();
  const problem = fs.readFileSync(args.problem, 'utf8');
  const code = fs.readFileSync(args.code, 'utf8');
  const language = args.language || (/\.java$/i.test(args.code) ? 'java' : /\.(m?js|cjs)$/i.test(args.code) ? 'javascript' : 'auto');
  console.error(dim(`DoubleCheck · sandbox ${sandbox.describe().kind} · GenAI ${llm.configured ? llm.provider + '/' + llm.model : 'not configured'}`));
  const r = await engine.check({ problem, code, language, functionName: args.functionName, tests: args.tests, seed: args.seed, explain: args.explain, shrink: args.shrink }, progressPrinter());
  printResult(r);
  const run = { _id: 'cli-' + Date.now().toString(36), createdAt: new Date(), title: (r.spec && r.spec.title) || path.basename(args.problem), language: r.language, status: 'done', result: r };
  if (args.md) { fs.writeFileSync(args.md, renderMarkdown(run)); console.log(dim(`\n  report written to ${args.md}`)); }
  if (args.json) { fs.writeFileSync(args.json, JSON.stringify(run, null, 2)); console.log(dim(`  json written to ${args.json}`)); }
  process.exitCode = r.verdict === 'BUG_FOUND' || r.verdict === 'COMPILE_ERROR' ? 1 : 0;
}

async function cmdExamples(args) {
  const { engine, sandbox } = makeEngine();
  console.log(dim(`Running built-in examples (offline, pre-generated references) · sandbox ${sandbox.describe().kind}\n`));
  let bad = 0;
  for (const ex of listExamples()) {
    if (args._[1] && !ex.slug.startsWith(args._[1])) continue;
    const e = loadExample(ex.slug);
    const t = Date.now();
    try {
      const r = await engine.check({ problem: e.problem, code: e.code, language: e.language, preset: e.preset });
      const ok = r.verdict === e.expect;
      if (!ok) bad++;
      const f = r.failures && r.failures[0];
      const detail = f ? `${f.status} on ${f.inputText.replace(/\n/g, ' ⏎ ').slice(0, 60)}` : `${r.stats.compared} tests passed`;
      console.log(`${ok ? green('✓') : red('✗')} ${ex.slug.padEnd(30)} ${(r.verdict === 'BUG_FOUND' ? red : r.verdict === 'NO_BUG_FOUND' ? green : yellow)(r.verdict.padEnd(13))} ${dim(((Date.now() - t) / 1000).toFixed(1) + 's')}  ${detail}`);
    } catch (err) {
      bad++;
      console.log(`${red('✗')} ${ex.slug.padEnd(30)} ${red('ERROR')} ${err.message}`);
    }
  }
  console.log(bad ? red(`\n${bad} example(s) did not give the expected verdict`) : green('\nAll examples gave the expected verdict.'));
  process.exitCode = bad ? 1 : 0;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const cmd = args._[0];
  if (args.help || !cmd) {
    console.log(`DoubleCheck — prove AI-written code wrong by running it

  doublecheck check -p problem.md -c Solution.java [options]
      -l, --language   java | javascript (default: from the file extension)
      -f, --function   method/function name to test (default: detected)
      -n, --tests      number of random tests (default 300)
      -s, --seed       random seed (default 2027)
      --md FILE        write a Markdown report
      --json FILE      write the full JSON result
      --no-explain     skip the GenAI explanation (use the template)

  doublecheck examples [prefix]   run the built-in examples offline
`);
    return;
  }
  if (cmd === 'check') return cmdCheck(args);
  if (cmd === 'examples') return cmdExamples(args);
  console.error('Unknown command: ' + cmd);
  process.exitCode = 2;
}

main().catch((e) => {
  console.error(red('Error: ') + e.message);
  process.exitCode = 2;
});
