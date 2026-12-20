'use strict';
/**
 * All prompts in one place, so reviewers can see exactly what the models
 * are asked to do. The reference and generator prompts never include the
 * code under test: the references must be independent of it.
 */

const SYSTEM = `You are the test engineer inside DoubleCheck, a tool that checks AI-written solutions to programming problems by running them.
You write small, plain, obviously-correct JavaScript (ES2020) and precise JSON. You never guess silently: if the statement is ambiguous, pick the most standard reading and say so in a comment.`;

const TYPES_NOTE = `Types use Java/LeetCode notation: int, long, double, boolean, char, String, int[], long[], char[], String[], int[][], char[][], List<Integer>, List<String>, List<List<Integer>>, ListNode, TreeNode.`;

const ENCODING_FN = `Input encoding (function mode): an input is a JSON array with one value per parameter, in parameter order.
- ListNode parameters are plain arrays of values, e.g. [1,2,3]; an empty list is [].
- TreeNode parameters are LeetCode level-order arrays with null for missing children, e.g. [3,9,20,null,null,15,7]; an empty tree is [].
- char values are one-character strings.
Output encoding: the JSON return value. ListNode/TreeNode results use the same array encodings. If the method returns void and modifies a parameter in place, the output is the final state of that parameter.`;

const ENCODING_STDIN = `Input encoding (stdin mode): an input is the exact text given on standard input (a string, newline separated, ending with a newline).
Output encoding: the exact text the program prints.`;

function specPrompt({ problem, language, ioMode, signature }) {
  return `Read the programming problem below and describe it as JSON for an automated tester.

The solution under test is written in ${language} and uses ${ioMode === 'stdin' ? 'standard input/output (a full program)' : 'a function/method that we call directly'}.
${ioMode === 'fn' ? `Its signature (taken from the code, use it for functionName and the parameter order): ${signature}` : ''}

${ioMode === 'stdin' ? ENCODING_STDIN : ENCODING_FN}
${TYPES_NOTE}

Return ONLY one JSON object with these keys:
{
  "title": "short problem title",
  "functionName": "${ioMode === 'fn' ? 'method name from the signature' : ''}",
  "params": [{"name": "nums", "type": "int[]"}],
  "returnType": "int",
  "inPlaceParam": null,
  "inputFormat": "one or two sentences",
  "outputFormat": "one or two sentences",
  "constraints": ["1 <= n <= 10^5", "-10^9 <= a[i] <= 10^9"],
  "samples": [{"input": <encoded input>, "output": <encoded output>}],
  "comparison": "exact | unordered | unordered_deep",
  "caseInsensitive": false,
  "multipleValidAnswers": false,
  "timeLimitMs": 2000
}
Rules:
- "params", "returnType" and "inPlaceParam" are only for function mode; use [] / "" / null in stdin mode. inPlaceParam is the 0-based index of the parameter that is modified in place when the return type is void.
- Copy every example from the statement into "samples", encoded exactly as described. Do not invent examples.
- "comparison": "unordered" if the answer is a list that may be returned in any order; "unordered_deep" if the order inside nested lists also does not matter (e.g. groups or triplets in any order); otherwise "exact".
- "multipleValidAnswers": true only if the statement accepts several different answers that are not just re-orderings.
- "caseInsensitive": true only if the statement says the case of words like YES/NO does not matter.

PROBLEM:
"""
${problem}
"""`;
}

function contractBlock(spec) {
  if (spec.ioMode === 'stdin') {
    return `Write exactly this function:

function solve(input) {
  // input: the full stdin text as one string
  // return: the exact text to print, as a string
}`;
  }
  const params = (spec.params || []).map((p) => p.name).join(', ');
  return `Write exactly this function (parameter order matters):

function solve(${params}) {
  // parameters: ${(spec.params || []).map((p) => `${p.name}: ${p.type}`).join(', ') || 'see problem'}
  // return: the answer (${spec.returnType || 'see problem'})${spec.inPlaceParam !== null && spec.inPlaceParam !== undefined ? `\n  // the original method modifies parameter #${spec.inPlaceParam} in place: return its final state instead` : ''}
}`;
}

function specSummary(spec) {
  return `Input: ${spec.inputFormat || '-'}
Output: ${spec.outputFormat || '-'}
Constraints:
${(spec.constraints || []).map((c) => '- ' + c).join('\n') || '- (none given)'}
Examples (encoded):
${(spec.samples || []).map((s) => '- input ' + JSON.stringify(s.input) + ' -> output ' + JSON.stringify(s.output)).join('\n') || '- (none)'}`;
}

const REF_STYLE = {
  A: `Use the most direct brute force: enumerate every possibility, or simulate the statement literally. Clarity over speed.`,
  B: `Use a DIFFERENT method from the most obvious brute force (for example: recursion over choices instead of loops, a different enumeration order, or computing the definition from the other side). It must still be simple and obviously correct; do not optimise.`,
};

function referencePrompt({ problem, spec, variant }) {
  return `Write a slow but obviously-correct REFERENCE solution in JavaScript for the problem below.
It will be compared against an optimised solution on thousands of tiny random inputs, so correctness is everything and speed does not matter.

${REF_STYLE[variant] || REF_STYLE.A}

${contractBlock(spec)}

${spec.ioMode === 'stdin' ? ENCODING_STDIN : ENCODING_FN}

Rules:
- Pure JavaScript, no require/import, no console output, no global state that survives between calls, deterministic.
- Inputs will be tiny (about 10 elements or fewer), but numeric VALUES can be as large as the constraints allow: use BigInt for any sum/product that could exceed 2^53, and return a BigInt (or a digit string in stdin mode) in that case.
- Follow the statement exactly, including tie-breaking rules and output formatting.${spec.ioMode === 'stdin' ? '\n- Parse the input by splitting on whitespace unless lines matter; tolerate trailing spaces/newlines.' : ''}
- Reply with one \`\`\`javascript code block and nothing else.

Problem summary:
${specSummary(spec)}

FULL PROBLEM STATEMENT:
"""
${problem}
"""`;
}

function generatorPrompt({ problem, spec }) {
  return `Write a TEST GENERATOR in JavaScript for the problem below. It must produce inputs that are valid under ALL constraints and good at exposing bugs in optimised solutions.

Write exactly these four functions:

function edgeCases() {
  // return an array of 10-30 hand-picked tricky inputs
}
function generate(rng, size) {
  // return ONE random input; size is a small scale hint from 1 to 10
}
function validate(input) {
  // return true only if the input satisfies EVERY constraint and format rule
}
function maxCase(rng) {
  // return ONE input at the maximum sizes allowed by the constraints (used only to check speed)
}

${spec.ioMode === 'stdin' ? ENCODING_STDIN : ENCODING_FN}

The rng object (seeded, deterministic) provides:
rng.int(lo, hi) inclusive; rng.intEdge(lo, hi) like int but often returns lo, hi, lo+1, hi-1, 0, 1, -1 when in range;
rng.float(lo, hi); rng.bool(p); rng.pick(array); rng.shuffle(array); rng.array(n, i => value);
rng.string(n, alphabet); rng.permutation(n) (1..n shuffled); rng.distinctInts(n, lo, hi).

SIZE RULE (most important): generate() is called about 300 times with size = 1..10, and every input it returns is fed to a slow brute-force solution. Every array, string, list, tree and number-of-items in an input from generate() or edgeCases() MUST have length at most size (and never more than 12). Never multiply size (no size * 1000) and never use the maximum constraint length there. Only maxCase() builds large inputs.

How to find bugs:
- generate(): keep collection lengths / string lengths / node counts between 1 (or the minimum allowed) and size. Mix small value ranges (to force duplicates, ties and collisions) with extreme values from the constraints (to expose integer overflow), e.g. choose the value range at random per test.
- edgeCases(): minimum sizes, single element, all equal, all negative, zeros, sorted / reverse sorted, extreme values (max and min allowed), off-by-one boundaries, and anything the statement hints at. Keep them small (at most 12 elements) except when testing extreme VALUES.
- validate(): check types, lengths, value ranges, uniqueness/sortedness guarantees, and consistency (e.g. a stated n equals the array length). It is used to reject invalid inputs, so be strict but correct.
- maxCase(): build it efficiently in O(n) time.
- Pure JavaScript, no require/import, no console output.
- Reply with one \`\`\`javascript code block and nothing else.

Problem summary:
${specSummary(spec)}

FULL PROBLEM STATEMENT:
"""
${problem}
"""`;
}

function fixReferencePrompt({ problem, spec, code, failures }) {
  return `Your reference solution below gives wrong answers on the official examples of the problem.

${failures.map((f) => `Example input: ${JSON.stringify(f.input)}\nExpected: ${JSON.stringify(f.expected)}\nYour output: ${f.got === undefined ? '(' + f.status + (f.err ? ': ' + f.err : '') + ')' : JSON.stringify(f.got)}`).join('\n\n')}

Re-read the statement carefully (especially indexing, tie-breaking and output format) and write a corrected reference. Same contract and rules as before:

${contractBlock(spec)}

${spec.ioMode === 'stdin' ? ENCODING_STDIN : ENCODING_FN}

Reply with one \`\`\`javascript code block and nothing else.

Your previous code:
\`\`\`javascript
${code}
\`\`\`

PROBLEM STATEMENT:
"""
${problem}
"""`;
}

function explainPrompt({ problem, code, language, failure, spec }) {
  const numbered = code.split('\n').map((l, i) => String(i + 1).padStart(3) + ' | ' + l).join('\n');
  return `A ${language} solution failed an automated test. Explain the bug to a student.

Evidence (this is certain, it was produced by running the code):
- Input: ${failure.inputText}
- Correct output (two independent reference solutions agree): ${failure.expected === undefined ? '(not applicable)' : failure.expected}
- The solution's result: ${failure.status === 'WA' ? failure.actual : failure.status === 'RE' ? 'runtime error: ' + failure.error : 'did not finish within the time limit'}${failure.line ? `\n- The error was raised at line ${failure.line}` : ''}

Write the explanation in English and in simple Hindi (Devanagari script, friendly tone, keep technical words like array, index, loop, overflow in English).
Base every claim on the evidence and the code. If you are not sure which line is wrong, say what the evidence shows instead of guessing.

Return ONLY JSON:
{
  "en": {"summary": "one sentence", "why": "2-4 sentences: what the code does on this input and why that is wrong", "fix": "one or two sentences on how to fix it"},
  "hi": {"summary": "...", "why": "...", "fix": "..."},
  "suspectLine": <line number in the code or null>
}

PROBLEM (for context):
"""
${problem.slice(0, 6000)}
"""

CODE (with line numbers):
${numbered.slice(0, 12000)}`;
}

function solvePrompt({ problem, language, ioMode, starterCode }) {
  const lang = language === 'java' ? 'Java' : 'JavaScript';
  const fence = language === 'java' ? 'java' : 'javascript';
  let format;
  if (ioMode === 'stdin') {
    format = language === 'java'
      ? 'Write a complete program with `public class Main` that reads standard input and writes standard output.'
      : 'Write a complete Node.js program that reads all of standard input (require("fs").readFileSync(0, "utf8")) and prints the answer.';
  } else {
    format = starterCode ? `Complete this starter code:\n\`\`\`${fence}\n${starterCode}\n\`\`\`` : `Use the LeetCode ${lang} format (${language === 'java' ? 'class Solution with the method' : 'a function'}).`;
  }
  return `Solve the following programming problem in ${lang}. Aim for a solution that passes all hidden tests within typical time limits.
${format}
Reply with the final code in a single \`\`\`${fence} block.

PROBLEM:
"""
${problem}
"""`;
}

module.exports = { SYSTEM, specPrompt, referencePrompt, generatorPrompt, fixReferencePrompt, explainPrompt, solvePrompt };
