'use strict';
/**
 * GenAI steps: problem spec, two independent reference solutions, and the
 * adversarial test generator. Every generated program is syntax-checked on
 * the host (compile only, never executed here) and retried once if broken.
 */
const vm = require('vm');
const prompts = require('../llm/prompts');
const { extractCode, extractJson, LlmError } = require('../llm/client');

const COMPARISONS = new Set(['exact', 'unordered', 'unordered_deep']);
const IDENT = /^[A-Za-z_$][\w$]*$/;

function syntaxError(code) {
  try {
    new vm.Script(code, { filename: 'check.js' }); // compiles only; nothing runs
    return null;
  } catch (e) {
    return e.message;
  }
}

function definesFunction(code, name) {
  return new RegExp('function\\s+' + name + '\\s*\\(|\\b(?:const|let|var)\\s+' + name + '\\s*=').test(code);
}

async function genCode(llm, { prompt, temperature, tag, mustDefine }) {
  let lastProblem = '';
  for (let attempt = 0; attempt < 3; attempt++) {
    const r = await llm.complete({ system: prompts.SYSTEM, prompt: attempt === 0 ? prompt : prompt + `\n\nIMPORTANT: your previous answer was unusable (${lastProblem}). Return valid JavaScript in one code block.`, temperature: attempt === 0 ? temperature : Math.min(1, temperature + 0.2), tag: tag + (attempt ? '#retry' + attempt : '') });
    const code = extractCode(r.text);
    const err = syntaxError(code);
    const missing = mustDefine.filter((n) => !definesFunction(code, n));
    if (!err && missing.length === 0) return { code, model: r.model, cached: r.cached };
    lastProblem = err ? 'syntax error: ' + err : 'missing function(s): ' + missing.join(', ');
  }
  throw new LlmError('The model could not produce valid code for ' + tag + ' (' + lastProblem + ').');
}

/** Parse "int[] nums, List<List<Integer>> grid" into [{name,type}]. */
function parseJavaParams(params) {
  const out = [];
  let depth = 0;
  let cur = '';
  for (const ch of String(params || '')) {
    if (ch === '<') depth++;
    if (ch === '>') depth--;
    if (ch === ',' && depth === 0) { out.push(cur); cur = ''; } else cur += ch;
  }
  if (cur.trim()) out.push(cur);
  return out.map((p) => {
    const t = p.replace(/@\w+/g, '').replace(/\bfinal\b/g, '').trim();
    const m = /^(.*\S)\s+([A-Za-z_]\w*)$/.exec(t);
    return m ? { type: m[1].replace(/\s+/g, ''), name: m[2] } : { type: t, name: 'arg' + out.length };
  });
}

function uniqueIdents(names) {
  const seen = new Set();
  return names.map((n, i) => {
    let s = IDENT.test(n) && !['arguments', 'eval', 'solve', 'input'].includes(n) ? n : 'arg' + i;
    while (seen.has(s)) s += '_';
    seen.add(s);
    return s;
  });
}

/**
 * Merge the model's spec with facts read from the code. Facts from the code
 * (I/O mode, method name, parameter list) always win.
 */
function normalizeSpec(raw, facts) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const spec = {
    title: String(r.title || facts.title || 'Untitled problem').slice(0, 120),
    ioMode: facts.ioMode,
    functionName: null,
    params: [],
    returnType: '',
    inPlaceParam: null,
    inputFormat: String(r.inputFormat || ''),
    outputFormat: String(r.outputFormat || ''),
    constraints: Array.isArray(r.constraints) ? r.constraints.map(String).slice(0, 40) : [],
    samples: [],
    comparison: COMPARISONS.has(r.comparison) ? r.comparison : 'exact',
    caseInsensitive: r.caseInsensitive === true,
    multipleValidAnswers: r.multipleValidAnswers === true,
    timeLimitMs: Math.min(10000, Math.max(500, Number(r.timeLimitMs) || 2000)),
  };
  if (facts.ioMode === 'fn') {
    spec.functionName = facts.functionName;
    const llmParams = Array.isArray(r.params) ? r.params : [];
    let params;
    if (facts.javaParams) {
      params = facts.javaParams.map((p, i) => ({ name: p.name, type: p.type || (llmParams[i] && llmParams[i].type) || '' }));
      spec.returnType = facts.javaReturn || String(r.returnType || '');
    } else {
      const names = facts.jsParamNames && facts.jsParamNames.length ? facts.jsParamNames : llmParams.map((p) => p && p.name);
      params = names.map((n, i) => ({ name: n, type: String((llmParams[i] && llmParams[i].type) || '') }));
      spec.returnType = String(r.returnType || '');
    }
    const idents = uniqueIdents(params.map((p) => String(p.name || '')));
    spec.params = params.map((p, i) => ({ name: idents[i], type: String(p.type || '').replace(/\s+/g, '') }));
    if (/^void$/i.test(spec.returnType)) {
      const ip = Number.isInteger(r.inPlaceParam) ? r.inPlaceParam : 0;
      spec.inPlaceParam = ip >= 0 && ip < spec.params.length ? ip : 0;
    }
  }
  const samples = Array.isArray(r.samples) ? r.samples : [];
  for (const s of samples.slice(0, 10)) {
    if (!s || !('input' in s) || !('output' in s)) continue;
    if (spec.ioMode === 'stdin') {
      if (typeof s.input !== 'string') continue;
      spec.samples.push({ input: s.input.endsWith('\n') ? s.input : s.input + '\n', output: String(s.output) });
    } else {
      if (!Array.isArray(s.input) || (spec.params.length && s.input.length !== spec.params.length)) continue;
      spec.samples.push({ input: s.input, output: s.output });
    }
  }
  return spec;
}

async function makeSpec(llm, { problem, language, facts }) {
  const signature = facts.signature || '';
  const r = await llm.complete({ system: prompts.SYSTEM, prompt: prompts.specPrompt({ problem, language, ioMode: facts.ioMode, signature }), temperature: 0, tag: 'spec' });
  let raw;
  try {
    raw = extractJson(r.text);
  } catch (e) {
    const r2 = await llm.complete({ system: prompts.SYSTEM, prompt: prompts.specPrompt({ problem, language, ioMode: facts.ioMode, signature }) + '\n\nReturn strictly valid JSON only.', temperature: 0.2, tag: 'spec#retry' });
    raw = extractJson(r2.text);
  }
  return { spec: normalizeSpec(raw, facts), model: r.model };
}

function makeReference(llm, { problem, spec, variant }) {
  return genCode(llm, {
    prompt: prompts.referencePrompt({ problem, spec, variant }),
    temperature: variant === 'A' ? 0.1 : 0.7,
    tag: 'reference-' + variant,
    mustDefine: ['solve'],
  });
}

function fixReference(llm, { problem, spec, code, failures, variant, attempt }) {
  return genCode(llm, {
    prompt: prompts.fixReferencePrompt({ problem, spec, code, failures }),
    temperature: 0.3,
    tag: `reference-${variant}-fix${attempt}`,
    mustDefine: ['solve'],
  });
}

function makeGenerator(llm, { problem, spec, feedback }) {
  return genCode(llm, {
    prompt: prompts.generatorPrompt({ problem, spec }) + (feedback ? `\n\nYour previous generator had problems: ${feedback}. Fix them.` : ''),
    temperature: 0.4,
    tag: 'generator' + (feedback ? '#fix' : ''),
    mustDefine: ['generate', 'validate'],
  });
}

module.exports = { makeSpec, makeReference, fixReference, makeGenerator, normalizeSpec, parseJavaParams, syntaxError };
