# DoubleCheck

**A second-opinion verifier that proves AI-written code wrong by running it.**

Paste a programming problem and the code an AI wrote for it (Java or JavaScript). DoubleCheck asks a GenAI model to write two independent, slow-but-obviously-correct reference solutions and an adversarial test generator, runs everything in a locked-down sandbox, and reports every disagreement as a **minimal failing input** with the expected output, the actual output and an explanation in **English and Hindi**.

Built for the **GHCI 27 Hackathon**, Problem Statement 3, *Break the Machine: Stress-Testing GenAI*.

![A DoubleCheck result: the smallest input that breaks the code, the correct output agreed by two references, the wrong output, and the line that crashed](docs/images/result-runtime-error.png)

## Why

Students and junior developers now paste AI-generated code into assignments, interview preparation and production. The code compiles, looks confident and passes the two examples in the question. The people least able to spot a subtle bug are the ones who trust it most.

Asking a second chatbot "is this correct?" only produces another unverified opinion. DoubleCheck gives **evidence**: it reports a bug only when it has an input that reproduces it, and anyone can re-run that input.

## What it does

- **Reads the problem** with GenAI: input format, constraints, the official examples.
- **Writes two independent references.** Two brute-force solutions, written with different prompts (optionally by different models). They **never see the code under test**, so they cannot copy its mistake.
- **Writes an adversarial test generator.** Edge cases, random small inputs that mix tiny value ranges (duplicates, ties) with extreme values (overflow), a maximum-size input for a speed check, and a `validate()` function that rejects any input that breaks the constraints.
- **Runs everything in a sandbox.** Docker container with no network, a read-only file system, a non-root user and CPU, memory and process limits.
- **Checks itself.** A bug is reported only when **both references agree with each other and disagree with the code**. The statement's own examples act as a third vote, and a reference that fails them is rewritten automatically.
- **Shrinks the failing input** to the smallest version that still fails (for example `nums = [-1]` instead of a 9-element array).
- **Explains** what went wrong, in English and in Hindi, with the line that crashed highlighted.
- Also: LeetCode-style methods and full stdin programs, `ListNode` / `TreeNode` support, a time-limit check on maximum-size inputs, a Markdown/JSON report, a CLI, MongoDB history and a reproducible benchmark.

## Quick start

Requirements: **Node.js 20+**, **Java 17+ (JDK)**, and **Docker** (recommended, for the isolated sandbox).

```bash
git clone https://github.com/Khushi25131/doublecheck.git
cd doublecheck
npm install
npm run sandbox:build        # builds the isolated sandbox image (one time)
npm start                    # open http://127.0.0.1:3000
```

The 8 built-in examples run **offline without an API key**. To check your own code, copy `.env.example` to `.env` and set a GenAI provider:

```ini
LLM_PROVIDER=gemini          # or anthropic, or openai (any OpenAI-compatible API: Groq, OpenRouter, Ollama, ...)
LLM_MODEL=<model id from your provider>
LLM_API_KEY=<your key>
```

Without Docker, DoubleCheck still works using local processes (same time and memory limits, but no isolation). The interface shows which sandbox is active.

### Command line

```bash
node bin/doublecheck.js examples                                   # run the built-in examples
node bin/doublecheck.js check -p problem.md -c Solution.java --md report.md
```

## How it works

```mermaid
flowchart LR
  U["Problem + AI-written code"] --> R["Read code<br/>language, I/O mode, signature"]
  R --> S["GenAI: spec<br/>constraints + examples"]
  S --> A["GenAI: reference A<br/>brute force"]
  S --> B["GenAI: reference B<br/>different method"]
  S --> G["GenAI: test generator<br/>edge + random + max + validate()"]
  subgraph SB["Docker sandbox (no network, read-only, non-root, limits)"]
    T["Generate + validate tests"] --> X["Run code, reference A, reference B"]
  end
  G --> T
  A --> X
  B --> X
  X --> V{"Vote per test:<br/>A = B ≠ code?"}
  V -->|"a reference fails<br/>the statement's examples"| A
  V -->|bug| M["Shrink to the smallest<br/>failing input"]
  M --> E["Explain in English + Hindi"]
  V -->|no bug| N["No counterexample in N tests"]
```

| Step | Where |
|---|---|
| Code inspection (deterministic, no GenAI) | [src/pipeline/detect.js](src/pipeline/detect.js) |
| Prompts (spec, references, generator, fixes, explanation) | [src/llm/prompts.js](src/llm/prompts.js) |
| GenAI client (OpenAI-compatible, Anthropic, Gemini) with on-disk cache | [src/llm/client.js](src/llm/client.js) |
| Orchestration, voting, shrinking, speed check | [src/pipeline/engine.js](src/pipeline/engine.js) |
| Sandbox supervisor, JS and Java harnesses | [sandbox/](sandbox/) |
| Output comparison (exact big integers, float tolerance, unordered) | [src/pipeline/compare.js](src/pipeline/compare.js) |

More detail: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and [docs/CODE_TOUR.md](docs/CODE_TOUR.md).

### Rules that keep the verdicts honest

1. **References never see the code under test.** They get only the statement and the extracted spec.
2. **Two references must agree.** If they disagree on an input, that input is marked inconclusive, never a bug.
3. **Inputs must pass the generator's `validate()`.** An input that breaks the constraints is thrown away, so the code is never blamed for an impossible input.
4. **References must pass the statement's examples.** If one fails, it is rewritten with the failing example as feedback (up to two times); if it still fails, it is not used.
5. **Shrinking re-checks everything.** A smaller input is kept only if it is valid and both references still agree that the code is wrong on it.
6. **"No bug found" is worded as evidence, not proof:** "no counterexample in N tests where both references agreed".

## Built-in examples

Realistic AI-style solutions with the bugs AI code typically has. All of them pass the examples in their own problem statement.

| Example | Language | Bug | DoubleCheck finds |
|---|---|---|---|
| Maximum Subarray Sum | Java | `best` starts at 0 | `nums = [-1]` → expected `-1`, got `0` |
| Maximum Pair Product | Java (stdin) | `int * int` overflows before widening | `70000 70000` → expected `4900000000`, got `605032704` |
| Longest Substring Without Repeating | JavaScript | window start moves backwards | `"abba"` → expected `2`, got `3` |
| Merge Intervals | JavaScript | `<` instead of `<=` for touching intervals | `[[1,4],[4,5]]` → expected `[[1,5]]` |
| Remove N-th Node From End | Java (`ListNode`) | crashes when removing the head | `head = [1], n = 1` → NullPointerException, line 19 |
| Search Insert Position | JavaScript (stdin) | binary search `hi = n - 1` | target larger than all elements |
| Integer Square Root | JavaScript | `lo = mid` infinite loop | `x = 1` → does not finish |
| Subarray Sum Equals K | Java | none (correct) | no counterexample in 268 tests: **no false alarm** |

<p>
  <img src="docs/images/result-overflow.png" width="49%" alt="Integer overflow caught: expected 4900000000, got 605032704">
  <img src="docs/images/result-hindi.png" width="49%" alt="The same kind of result explained in Hindi">
</p>

## Benchmark: catch rate against a real, current model

DoubleCheck is measured on **100 medium and hard problems** solved by a current GenAI model, with the online judge's verdict as ground truth. The method is fixed in [METHOD.md](METHOD.md) (committed before running), and the results, including every failing input and every false alarm, are in **[bench/RESULTS.md](bench/RESULTS.md)**.

Anyone can reproduce the numbers without an API key, because all GenAI artifacts are saved:

```bash
node scripts/run-bench.js --replay && npm run bench:report
```

How to run the benchmark yourself: [bench/README.md](bench/README.md).

## Security, privacy and responsible AI

- **Sandbox:** `--network none`, `--read-only`, `--user nobody`, `--cap-drop ALL`, `no-new-privileges`, memory, CPU and process limits, per-test timeouts. Server secrets are never visible to the code under test. See [SECURITY.md](SECURITY.md).
- **GenAI output is never trusted:** it is syntax-checked on the host (compiled, not run) and executed only in the sandbox; references must pass the statement's examples.
- **Privacy:** the code under test is not sent to the models that write the references. `STORE_CODE=false` keeps submitted code out of the database. The server listens on localhost by default.
- **Honest output:** every bug comes with a reproducible input; disagreement between references is reported as "unsure" instead of a guess; false alarms are measured and published.
- **Accessible and bilingual:** English and Hindi interface and explanations, Atkinson Hyperlegible font, keyboard-friendly, visible focus, screen-reader live updates, reduced-motion support, works on mobile.

## Limitations

- Languages: Java and JavaScript (the method extends to any language; references and generators are always JavaScript).
- Problems with many valid answers that are not just re-orderings need a custom checker (on the roadmap). Order-insensitive outputs are supported.
- In function mode, JavaScript references cannot receive integers above 2^53 as input; outputs from Java are compared exactly.
- "No counterexample found" is strong evidence, not a proof of correctness.
- The speed check depends on the machine and is reported separately from correctness.

## Roadmap

- Custom checkers for "print any valid answer" problems.
- More languages (Python, C++) and SQL queries.
- Classroom mode: check a whole batch of AI-assisted submissions at once.
- A public "hard set" built from the failing cases, showing where models stumble.

## Project layout

```
bin/doublecheck.js        CLI
src/app.js, server.js     Express API + Server-Sent Events progress
src/pipeline/             detect, engine (vote, shrink, speed), compare, explain, artifacts
src/llm/                  GenAI client + all prompts
src/sandbox/              host side: Docker or local runner
sandbox/                  runs inside the sandbox: run-job.js, js-harness.js, JavaHarness.java, Dockerfile
src/store/                MongoDB or in-memory storage
public/                   web interface (no build step), English + Hindi
examples/                 8 built-in examples with pre-generated references
bench/, scripts/          reproducible benchmark
test/                     43 tests: unit, sandbox isolation, GenAI pipeline with a scripted model, API
```

## Tests

```bash
npm test                                             # all tests (local sandbox)
TEST_SANDBOX=docker node --test test/sandbox.test.js  # isolation tests inside Docker
```

GitHub Actions runs the full suite, builds the Docker sandbox and re-runs the isolation tests inside it on every push.

## Tech stack

Node.js, Express, MongoDB (Mongoose), Docker, Java 21 / Node 20 sandbox, vanilla HTML/CSS/JS front end, any GenAI provider (Gemini, Anthropic, or any OpenAI-compatible API including local models via Ollama).

## License

MIT © 2026 Khushi Kumari
