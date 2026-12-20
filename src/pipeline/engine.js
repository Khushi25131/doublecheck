'use strict';
/**
 * DoubleCheck engine: the full differential-testing pipeline.
 *
 *   read code -> spec (GenAI) -> reference A + reference B + generator (GenAI)
 *   -> generate & validate tests (sandbox) -> run candidate + both references (sandbox)
 *   -> check references on the statement's examples (fix with GenAI if needed)
 *   -> vote per test -> shrink the failing input -> speed check -> explain (EN + HI)
 *
 * A bug is reported only when BOTH independent references agree with each
 * other and disagree with the candidate on a validated input.
 */
const { detectLanguage, detectMode, prepareJava, jsInfo, jsParamCount } = require('./detect');
const { sameOutput, display } = require('./compare');
const { shrinkCandidates, inputSize } = require('./shrink');
const { explain } = require('./explain');
const artifacts = require('./artifacts');

const SIZES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 2, 3, 4, 5, 6, 3, 4, 5, 8, 10];
const MAX_CODE = 100 * 1024;
const MAX_PROBLEM = 40 * 1024;
const MAX_SMALL_INPUT = 2000; // characters of JSON per random/edge input

class UserError extends Error {}

class Engine {
  /**
   * @param {{sandbox, llm, llmB?}} deps llmB is an optional second model for reference B
   */
  constructor({ sandbox, llm, llmB }) {
    this.sandbox = sandbox;
    this.llm = llm;
    this.llmB = llmB && llmB.configured ? llmB : llm;
  }

  /**
   * @param {object} input {problem, code, language, functionName, tests, seed, preset, shrink, explain, speed}
   * @param {function} onEvent receives {type, ...}
   */
  async check(input, onEvent = () => {}) {
    const t0 = Date.now();
    const timings = {};
    const stage = async (name, fn) => {
      const s = Date.now();
      onEvent({ type: 'stage', stage: name, status: 'start' });
      try {
        const r = await fn();
        timings[name] = Date.now() - s;
        onEvent({ type: 'stage', stage: name, status: 'done', ms: timings[name] });
        return r;
      } catch (e) {
        timings[name] = Date.now() - s;
        onEvent({ type: 'stage', stage: name, status: 'error', message: e.message });
        throw e;
      }
    };

    const problem = String(input.problem || '').trim();
    const code = String(input.code || '').replace(/\r\n/g, '\n');
    if (!code.trim()) throw new UserError('Paste the code you want to check.');
    if (code.length > MAX_CODE) throw new UserError('The code is too long (limit 100 KB).');
    if (problem.length > MAX_PROBLEM) throw new UserError('The problem statement is too long (limit 40 KB).');
    const preset = input.preset || null;
    if (!preset && !problem) throw new UserError('Paste the problem statement too: DoubleCheck needs it to write independent references and tests.');
    if (!preset && !this.llm.configured && this.llm.cacheMode !== 'readonly') {
      throw new UserError('No GenAI model is configured on this server. Set LLM_PROVIDER, LLM_MODEL and LLM_API_KEY in .env, or try one of the built-in examples (they run offline).');
    }
    const count = clampInt(input.tests, 20, 2000, 300);
    const seed = clampInt(input.seed, 0, 2 ** 31 - 1, 2027);
    const doShrink = input.shrink !== false;
    const doSpeed = input.speed !== false;
    const llmUsed = { spec: null, refA: null, refB: null, generator: null };
    const notes = [];

    // ---------------------------------------------------------------- 1. read
    const facts = await stage('read', async () => {
      const language = !input.language || input.language === 'auto' ? detectLanguage(code) : input.language;
      if (!['java', 'javascript'].includes(language)) throw new UserError('Only Java and JavaScript are supported right now.');
      const ioMode = detectMode(language, code);
      const f = { language, ioMode };
      const wanted = input.functionName || (preset && preset.spec && preset.spec.functionName) || null;
      if (language === 'java') {
        const p = prepareJava(code, ioMode, wanted);
        if (ioMode === 'stdin' && !p.className) throw new UserError('Could not find the class with main().');
        if (ioMode === 'fn' && (!p.className || !p.method)) throw new UserError('Could not find a method to test. Use LeetCode style (class Solution with a public method) or a full program with main().');
        Object.assign(f, { java: p, functionName: p.method });
        if (ioMode === 'fn') {
          const m = p.info.methods.find((x) => x.name === p.method);
          f.javaParams = artifacts.parseJavaParams(m ? m.params : '');
          f.javaReturn = m ? m.returnType : '';
          f.signature = `${f.javaReturn} ${p.method}(${m ? m.params : ''})`;
        }
      } else {
        const info = jsInfo(code);
        if (ioMode === 'fn') {
          let name = wanted && (info.functions.includes(wanted) || info.hasSolutionClass) ? wanted : null;
          if (!name) name = info.functions[0] || null;
          if (!name) throw new UserError('Could not find a function to test in the JavaScript code.');
          f.functionName = name;
          const pc = jsParamCount(code, name);
          const m = new RegExp('function\\s+' + name.replace(/\$/g, '\\$') + '\\s*\\(([^)]*)\\)|' + name.replace(/\$/g, '\\$') + '\\s*=\\s*(?:async\\s+)?(?:function\\s*\\(([^)]*)\\)|\\(([^)]*)\\)\\s*=>)').exec(code);
          const plist = m ? (m[1] ?? m[2] ?? m[3] ?? '') : '';
          f.jsParamNames = plist.split(',').map((s) => s.trim().replace(/=.*$/, '').replace(/^\.\.\./, '')).filter(Boolean);
          if (pc !== null && f.jsParamNames.length !== pc) f.jsParamNames = [];
          f.signature = `${name}(${plist})`;
        }
      }
      return f;
    });

    // ---------------------------------------------------------------- 2. spec
    const spec = await stage('spec', async () => {
      if (preset && preset.spec) return artifacts.normalizeSpec(preset.spec, facts);
      const r = await artifacts.makeSpec(this.llm, { problem, language: facts.language, facts });
      llmUsed.spec = r.model;
      return r.spec;
    });

    // ---------------------------------------------------- 3. references + generator
    let refA, refB, generator;
    await stage('genai', async () => {
      if (preset && preset.refA && preset.refB && preset.generator) {
        refA = preset.refA; refB = preset.refB; generator = preset.generator;
        return;
      }
      const [a, b, g] = await Promise.all([
        preset && preset.refA ? { code: preset.refA } : artifacts.makeReference(this.llm, { problem, spec, variant: 'A' }),
        preset && preset.refB ? { code: preset.refB } : artifacts.makeReference(this.llmB, { problem, spec, variant: 'B' }),
        preset && preset.generator ? { code: preset.generator } : artifacts.makeGenerator(this.llm, { problem, spec }),
      ]);
      refA = a.code; refB = b.code; generator = g.code;
      llmUsed.refA = a.model || null; llmUsed.refB = b.model || null; llmUsed.generator = g.model || null;
    });

    // ---------------------------------------------------------------- 4. tests
    const genOnce = async (genCode) => {
      const steps = await this.sandbox.run({
        steps: [{ id: 'gen', kind: 'generate', module: 'generator.js', config: { seed, count, sizes: SIZES, edge: true, max: doSpeed ? 1 : 0, ioMode: spec.ioMode, timeMs: 2000 } }],
      }, { 'generator.js': genCode }, { timeoutMs: 180000 });
      return steps.gen;
    };
    const testsInfo = await stage('tests', async () => {
      let g = await genOnce(generator);
      // Random/edge inputs must stay small: the references are brute force.
      const small = (t) => t.kind === 'max' || String(t.input).length <= MAX_SMALL_INPUT;
      const usable = (x) => (x.tests || []).filter((t) => t.valid && t.kind !== 'max' && small(t)).length;
      const oversized = (x) => (x.tests || []).filter((t) => t.valid && t.kind === 'random' && !small(t)).length;
      const randomCount = (x) => (x.tests || []).filter((t) => t.kind === 'random').length;
      const tooBig = (x) => randomCount(x) > 0 && oversized(x) > 0.3 * randomCount(x);
      if ((g.status !== 'ok' || usable(g) < Math.min(10, count) || tooBig(g)) && !(preset && preset.generator) && this.llm.configured) {
        const invalid = (g.tests || []).filter((t) => !t.valid).length;
        const problems = [];
        if (g.status !== 'ok') problems.push(g.error);
        if (invalid) problems.push(`${invalid} of ${(g.tests || []).length} inputs failed your own validate()${g.errorSamples && g.errorSamples.length ? '; errors: ' + g.errorSamples.join(' | ') : ''}`);
        if (tooBig(g)) problems.push(`${oversized(g)} of ${randomCount(g)} inputs from generate() were far too large (over ${MAX_SMALL_INPUT} characters of JSON). generate(rng, size) must keep every collection, string and node count at most size (size is 1 to 10). Never scale size up (no size * 1000); large inputs belong only in maxCase()`);
        const fixed = await artifacts.makeGenerator(this.llm, { problem, spec, feedback: problems.join('. ') || 'too few usable inputs' });
        generator = fixed.code;
        g = await genOnce(generator);
        notes.push('The test generator was regenerated once after a self-check failed' + (problems.length ? ': ' + problems.map((x) => x.split(':')[0].split(' (')[0]).join('; ') : '') + '.');
      }
      const droppedOversized = (g.tests || []).filter((t) => t.valid && t.kind !== 'max' && !small(t)).length;
      if (droppedOversized) notes.push(`${droppedOversized} generated inputs were larger than ${MAX_SMALL_INPUT} characters and were skipped (references are brute force; large inputs are only used for the speed check).`);
      g.tests = (g.tests || []).filter(small);
      const all = g.tests || [];
      const tests = [];
      spec.samples.forEach((s, k) => {
        tests.push({ id: 'S' + (k + 1), kind: 'sample', input: JSON.stringify(s.input), expected: spec.ioMode === 'stdin' ? s.output : JSON.stringify(s.output) });
      });
      let e = 0, r = 0;
      for (const t of all) {
        if (!t.valid || t.kind === 'max') continue;
        tests.push({ id: t.kind === 'edge' ? 'E' + (++e) : 'R' + (++r), kind: t.kind, size: t.size, input: t.input });
      }
      const maxTests = all.filter((t) => t.kind === 'max' && t.valid).map((t, k) => ({ id: 'M' + (k + 1), kind: 'max', input: t.input }));
      return {
        tests, maxTests,
        dropped: all.filter((t) => !t.valid).length,
        droppedOversized,
        generatorErrors: g.errors || 0,
        generatorStatus: g.status, generatorError: g.error || null,
      };
    });
    const { tests, maxTests } = testsInfo;
    if (tests.length === 0) throw new UserError('No valid test inputs could be generated for this problem' + (testsInfo.generatorError ? ': ' + testsInfo.generatorError : '.'));

    // ---------------------------------------------------------------- 5. run
    const cand = this._candidateStep(facts, spec);
    const files = this._candidateFiles(facts, code);
    files['tests.json'] = JSON.stringify(tests.map((t) => t.input));
    files['refA.js'] = refA;
    files['refB.js'] = refB;
    const refStep = (id, file) => ({ id, kind: 'js', file, ioMode: spec.ioMode === 'stdin' ? 'stdin' : 'fn', entry: 'solve', tests: 'tests.json', timeMs: 4000, maxTle: 25, filename: id === 'refA' ? 'referenceA.js' : 'referenceB.js' });
    const steps = [
      Object.assign({}, cand, { id: 'cand', tests: 'tests.json', timeMs: 2000, group: 0 }),
      Object.assign(refStep('refA', 'refA.js'), { group: 0 }),
      Object.assign(refStep('refB', 'refB.js'), { group: 0 }),
    ];
    const speedLimit = spec.timeLimitMs;
    if (doSpeed && maxTests.length) {
      files['max.json'] = JSON.stringify(maxTests.map((t) => t.input));
      steps.push(Object.assign({}, cand, { id: 'candMax', tests: 'max.json', timeMs: speedLimit * 3, noOutput: true, maxTle: 1, group: 1 }));
    }
    const run = await stage('run', () => this.sandbox.run({ steps }, files, {
      timeoutMs: 15 * 60 * 1000,
      onProgress: (p) => onEvent({ type: 'progress', stage: 'run', step: p.step, done: p.done, total: p.total }),
    }));

    const base = {
      version: 1,
      language: facts.language,
      ioMode: spec.ioMode,
      functionName: facts.functionName || null,
      spec,
      seed,
      artifacts: { refA, refB, generator },
      sandbox: this.sandbox.describe(),
      llm: { provider: this.llm.provider, model: this.llm.model || null, modelB: this.llmB.model || null, used: llmUsed, preset: !!preset },
      notes,
    };

    if (run.cand.status === 'compile_error') {
      return Object.assign(base, finish({ verdict: 'COMPILE_ERROR', compileError: run.cand.error, stats: { tests: countKinds(tests) }, timings, t0 }));
    }
    if (run.cand.status !== 'ok') throw new Error('Could not run the code: ' + (run.cand.error || 'unknown error'));
    const candRes = run.cand.results;
    const compileIssue = candRes.find((r) => r && r.compile);
    if (compileIssue) {
      return Object.assign(base, finish({ verdict: 'COMPILE_ERROR', compileError: compileIssue.err + (compileIssue.line ? ` (line ${compileIssue.line})` : ''), stats: { tests: countKinds(tests) }, timings, t0 }));
    }

    // ------------------------------------------------- 6. check references on examples
    const refs = {
      A: { code: refA, results: okResults(run.refA), error: run.refA.status === 'ok' ? null : run.refA.error, status: 'unverified', fixes: 0 },
      B: { code: refB, results: okResults(run.refB), error: run.refB.status === 'ok' ? null : run.refB.error, status: 'unverified', fixes: 0 },
    };
    await stage('verify', async () => {
      const sampleIdx = tests.map((t, i) => (t.kind === 'sample' ? i : -1)).filter((i) => i >= 0);
      for (const key of ['A', 'B']) {
        const ref = refs[key];
        for (let attempt = 0; attempt <= 2; attempt++) {
          if (!ref.results) { ref.status = 'broken'; }
          const fails = ref.results ? sampleIdx.filter((i) => !(ref.results[i] && ref.results[i].status === 'ok' && sameOutput(ref.results[i].out, tests[i].expected, spec))) : sampleIdx;
          if (ref.results && sampleIdx.length === 0) { ref.status = 'unverified'; break; }
          if (ref.results && fails.length === 0) { ref.status = 'verified'; break; }
          ref.status = ref.results ? 'failed-examples' : 'broken';
          const canFix = !(preset && preset['ref' + key]) && (key === 'A' ? this.llm : this.llmB).configured && attempt < 2;
          if (!canFix) break;
          const failures = !ref.results ? [{ input: '(every input)', expected: '(any output)', status: 'error', err: ref.error }] : fails.slice(0, 3).map((i) => ({
            input: JSON.parse(tests[i].input),
            expected: spec.ioMode === 'stdin' ? tests[i].expected : JSON.parse(tests[i].expected),
            got: ref.results && ref.results[i] && ref.results[i].status === 'ok' ? ref.results[i].out : undefined,
            status: ref.results && ref.results[i] ? ref.results[i].status : 'error',
            err: ref.results && ref.results[i] ? ref.results[i].err : ref.error,
          }));
          const fixed = await artifacts.fixReference(key === 'A' ? this.llm : this.llmB, { problem, spec, code: ref.code, failures, variant: key, attempt: attempt + 1 });
          ref.code = fixed.code;
          ref.fixes++;
          const rr = await this.sandbox.run({ steps: [refStep('ref' + key, 'ref.js')] }, { 'ref.js': ref.code, 'tests.json': files['tests.json'] }, { timeoutMs: 10 * 60 * 1000 });
          ref.results = okResults(rr['ref' + key]);
          ref.error = rr['ref' + key].status === 'ok' ? null : rr['ref' + key].error;
          notes.push(`Reference ${key} failed the statement's examples and was regenerated (attempt ${attempt + 1}).`);
        }
      }
      base.artifacts.refA = refs.A.code;
      base.artifacts.refB = refs.B.code;
    });

    // ---------------------------------------------------------------- 7. judge
    const usableA = refs.A.results && refs.A.status !== 'failed-examples' && refs.A.status !== 'broken';
    const usableB = refs.B.results && refs.B.status !== 'failed-examples' && refs.B.status !== 'broken';
    const judged = await stage('judge', async () => judgeAll(tests, candRes, usableA ? refs.A.results : null, usableB ? refs.B.results : null, spec));

    // ---------------------------------------------------------------- 8. shrink
    let failures = judged.failures;
    if (failures.length && doShrink && spec.ioMode === 'fn') {
      await stage('shrink', async () => {
        const best = failures[0];
        const shrunk = await this._shrink(best, { facts, spec, code, files, cand, generator, refA: refs.A.code, refB: refs.B.code, usableA, usableB });
        if (shrunk && inputSize(shrunk.input) < inputSize(best.input)) {
          shrunk.originalInput = best.input;
          shrunk.originalId = best.testId;
          failures = [shrunk].concat(failures);
        }
      });
    }

    // ---------------------------------------------------------------- 9. speed
    const speed = { checked: false, limitMs: speedLimit, findings: [] };
    if (doSpeed && run.candMax && run.candMax.status === 'ok') {
      speed.checked = true;
      run.candMax.results.forEach((r, k) => {
        const t = maxTests[k];
        if (!r || !t) return;
        speed.maxMs = Math.max(speed.maxMs || 0, r.ms || 0);
        if (r.status === 'tle') speed.findings.push({ testId: t.id, kind: 'tle', ms: r.ms, message: `Did not finish within ${speedLimit * 3} ms (3x the ${speedLimit} ms limit) on a maximum-size input.` });
        else if (r.status === 'ok' && r.ms > speedLimit) speed.findings.push({ testId: t.id, kind: 'slow', ms: r.ms, message: `Took ${r.ms} ms on a maximum-size input (limit ${speedLimit} ms).` });
        else if (r.status === 're') {
          const jsStack = facts.language === 'javascript' && /call stack/i.test(r.err || '');
          speed.findings.push({ testId: t.id, kind: jsStack ? 'deep-recursion' : 'crash', ms: r.ms, message: (jsStack ? 'Recursion too deep for a maximum-size input: ' : 'Crashed on a maximum-size input: ') + (r.err || '') });
          if (!jsStack && failures.length === 0) {
            failures.push({ testId: t.id, kind: 'max', status: 'RE', input: t.input, inputText: display(t.input, 'fn', 300), error: r.err || 'runtime error', line: r.line || null, expected: undefined, actual: undefined, confirmed: true, maxCase: true });
          }
        }
      });
      speed.verdict = speed.findings.some((f) => f.kind === 'tle') ? 'tle' : speed.findings.some((f) => f.kind === 'slow') ? 'slow' : 'ok';
    }

    // ---------------------------------------------------------------- 10. verdict
    const st = judged.stats;
    let verdict;
    if (failures.length) verdict = 'BUG_FOUND';
    else if (st.compared === 0 || (!usableA && !usableB)) verdict = 'UNSURE';
    else if (st.inconclusive > 0.25 * (st.compared + st.inconclusive)) verdict = 'UNSURE';
    else verdict = 'NO_BUG_FOUND';

    // ---------------------------------------------------------------- 11. explain
    let explanation = null;
    if (failures.length) {
      explanation = await stage('explain', () => explain({ llm: this.llm, problem, code, language: facts.language, failure: failures[0], spec, useLlm: input.explain !== false }));
    }

    return Object.assign(base, finish({
      verdict,
      failures: failures.slice(0, 20),
      failureCount: judged.failures.length,
      explanation,
      speed,
      references: {
        A: { status: refs.A.status, fixes: refs.A.fixes, usable: !!usableA },
        B: { status: refs.B.status, fixes: refs.B.fixes, usable: !!usableB },
        agreement: st.bothOk ? st.refAgree / st.bothOk : null,
      },
      stats: Object.assign({ tests: countKinds(tests), maxTests: maxTests.length, droppedInvalid: testsInfo.dropped, droppedOversized: testsInfo.droppedOversized, generatorErrors: testsInfo.generatorErrors }, st),
      timings, t0,
    }));
  }

  _candidateStep(facts, spec) {
    if (facts.language === 'java') {
      return {
        kind: 'java', source: 'cand/' + facts.java.fileName, className: facts.java.className, method: facts.java.method,
        ioMode: spec.ioMode, inPlace: spec.inPlaceParam === null ? -1 : spec.inPlaceParam, extraSources: facts.java.extraSources,
      };
    }
    if (spec.ioMode === 'stdin') return { kind: 'js-stdin', file: 'cand.js' };
    return {
      kind: 'js', file: 'cand.js', ioMode: 'fn', entry: facts.functionName, filename: 'solution.js',
      paramTypes: spec.params.map((p) => p.type), inPlace: spec.inPlaceParam === null ? -1 : spec.inPlaceParam,
    };
  }

  _candidateFiles(facts, code) {
    if (facts.language === 'java') return { ['cand/' + facts.java.fileName]: facts.java.source };
    return { 'cand.js': code };
  }

  async _shrink(start, ctx) {
    let current = start;
    const deadline = Date.now() + 60000;
    for (let round = 0; round < 15 && Date.now() < deadline; round++) {
      let args;
      try { args = JSON.parse(current.input); } catch (e) { return current === start ? null : current; }
      const cands = shrinkCandidates(args, 60).map((v) => JSON.stringify(v)).filter((s) => inputSize(s) < inputSize(current.input));
      if (!cands.length) break;
      const files = Object.assign({}, ctx.files, { 'shrink.json': JSON.stringify(cands), 'generator.js': ctx.generator, 'refA.js': ctx.refA, 'refB.js': ctx.refB });
      const refStep = (id, file) => ({ id, kind: 'js', file, ioMode: 'fn', entry: 'solve', tests: 'shrink.json', timeMs: 3000, maxTle: 60, group: 0 });
      const res = await this.sandbox.run({
        steps: [
          { id: 'valid', kind: 'validate', module: 'generator.js', tests: 'shrink.json', group: 0 },
          Object.assign({}, ctx.cand, { id: 'cand', tests: 'shrink.json', timeMs: 2000, maxTle: 60, group: 0 }),
          refStep('refA', 'refA.js'),
          refStep('refB', 'refB.js'),
        ],
      }, files, { timeoutMs: 5 * 60 * 1000 });
      if (res.valid.status !== 'ok' || res.cand.status !== 'ok') break;
      const tmp = cands.map((input, k) => ({ id: 'shrink', kind: 'shrunk', input }));
      const verdicts = judgeAll(tmp, res.cand.results, ctx.usableA ? okResults(res.refA) : null, ctx.usableB ? okResults(res.refB) : null, ctx.spec);
      let next = null;
      for (const f of verdicts.failures.sort((x, y) => inputSize(x.input) - inputSize(y.input))) {
        const k = cands.indexOf(f.input);
        if (k >= 0 && res.valid.valid[k]) { next = f; break; }
      }
      if (!next) break;
      next.testId = start.testId + '-min';
      next.kind = 'shrunk';
      next.minimized = true;
      current = next;
    }
    return current === start ? null : current;
  }
}

function okResults(step) {
  return step && step.status === 'ok' ? step.results : null;
}

function countKinds(tests) {
  const c = { sample: 0, edge: 0, random: 0, total: tests.length };
  for (const t of tests) if (c[t.kind] !== undefined) c[t.kind]++;
  return c;
}

/** Per-test voting. Returns failures (confirmed only) and statistics. */
function judgeAll(tests, cand, refA, refB, spec) {
  const stats = { compared: 0, passed: 0, failed: 0, inconclusive: 0, skipped: 0, bothOk: 0, refAgree: 0, failsByStatus: { WA: 0, RE: 0, TLE: 0, OLE: 0 } };
  const failures = [];
  for (let i = 0; i < tests.length; i++) {
    const t = tests[i];
    const c = cand[i];
    const a = refA && refA[i] && refA[i].status === 'ok' ? refA[i] : null;
    const b = refB && refB[i] && refB[i].status === 'ok' ? refB[i] : null;
    if (!c || c.status === 'skipped') { stats.skipped++; continue; }
    let consensus = null;
    let confirmed = false;
    if (a && b) {
      stats.bothOk++;
      if (sameOutput(a.out, b.out, spec)) { stats.refAgree++; consensus = a.out; confirmed = true; }
    }
    if (t.kind === 'sample' && t.expected !== undefined) {
      // The statement's own example is a third, independent vote.
      if ((a && sameOutput(a.out, t.expected, spec)) || (b && sameOutput(b.out, t.expected, spec))) { consensus = t.expected; confirmed = true; }
    }
    if (!confirmed) {
      if (!a && !b) { stats.skipped++; continue; }
      stats.inconclusive++;
      continue;
    }
    stats.compared++;
    let status = null;
    if (c.status === 'ok') status = sameOutput(c.out, consensus, spec) ? null : 'WA';
    else if (c.status === 're') status = 'RE';
    else if (c.status === 'tle') status = 'TLE';
    else if (c.status === 'ole') status = 'OLE';
    if (!status) { stats.passed++; continue; }
    stats.failed++;
    stats.failsByStatus[status] = (stats.failsByStatus[status] || 0) + 1;
    failures.push({
      testId: t.id,
      kind: t.kind,
      status,
      input: t.input,
      inputText: prettyInput(t.input, spec),
      expected: display(consensus, spec.ioMode, 2000),
      actual: c.status === 'ok' ? display(c.out, spec.ioMode, 2000) : undefined,
      error: c.err || null,
      line: c.line || null,
      ms: c.ms,
      failsSample: t.kind === 'sample',
      confirmed: true,
    });
  }
  failures.sort((x, y) => (x.failsSample === y.failsSample ? inputSize(x.input) - inputSize(y.input) : x.failsSample ? -1 : 1));
  return { failures, stats };
}

function prettyInput(text, spec) {
  if (spec.ioMode === 'stdin') {
    try { return display(JSON.parse(text), 'stdin', 2000); } catch (e) { return text; }
  }
  try {
    const args = JSON.parse(text);
    if (Array.isArray(args) && spec.params && spec.params.length === args.length) {
      return display(args.map((v, i) => `${spec.params[i].name} = ${JSON.stringify(v)}`).join(', '), 'fn', 2000);
    }
  } catch (e) { /* fall through */ }
  return display(text, 'fn', 2000);
}

function finish(o) {
  const t0 = o.t0;
  delete o.t0;
  o.totalMs = Date.now() - t0;
  return o;
}

function clampInt(v, lo, hi, dflt) {
  const n = Number.parseInt(v, 10);
  if (!Number.isFinite(n)) return dflt;
  return Math.max(lo, Math.min(hi, n));
}

module.exports = { Engine, UserError, judgeAll };
