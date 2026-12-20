# Running the benchmark

The method is fixed in [METHOD.md](../METHOD.md). This page is the step-by-step recipe.

## 1. Pick problems and create folders

For each problem:

```bash
npm run bench:new -- lc-weekly-480-q3 --title "Problem title" --url https://leetcode.com/problems/<slug>/ --difficulty hard --language java --mode fn --date 2026-12-14
```

Then paste the statement into `bench/problems/<slug>/statement.md`. For LeetCode-style problems, paste the Java starter code (the empty `class Solution { ... }`) into `starter.txt`, so the model uses the judge's exact method signature. Use `--mode stdin` for problems that read standard input (Codeforces, AtCoder).

## 2. Collect the model's solutions

Set the model under test in `.env` (`TARGET_PROVIDER`, `TARGET_MODEL`, `TARGET_API_KEY`), then:

```bash
npm run bench:collect
```

This writes `solution.java` and `solution.meta.json` in every folder. Do not edit the solutions.

## 3. Get the ground truth from the judge

Submit each `solution.java` exactly as it is to the problem's judge. Add one row per problem to `bench/ground_truth.csv`:

```
slug,judge_verdict,submission_url,notes
lc-weekly-480-q3,WA,https://leetcode.com/submissions/detail/123/,
```

## 4. Run DoubleCheck

```bash
npm run bench:run            # first run calls GenAI and saves artifacts/
npm run bench:run -- --only lc-weekly-480-q3   # one problem
```

## 5. Write the report

```bash
npm run bench:report
```

This creates `bench/RESULTS.md` (tables) and `bench/results.json` (raw numbers). Commit the `bench/` folder (statements are git-ignored automatically).

## Reproducing someone else's results

```bash
node scripts/run-bench.js --replay && npm run bench:report
```

`--replay` uses only the saved artifacts and never calls an API.
