# DoubleCheck benchmark results

Generated 2026-12-22 by `npm run bench:report`. Method: [METHOD.md](../METHOD.md).

- Model under test (wrote the solutions): **openai / openai/gpt-oss-120b (reasoning effort low)**
- DoubleCheck GenAI (wrote references, generators): **gemini / gemini-3.5-flash-lite + qwen/qwen3.8-27b, gemini / gemini-3.5-flash-lite + gemini-3.5-flash**
- Problems: 3 (3 with a judge verdict). Judge said: 2 accepted, 1 not accepted (0 wrong answer / runtime error / compile error, 1 time or memory limit).

| Metric | Result | 95% CI |
|---|---|---|
| **Catch rate, all bugs** (flagged ÷ solutions the judge rejected) | **1 / 1 = 100.0%** | 21–100% |
| Catch rate, wrong answers + crashes | 0 / 0 = n/a |  |
| Catch rate, too slow (TLE/MLE) via speed check | 1 / 1 = 100.0% | 21–100% |
| **False alarms** (bug claimed on an accepted solution) | **0 / 2 = 0.0%** | 0–66% |
| Speed warnings on accepted solutions (not counted as bugs) | 0 | |
| Unsure (references disagreed, no verdict) | 0 | |
| Rejected solutions that pass every example in the statement | 1 — DoubleCheck caught 1 | |

Confidence intervals are Wilson score intervals. Every flagged solution below has a failing input you can run yourself.

## Per problem

| Problem | Judge | DoubleCheck | Smallest failing input | Expected | Got |
|---|---|---|---|---|---|
| [4149. Sum of Subarray Extremum Ratios II](https://leetcode.com/problems/sum-of-subarray-extremum-ratios-iii/) | AC | NO_BUG_FOUND |  |  |  |
| [4150. Count Good Arrays](https://leetcode.com/problems/count-good-arrays/) | AC | NO_BUG_FOUND |  |  |  |
| [4151. Sum of Subarray Extremum Ratios IV](https://leetcode.com/problems/sum-of-subarray-extremum-ratios-iv/) | TLE | NO_BUG_FOUND + speed:slow |  |  |  |
