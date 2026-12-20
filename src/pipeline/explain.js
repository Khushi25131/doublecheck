'use strict';
/**
 * Bilingual (English + Hindi) explanation of a failing test.
 * The LLM explanation is optional; a deterministic template, grounded only
 * in the evidence, is always available as a fallback.
 */
const { extractJson } = require('../llm/client');
const prompts = require('../llm/prompts');

const INT_MAX = 2147483647n;

function bigOf(s) {
  if (typeof s !== 'string') return null;
  const t = s.trim();
  return /^-?\d+$/.test(t) ? BigInt(t) : null;
}

function hints(f) {
  const out = [];
  const exp = bigOf(f.expected);
  const act = bigOf(f.actual);
  if (f.status === 'WA') {
    if (exp !== null && (exp > INT_MAX || exp < -INT_MAX - 1n)) {
      out.push({
        en: 'The correct answer does not fit in a 32-bit int (max 2,147,483,647). This looks like integer overflow: use long (Java) or BigInt (JS) for the result and intermediate values.',
        hi: 'सही answer 32-bit int की range (max 2,147,483,647) में fit नहीं होता। यह integer overflow लगता है: result और बीच की values के लिए long (Java) या BigInt (JS) इस्तेमाल करें।',
      });
    } else if (exp !== null && act === 0n && exp < 0n) {
      out.push({
        en: 'The code returns 0 while the correct answer is negative. A running best/max value is probably initialised to 0 instead of the first element or the smallest possible value.',
        hi: 'Code 0 लौटा रहा है जबकि सही answer negative है। शायद best/max वाला variable 0 से शुरू किया गया है, पहले element या सबसे छोटी value से नहीं।',
      });
    } else if (exp !== null && act !== null && (exp - act === 1n || act - exp === 1n)) {
      out.push({
        en: 'The answer is off by exactly one. Check loop bounds (< vs <=), the initial value, and whether the first or last element is included.',
        hi: 'Answer ठीक एक से ग़लत है। Loop की boundary (< या <=), शुरुआती value, और पहला/आख़िरी element शामिल हो रहा है या नहीं, यह जाँचें।',
      });
    }
  } else if (f.status === 'RE') {
    const e = f.error || '';
    if (/NullPointer|Cannot read (field|properties)|of null|of undefined/.test(e)) {
      out.push({ en: 'A null/undefined value was used. This often happens at the head or end of a list, or on an empty input.', hi: 'किसी null/undefined value का इस्तेमाल हुआ। ऐसा अक्सर list के head या end पर, या खाली input पर होता है।' });
    } else if (/IndexOutOfBounds|index|out of bounds/i.test(e)) {
      out.push({ en: 'An array or string index went outside its bounds. Check the first and last iterations of the loop.', hi: 'Array या string का index अपनी सीमा से बाहर चला गया। Loop की पहली और आख़िरी iteration जाँचें।' });
    } else if (/StackOverflow|call stack/i.test(e)) {
      out.push({ en: 'Recursion never reached its base case (or went too deep). Check the base case and that each call makes the problem smaller.', hi: 'Recursion अपने base case तक नहीं पहुँचा (या बहुत गहरा चला गया)। Base case जाँचें और देखें कि हर call problem को छोटा कर रही है।' });
    } else if (/ArithmeticException|by zero/i.test(e)) {
      out.push({ en: 'A division or modulo by zero happened on this input.', hi: 'इस input पर zero से division या modulo हो गया।' });
    }
  } else if (f.status === 'TLE') {
    out.push({
      en: 'The input is tiny, so this is almost certainly an infinite loop, not slowness. In binary search, check that lo/hi always move (e.g. lo = mid + 1, not lo = mid).',
      hi: 'Input बहुत छोटा है, इसलिए यह लगभग पक्का infinite loop है, धीमापन नहीं। Binary search में जाँचें कि lo/hi हर बार आगे बढ़ें (जैसे lo = mid + 1, न कि lo = mid)।',
    });
  }
  return out;
}

function templateExplanation(f) {
  const h = hints(f);
  let en, hi;
  if (f.status === 'WA') {
    en = {
      summary: `Wrong answer: your code returns ${short(f.actual)}, but the correct answer is ${short(f.expected)}.`,
      why: `Two reference solutions, written independently of your code, both return ${short(f.expected)} for this input, and your code returns ${short(f.actual)}. ${f.failsSample ? 'This input is one of the examples in the problem statement itself. ' : ''}${h.map((x) => x.en).join(' ')}`.trim(),
      fix: h.length ? 'Fix the issue above and re-run DoubleCheck to confirm.' : 'Trace your code by hand on this small input; it is the smallest one DoubleCheck found that breaks it.',
    };
    hi = {
      summary: `ग़लत answer: आपका code ${short(f.actual)} देता है, लेकिन सही answer ${short(f.expected)} है।`,
      why: `दो reference solutions, जो आपके code से अलग, स्वतंत्र रूप से लिखे गए हैं, दोनों इस input पर ${short(f.expected)} देते हैं, और आपका code ${short(f.actual)} देता है। ${f.failsSample ? 'यह input ख़ुद problem statement का example है। ' : ''}${h.map((x) => x.hi).join(' ')}`.trim(),
      fix: h.length ? 'ऊपर बताई ग़लती ठीक करें और DoubleCheck फिर से चलाएँ।' : 'इस छोटे input पर अपना code हाथ से trace करें; यह सबसे छोटा input है जिस पर code fail होता है।',
    };
  } else if (f.status === 'RE') {
    en = {
      summary: `Runtime error: ${f.error || 'the program crashed'}${f.line ? ` (line ${f.line})` : ''}.`,
      why: `On this valid input your code crashes, while both reference solutions return ${short(f.expected)}. ${h.map((x) => x.en).join(' ')}`.trim(),
      fix: 'Handle this input explicitly or fix the access that fails.',
    };
    hi = {
      summary: `Runtime error: ${f.error || 'program crash हो गया'}${f.line ? ` (line ${f.line})` : ''}।`,
      why: `इस valid input पर आपका code crash हो जाता है, जबकि दोनों reference solutions ${short(f.expected)} देते हैं। ${h.map((x) => x.hi).join(' ')}`.trim(),
      fix: 'इस input को अलग से संभालें या जो access fail हो रहा है उसे ठीक करें।',
    };
  } else {
    en = {
      summary: 'Time limit exceeded on a tiny input.',
      why: `Your code did not finish on this small input, while both references answer ${short(f.expected)} instantly. ${h.map((x) => x.en).join(' ')}`.trim(),
      fix: 'Find the loop whose variables stop changing for this input.',
    };
    hi = {
      summary: 'छोटे input पर भी time limit पार हो गई।',
      why: `आपका code इस छोटे input पर ख़त्म नहीं हुआ, जबकि दोनों references तुरंत ${short(f.expected)} दे देते हैं। ${h.map((x) => x.hi).join(' ')}`.trim(),
      fix: 'वह loop ढूँढें जिसके variables इस input पर बदलना बंद कर देते हैं।',
    };
  }
  return { en, hi, suspectLine: f.line || null, source: 'template' };
}

function short(s, max = 120) {
  if (s === undefined || s === null) return '(nothing)';
  const t = String(s).replace(/\s+$/, '');
  if (t === '') return '(empty output)';
  return t.length > max ? t.slice(0, max) + '…' : t;
}

async function explain({ llm, problem, code, language, failure, spec, useLlm }) {
  const base = templateExplanation(failure);
  if (!useLlm || !llm || !llm.configured) return base;
  try {
    const r = await llm.complete({ system: prompts.SYSTEM, prompt: prompts.explainPrompt({ problem, code, language, failure, spec }), temperature: 0.2, tag: 'explain' });
    const j = extractJson(r.text);
    const ok = (o) => o && typeof o.summary === 'string' && typeof o.why === 'string';
    if (!ok(j.en) || !ok(j.hi)) return base;
    const line = Number.isInteger(j.suspectLine) ? j.suspectLine : base.suspectLine;
    return { en: pick(j.en), hi: pick(j.hi), suspectLine: line, source: 'llm', model: r.model, hints: base };
  } catch (e) {
    return Object.assign(base, { llmError: String(e.message).slice(0, 200) });
  }
}

function pick(o) {
  return { summary: String(o.summary).slice(0, 400), why: String(o.why).slice(0, 1500), fix: String(o.fix || '').slice(0, 600) };
}

module.exports = { explain, templateExplanation };
