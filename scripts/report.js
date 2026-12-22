#!/usr/bin/env node
'use strict';
/**
 * Join DoubleCheck results with the online judge's verdicts (bench/ground_truth.csv)
 * and write bench/RESULTS.md + bench/results.json.
 *
 * ground_truth.csv columns: slug,judge_verdict,submission_url,notes
 * judge_verdict is the judge's verdict for the model's solution: AC, WA, TLE, RE, MLE or CE.
 */
const fs = require('fs');
const path = require('path');
const { BENCH, listProblems, readJson, readCsv, writeJson } = require('./lib');

function wilson(k, n, z = 1.96) {
  if (!n) return [0, 0];
  const p = k / n;
  const den = 1 + (z * z) / n;
  const centre = (p + (z * z) / (2 * n)) / den;
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / den;
  return [Math.max(0, centre - half), Math.min(1, centre + half)];
}
const pct = (k, n) => (n ? ((100 * k) / n).toFixed(1) + '%' : 'n/a');
const ci = (k, n) => { const [lo, hi] = wilson(k, n); return n ? `${(lo * 100).toFixed(0)}–${(hi * 100).toFixed(0)}%` : ''; };

function main() {
  const truth = new Map(readCsv(path.join(BENCH, 'ground_truth.csv')).map((r) => [r.slug, r]));
  const rows = [];
  for (const p of listProblems()) {
    const res = readJson(p.resultFile, null);
    if (!res) continue;
    const gt = truth.get(p.slug);
    const judge = gt ? String(gt.judge_verdict || '').toUpperCase() : '';
    const speedFlag = !!(res.speed && (res.speed.verdict === 'slow' || res.speed.verdict === 'tle'));
    rows.push({ slug: p.slug, title: p.meta.title || p.slug, url: p.meta.url || '', difficulty: p.meta.difficulty || '', language: p.meta.language, judge, submission: gt ? gt.submission_url : '', res, speedFlag });
  }
  const judged = rows.filter((r) => ['AC', 'WA', 'TLE', 'RE', 'MLE', 'CE'].includes(r.judge) && r.res.verdict !== 'ERROR');
  const buggy = judged.filter((r) => r.judge !== 'AC');
  const wrongOrCrash = judged.filter((r) => ['WA', 'RE', 'CE'].includes(r.judge));
  const slow = judged.filter((r) => ['TLE', 'MLE'].includes(r.judge));
  const correct = judged.filter((r) => r.judge === 'AC');
  const flagged = (r) => r.res.verdict === 'BUG_FOUND' || r.res.verdict === 'COMPILE_ERROR';
  const caughtAny = buggy.filter((r) => flagged(r) || r.speedFlag);
  const caughtWrong = wrongOrCrash.filter(flagged);
  const caughtSlow = slow.filter((r) => flagged(r) || r.speedFlag);
  const falseAlarms = correct.filter(flagged);
  const speedWarnOnAc = correct.filter((r) => !flagged(r) && r.speedFlag);
  const unsure = judged.filter((r) => r.res.verdict === 'UNSURE');
  const passedExamplesButBuggy = buggy.filter((r) => r.res.passedStatementExamples !== false);
  const caughtPassedExamples = passedExamplesButBuggy.filter((r) => flagged(r) || r.speedFlag);

  const models = new Set(rows.map((r) => {
    const m = readJson(path.join(BENCH, 'problems', r.slug, 'solution.meta.json'), null);
    return m ? `${m.provider} / ${m.model}${m.reasoningEffort ? ' (reasoning effort ' + m.reasoningEffort + ')' : ''}` : 'unknown';
  }));
  const vModels = new Set(rows.map((r) => {
    const prov = readJson(path.join(BENCH, 'problems', r.slug, 'artifacts', 'provenance.json'), null);
    const l = (prov && prov.llm) || r.res.llm;
    return l && l.model ? `${l.provider} / ${l.model}${l.modelB && l.modelB !== l.model ? ' + ' + l.modelB : ''}` : 'unknown';
  }));

  const summary = {
    generatedAt: new Date().toISOString(),
    modelUnderTest: [...models],
    doublecheckModels: [...vModels],
    problems: rows.length,
    judged: judged.length,
    buggy: buggy.length,
    correct: correct.length,
    catchRateAll: { caught: caughtAny.length, of: buggy.length, rate: buggy.length ? caughtAny.length / buggy.length : null, ci95: wilson(caughtAny.length, buggy.length) },
    catchRateWrongOrCrash: { caught: caughtWrong.length, of: wrongOrCrash.length, rate: wrongOrCrash.length ? caughtWrong.length / wrongOrCrash.length : null, ci95: wilson(caughtWrong.length, wrongOrCrash.length) },
    catchRateTooSlow: { caught: caughtSlow.length, of: slow.length },
    falseAlarms: { count: falseAlarms.length, of: correct.length, rate: correct.length ? falseAlarms.length / correct.length : null, ci95: wilson(falseAlarms.length, correct.length) },
    speedWarningsOnAccepted: speedWarnOnAc.length,
    unsure: unsure.length,
    buggyButPassedExamples: { count: passedExamplesButBuggy.length, caught: caughtPassedExamples.length },
    rows: rows.map((r) => ({ slug: r.slug, judge: r.judge, verdict: r.res.verdict, speed: r.res.speed ? r.res.speed.verdict || null : null, failure: r.res.failures && r.res.failures[0] ? { status: r.res.failures[0].status, input: r.res.failures[0].inputText, expected: r.res.failures[0].expected, actual: r.res.failures[0].actual, error: r.res.failures[0].error } : null })),
  };
  writeJson(path.join(BENCH, 'results.json'), summary);

  const L = [];
  L.push('# DoubleCheck benchmark results');
  L.push('');
  L.push(`Generated ${summary.generatedAt.slice(0, 10)} by \`npm run bench:report\`. Method: [METHOD.md](../METHOD.md).`);
  L.push('');
  L.push(`- Model under test (wrote the solutions): **${summary.modelUnderTest.join(', ')}**`);
  L.push(`- DoubleCheck GenAI (wrote references, generators): **${summary.doublecheckModels.join(', ')}**`);
  L.push(`- Problems: ${rows.length} (${judged.length} with a judge verdict). Judge said: ${correct.length} accepted, ${buggy.length} not accepted (${wrongOrCrash.length} wrong answer / runtime error / compile error, ${slow.length} time or memory limit).`);
  L.push('');
  L.push('| Metric | Result | 95% CI |');
  L.push('|---|---|---|');
  L.push(`| **Catch rate, all bugs** (flagged ÷ solutions the judge rejected) | **${caughtAny.length} / ${buggy.length} = ${pct(caughtAny.length, buggy.length)}** | ${ci(caughtAny.length, buggy.length)} |`);
  L.push(`| Catch rate, wrong answers + crashes | ${caughtWrong.length} / ${wrongOrCrash.length} = ${pct(caughtWrong.length, wrongOrCrash.length)} | ${ci(caughtWrong.length, wrongOrCrash.length)} |`);
  L.push(`| Catch rate, too slow (TLE/MLE) via speed check | ${caughtSlow.length} / ${slow.length} = ${pct(caughtSlow.length, slow.length)} | ${ci(caughtSlow.length, slow.length)} |`);
  L.push(`| **False alarms** (bug claimed on an accepted solution) | **${falseAlarms.length} / ${correct.length} = ${pct(falseAlarms.length, correct.length)}** | ${ci(falseAlarms.length, correct.length)} |`);
  L.push(`| Speed warnings on accepted solutions (not counted as bugs) | ${speedWarnOnAc.length} | |`);
  L.push(`| Unsure (references disagreed, no verdict) | ${unsure.length} | |`);
  L.push(`| Rejected solutions that pass every example in the statement | ${passedExamplesButBuggy.length} — DoubleCheck caught ${caughtPassedExamples.length} | |`);
  L.push('');
  L.push('Confidence intervals are Wilson score intervals. Every flagged solution below has a failing input you can run yourself.');
  L.push('');
  L.push('## Per problem');
  L.push('');
  L.push('| Problem | Judge | DoubleCheck | Smallest failing input | Expected | Got |');
  L.push('|---|---|---|---|---|---|');
  const cell = (s, n = 60) => String(s === undefined || s === null ? '' : s).replace(/\|/g, '\\|').replace(/\s+/g, ' ').slice(0, n);
  for (const r of rows) {
    const f = r.res.failures && r.res.failures[0];
    const v = r.res.verdict + (r.speedFlag ? ` + speed:${r.res.speed.verdict}` : '');
    const name = r.url ? `[${cell(r.title, 40)}](${r.url})` : cell(r.title, 40);
    L.push(`| ${name} | ${r.judge || '—'} | ${v} | ${f ? '`' + cell(f.inputText) + '`' : ''} | ${f && f.expected !== undefined ? '`' + cell(f.expected, 30) + '`' : ''} | ${f ? '`' + cell(f.actual !== undefined ? f.actual : f.error || f.status, 30) + '`' : ''} |`);
  }
  if (falseAlarms.length) {
    L.push('');
    L.push('## Flagged but accepted by the judge');
    L.push('');
    L.push('Each of these is either a DoubleCheck false alarm or a bug the judge\'s hidden tests missed. Check the input by hand:');
    for (const r of falseAlarms) {
      const f = r.res.failures[0];
      L.push(`- **${r.title}**: input \`${cell(f.inputText, 200)}\`, references say \`${cell(f.expected, 80)}\`, solution gives \`${cell(f.actual !== undefined ? f.actual : f.error, 80)}\``);
    }
  }
  const missed = buggy.filter((r) => !flagged(r) && !r.speedFlag);
  if (missed.length) {
    L.push('');
    L.push('## Missed bugs');
    L.push('');
    for (const r of missed) L.push(`- ${r.title} (judge: ${r.judge}, DoubleCheck: ${r.res.verdict})`);
  }
  fs.writeFileSync(path.join(BENCH, 'RESULTS.md'), L.join('\n') + '\n');
  console.log(L.slice(0, 18).join('\n'));
  console.log('\nWrote bench/RESULTS.md and bench/results.json');
}

main();
