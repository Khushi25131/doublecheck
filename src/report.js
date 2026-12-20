'use strict';
/** Markdown report for a finished run (download from the UI or print from the CLI). */

const VERDICT_TEXT = {
  BUG_FOUND: 'Bug found (reproducible)',
  NO_BUG_FOUND: 'No counterexample found',
  UNSURE: 'Unsure (references disagreed)',
  COMPILE_ERROR: 'Compile error',
};

function fence(s, lang = '') {
  const t = String(s === undefined || s === null ? '' : s);
  const ticks = t.includes('```') ? '````' : '```';
  return ticks + lang + '\n' + t.replace(/\s+$/, '') + '\n' + ticks;
}

function renderMarkdown(run) {
  const r = run.result || {};
  const lines = [];
  lines.push(`# DoubleCheck report: ${run.title || 'Untitled'}`);
  lines.push('');
  lines.push(`- **Verdict:** ${VERDICT_TEXT[r.verdict] || r.verdict || run.status}`);
  lines.push(`- **Language / mode:** ${r.language || run.language} / ${r.ioMode === 'stdin' ? 'full program (stdin/stdout)' : 'function' + (r.functionName ? ' `' + r.functionName + '`' : '')}`);
  if (r.stats && r.stats.tests) {
    const t = r.stats.tests;
    lines.push(`- **Tests:** ${t.total} (${t.sample} from the statement, ${t.edge} edge cases, ${t.random} random) + ${r.stats.maxTests || 0} maximum-size; seed ${r.seed}`);
    lines.push(`- **Compared:** ${r.stats.compared} · passed ${r.stats.passed} · failed ${r.stats.failed} · inconclusive ${r.stats.inconclusive} · skipped ${r.stats.skipped}`);
  }
  if (r.references) {
    const ag = r.references.agreement;
    lines.push(`- **References:** A ${r.references.A.status}, B ${r.references.B.status}; agreement ${ag === null || ag === undefined ? 'n/a' : (ag * 100).toFixed(1) + '%'}`);
  }
  if (r.llm) lines.push(`- **GenAI:** ${r.llm.preset ? 'pre-generated artifacts (built-in example)' : `${r.llm.provider} / ${r.llm.model}${r.llm.modelB ? ' + ' + r.llm.modelB : ''}`}`);
  if (r.sandbox) lines.push(`- **Sandbox:** ${r.sandbox.kind}${r.sandbox.isolated ? ' (isolated container, no network)' : ' (local processes)'}`);
  lines.push(`- **Run id:** ${run._id} · ${new Date(run.createdAt).toISOString()}`);
  lines.push('');

  if (r.verdict === 'COMPILE_ERROR') {
    lines.push('## Compile error');
    lines.push(fence(r.compileError));
  }
  const f = r.failures && r.failures[0];
  if (f) {
    lines.push('## Smallest failing input');
    lines.push('');
    lines.push(`Status: **${f.status}**${f.minimized ? ' (shrunk automatically)' : ''}${f.failsSample ? ' — this is one of the examples in the statement' : ''}`);
    lines.push('');
    lines.push('Input:');
    lines.push(fence(f.inputText));
    if (f.expected !== undefined) { lines.push('Expected (both references agree):'); lines.push(fence(f.expected)); }
    if (f.actual !== undefined) { lines.push('Your code returned:'); lines.push(fence(f.actual)); }
    if (f.error) { lines.push('Error:'); lines.push(fence(f.error + (f.line ? ` (line ${f.line})` : ''))); }
    if (r.explanation) {
      lines.push('### Explanation (English)');
      lines.push(`**${r.explanation.en.summary}**`);
      lines.push('');
      lines.push(r.explanation.en.why);
      if (r.explanation.en.fix) { lines.push(''); lines.push('Fix: ' + r.explanation.en.fix); }
      lines.push('');
      lines.push('### व्याख्या (हिन्दी)');
      lines.push(`**${r.explanation.hi.summary}**`);
      lines.push('');
      lines.push(r.explanation.hi.why);
      if (r.explanation.hi.fix) { lines.push(''); lines.push('सुधार: ' + r.explanation.hi.fix); }
      lines.push('');
    }
    if (r.failures.length > 1) {
      lines.push(`## Other failing inputs (${r.failureCount} failing tests in total)`);
      lines.push('');
      lines.push('| Test | Status | Input | Expected | Got |');
      lines.push('|---|---|---|---|---|');
      for (const x of r.failures.slice(1, 10)) {
        const cell = (s) => String(s === undefined || s === null ? '' : s).replace(/\|/g, '\\|').replace(/\n/g, ' ').slice(0, 80);
        lines.push(`| ${x.testId} | ${x.status} | \`${cell(x.inputText)}\` | \`${cell(x.expected)}\` | \`${cell(x.actual !== undefined ? x.actual : x.error)}\` |`);
      }
      lines.push('');
    }
  }
  if (r.speed && r.speed.checked) {
    lines.push('## Speed check (maximum-size input)');
    if (!r.speed.findings.length) lines.push(`Finished within the ${r.speed.limitMs} ms limit (slowest ${r.speed.maxMs} ms).`);
    for (const s of r.speed.findings) lines.push('- ' + s.message);
    lines.push('');
  }
  if (r.notes && r.notes.length) {
    lines.push('## Notes');
    for (const n of r.notes) lines.push('- ' + n);
    lines.push('');
  }
  lines.push('## How to reproduce');
  lines.push('Run the failing input above against your code locally, or re-run DoubleCheck with the same seed. The reference programs and generator used for this run are included below.');
  lines.push('');
  if (r.artifacts) {
    lines.push('<details><summary>Reference A</summary>\n\n' + fence(r.artifacts.refA, 'javascript') + '\n</details>\n');
    lines.push('<details><summary>Reference B</summary>\n\n' + fence(r.artifacts.refB, 'javascript') + '\n</details>\n');
    lines.push('<details><summary>Test generator</summary>\n\n' + fence(r.artifacts.generator, 'javascript') + '\n</details>\n');
  }
  lines.push('---');
  lines.push('Generated by DoubleCheck — a second-opinion verifier that proves AI-written code wrong by running it.');
  return lines.join('\n');
}

module.exports = { renderMarkdown, VERDICT_TEXT };
