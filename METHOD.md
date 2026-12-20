# Benchmark method

This file fixes how the DoubleCheck benchmark is run and scored. It is committed **before** the benchmark is run, so the numbers in [bench/RESULTS.md](bench/RESULTS.md) cannot be tuned after the fact. Any later change to this method is visible in the git history.

## Question

When a current GenAI model writes a solution to a medium or hard algorithmic problem, and the online judge rejects that solution, how often does DoubleCheck find a concrete input that proves the solution wrong? And how often does it wrongly accuse a solution that the judge accepts?

## Problems

- **100 problems**, difficulty medium or hard.
- Prefer problems published **after the training cut-off of the model under test** (recent LeetCode weekly/biweekly contests, questions 2–4; Codeforces Div. 2 B–D), so the model cannot have memorised them.
- Exclude interactive problems, problems with a special judge, and problems that accept several different answers that are not just re-orderings. Order-insensitive outputs are allowed (DoubleCheck compares them as unordered).
- Language of the solution: Java (LeetCode-style `class Solution` or a full program). A smaller share may be JavaScript.
- Each problem is a folder in `bench/problems/<slug>/` with `meta.json` (title, link, difficulty, date). Statements stay local (`statement.md` is git-ignored for copyright); the link identifies the problem.

## Solutions under test

- One model, named with its exact model id in `solution.meta.json` and in the results.
- Prompt: `solvePrompt` in [src/llm/prompts.js](src/llm/prompts.js), temperature 0, **one attempt per problem**, no feedback, no retries, no manual edits.
- Collected with `npm run bench:collect`. The raw reply is cached in `.cache/llm/`.

## Ground truth

- The exact solution file is submitted to the problem's official judge.
- The judge's verdict (AC, WA, TLE, RE, MLE, CE) and the submission link go into `bench/ground_truth.csv`.
- "Buggy" means the judge did not accept the solution. "Correct" means AC.

## DoubleCheck settings

- Seed 2027; 300 random tests per problem, plus the generator's edge cases, the statement's examples and one maximum-size input for the speed check.
- The GenAI model(s) that wrote the references and generator are recorded in `artifacts/provenance.json`.
- Artifacts (spec, reference A, reference B, generator) are saved on the first run and reused afterwards, so every later run is deterministic.
- Command: `npm run bench:run`.

## Metrics

Computed by [scripts/report.js](scripts/report.js):

| Metric | Definition |
|---|---|
| Catch rate, all bugs | buggy solutions with verdict `BUG_FOUND` / `COMPILE_ERROR`, **or** a speed finding (slow / time-out), ÷ all buggy solutions |
| Catch rate, wrong answers + crashes | among judge WA/RE/CE: verdict `BUG_FOUND` or `COMPILE_ERROR` |
| Catch rate, too slow | among judge TLE/MLE: any flag, including the speed check |
| False alarms | among judge AC: verdict `BUG_FOUND` ÷ all accepted solutions |
| Speed warnings on accepted solutions | reported separately, never counted as bugs |
| Unsure | references disagreed too often; counted as not caught and not a false alarm |

All rates come with 95% Wilson confidence intervals. Every flagged accepted solution is listed with its failing input, because it is either a false alarm or a real bug that the judge's tests missed. Anyone can check it by hand.

## Reproduce

```bash
npm install
npm run sandbox:build                  # optional, for the isolated sandbox
node scripts/run-bench.js --replay     # no API key needed: uses saved artifacts
npm run bench:report
```

## Threats to validity

- **Weak judge tests.** An accepted solution can still be wrong. Such cases are listed rather than silently counted.
- **Shared misconceptions.** The references are written by GenAI and could repeat the same misunderstanding as the model under test. Mitigations: references never see the solution; two references written with different prompts (optionally different models); a bug needs both to agree; the statement's own examples act as a third vote and a reference that fails them is rewritten.
- **Speed is machine-dependent.** The speed check uses 3× the stated limit and is reported separately from correctness.
- **Sample size.** 100 problems give wide intervals for small sub-groups; the intervals are reported for that reason.
