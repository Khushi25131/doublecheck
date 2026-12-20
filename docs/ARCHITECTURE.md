# Architecture

![Architecture](images/architecture.png)

## Components

| Component | Runs where | Responsibility |
|---|---|---|
| Web UI (`public/`) | browser | paste problem + code, live progress over Server-Sent Events, result sheet, EN/HI |
| API (`src/app.js`) | host | REST endpoints, run queue (max concurrent runs), rate limiting, CSP headers, SSE |
| Engine (`src/pipeline/engine.js`) | host | orchestrates one check; never executes untrusted code itself |
| GenAI client (`src/llm/client.js`) | host | OpenAI-compatible, Anthropic and Gemini wire formats; retries; on-disk cache |
| Sandbox host (`src/sandbox/index.js`) | host | writes a job folder, starts `run-job.js` in Docker (or locally), streams progress |
| Supervisor (`sandbox/run-job.js`) | sandbox | runs steps in groups, batch + resume protocol, time-out caps, compiles Java |
| JS harness (`sandbox/js-harness.js`) | sandbox | generates/validates tests, runs functions in fresh `vm` contexts with time limits |
| Java harness (`sandbox/JavaHarness.java`) | sandbox | runs many tests in one JVM, a fresh class loader per test, JSON ↔ Java conversion |
| Store (`src/store`) | host | MongoDB if configured, otherwise memory |

## One check, step by step

1. **Read** (`detect.js`): language, I/O mode (`main()` / reads stdin → full program; otherwise function), Java class layout with brace tracking, method signature, whether `ListNode`/`TreeNode` support classes are needed. Java source gets common imports added on line 1 so line numbers do not move.
2. **Spec** (GenAI): title, constraints, examples encoded as test inputs, comparison mode. Facts read from the code (mode, method name, parameter list) always override the model.
3. **References + generator** (GenAI, in parallel): reference A (brute force), reference B (a different method, optional different model), generator (`edgeCases`, `generate(rng, size)`, `validate`, `maxCase`). Every program is syntax-checked on the host and retried if broken.
4. **Tests** (sandbox): examples + edge cases + ~300 random inputs (sizes 1–10) + 1 maximum-size input. Invalid inputs are dropped. If too few survive, the generator is rewritten once with the errors as feedback.
5. **Run** (sandbox): the code under test and both references run on all tests in parallel; the code also runs once on the maximum-size input with 3× the time limit.
6. **Verify references**: each reference must reproduce the statement's examples; otherwise it is rewritten (max 2 times) and re-run.
7. **Judge**: per test, a failure needs A = B ≠ code (or the statement's example as the agreeing vote). Wrong answers, runtime errors and time-outs on tiny inputs all count.
8. **Shrink** (function mode): delta-debugging style candidates (remove halves/elements, shorten strings, move integers toward 0), validated and re-judged in the sandbox, up to 15 rounds.
9. **Speed**: time-outs or slow runs on the maximum-size input are reported separately; a crash on it counts as a bug.
10. **Explain**: GenAI explanation in English and Hindi from the evidence, with a deterministic template as fallback.

## Batch + resume protocol

Starting a JVM for each of 300 tests would take minutes. The Java harness runs all tests in one JVM and prints one JSON line per test. If a test times out, the harness prints `tle` and halts; the supervisor restarts it from the next test. If the process dies without a line (for example `System.exit` or out of memory), the supervisor runs that single test alone in a fresh process to learn exactly what happened, then resumes. After 3 time-outs the remaining tests are skipped (the evidence is already conclusive). The JS harness uses the same protocol.

## Data shapes

- Function-mode input: JSON array of arguments, e.g. `[[1,2,3], 2]`; `ListNode` = array, `TreeNode` = LeetCode level-order array.
- Outputs are JSON text and are compared with an exact parser (integers as BigInt), float tolerance 1e-6, optional unordered / unordered-deep comparison. Stdin outputs are compared token by token.

## Reproducibility

- Seeded RNG (`seed`, default 2027).
- Every model reply is cached under `.cache/llm/` keyed by a hash of the full request.
- The benchmark saves the final artifacts per problem and can replay without any API calls.
