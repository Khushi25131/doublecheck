# Code tour

A guided walk through the code, in the order a check happens. Read this before changing anything.

## 1. The request arrives — `src/app.js`

`POST /api/runs` validates the body, creates a run record, puts a job in a small queue (at most `MAX_CONCURRENT_RUNS` at a time) and returns the run id immediately. The browser then opens `GET /api/runs/:id/events`, a Server-Sent Events stream that receives every progress event (`stage`, `progress`, `done`). Built-in examples are recognised with `presetFor()`: if the problem and code are unchanged, the pre-generated references are used, so no API key is needed.

## 2. Reading the code — `src/pipeline/detect.js`

No GenAI here, on purpose: facts about the code must be exact.

- `stripComments()` blanks out comments and string contents while keeping offsets, so regexes do not match inside comments.
- `javaClasses()` tracks braces to know which class encloses `main()` or the method. That is how `Main` is found even when a nested `static class Pair` comes first.
- `prepareJava()` removes the `package` line and puts the common imports **on line 1**, so a stack-trace line number still matches the user's code.
- `jsInfo()` lists top-level functions and detects programs that read stdin.

## 3. GenAI steps — `src/pipeline/artifacts.js` and `src/llm/prompts.js`

- `makeSpec()` asks for a JSON description. `normalizeSpec()` then overrides the model with facts from the code (mode, method name, parameters) and drops malformed examples.
- `makeReference(variant)` writes reference A (brute force) or B (a different method). The prompt contains the statement and spec, **never the code under test**.
- `makeGenerator()` writes `edgeCases`, `generate(rng, size)`, `validate`, `maxCase`.
- `genCode()` extracts the code block, compiles it with `new vm.Script()` (compile only, nothing runs on the host) and retries if it is broken or missing a function.

The client (`src/llm/client.js`) speaks three wire formats and caches every reply on disk by a hash of the request. That cache is why a second identical run makes no API calls.

## 4. The sandbox — `src/sandbox/index.js` → `sandbox/run-job.js`

The engine never runs untrusted code itself. It writes a job folder (`job.json` + files) and calls `sandbox.run()`, which starts `node /opt/dc/run-job.js /job` inside a container with no network, a read-only file system, user `nobody` and resource limits (or as a local process when Docker is not available).

`run-job.js` executes the steps. Steps in the same `group` run in parallel. Step kinds:

| kind | what runs |
|---|---|
| `generate` | the generator, in `js-harness.js generate` |
| `validate` | the generator's `validate()` over given inputs |
| `js` | a JS function (reference or user code) over all tests, in `js-harness.js run` |
| `js-stdin` | a JS program that reads stdin, one process per test |
| `java` | `javac` once, then `JavaHarness` over all tests |

The **batch + resume** loop (`runBatched`) is the key idea: one process runs many tests and prints one JSON line per test. If it dies, the missing test is run alone to learn why, and the batch resumes from the next test.

## 5. Inside the harnesses

- `sandbox/js-harness.js`: each test gets a fresh `vm` context (no `require`, no `process`) and a time limit. `ListNode`/`TreeNode` arrays are converted to real nodes before the call and back to arrays after. The seeded RNG (`__makeRng`) gives the generator deterministic randomness.
- `sandbox/JavaHarness.java`: each test gets a fresh `URLClassLoader`, so static fields start clean. `System.in`/`System.out` are swapped per test. Arguments are converted from JSON using reflection on the method's generic parameter types (`int[][]`, `List<List<Integer>>`, `ListNode`...). A time-out prints `tle` and halts the JVM on purpose.

## 6. Deciding — `src/pipeline/engine.js`

- **verify** stage: each reference must reproduce the statement's examples, otherwise `fixReference()` rewrites it with the failing example as feedback and it is re-run.
- `judgeAll()`: for each test, a failure needs both references to agree with each other and disagree with the user's code (the statement's example counts as an agreeing vote). Disagreements between references are counted as inconclusive.
- `_shrink()`: generates simpler variants (`src/pipeline/shrink.js`), validates and re-judges them in one sandbox job per round, and keeps the smallest one that still fails.
- **speed**: the maximum-size input, run with 3× the time limit.
- `compare.js`: exact JSON parsing with BigInt so a Java `long` is never rounded; float tolerance; unordered comparison when the problem allows any order.

## 7. Explaining — `src/pipeline/explain.js`

`templateExplanation()` always works: it states the evidence and adds targeted hints (overflow when the answer exceeds the int range, "initialised to 0" when the code returns 0 for a negative answer, off-by-one, null pointer, index out of bounds, infinite loop on a tiny input), in English and Hindi. If GenAI is configured, `explain()` asks the model for a richer explanation grounded in the same evidence and falls back to the template on any error.

## 8. Tests — `test/`

| File | What it proves |
|---|---|
| `engine-genai.test.js` | the full GenAI path with a scripted fake model: a wrong reference is caught and rewritten, a broken reply is retried, the failing input shrinks to one element, the explanation comes from the model, a second run is served from the cache |
| `examples.test.js` | all 8 examples give the expected verdict and the expected smallest input |
| `sandbox.test.js` | secrets are not visible; in Docker the job folder is read-only, the user is `nobody` and the network is closed; infinite loops, memory bombs, deep recursion, `System.exit` and compile errors are contained |
| `api.test.js` | the HTTP API end to end, including SSE and the Markdown report |
| `compare`, `detect`, `shrink-judge`, `llm-client` | the building blocks |
