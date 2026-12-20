# Security and privacy

DoubleCheck runs code it did not write: the solution being checked, and the reference programs and test generators written by a GenAI model. All of it is treated as untrusted.

## Sandbox

With the Docker image built (`npm run sandbox:build`), every job runs in a fresh container started with:

| Setting | Effect |
|---|---|
| `--network none` | no network access at all |
| `--read-only` + `--tmpfs /tmp` | the image and the job folder cannot be modified; scratch space is a small in-memory `/tmp` |
| `--user 65534:65534` | runs as `nobody`, not root |
| `--cap-drop ALL`, `--security-opt no-new-privileges` | no Linux capabilities, no privilege escalation |
| `--memory`, `--memory-swap`, `--cpus`, `--pids-limit 256` | bounded memory, CPU and processes (fork bombs stop at 256) |
| per-test time limits, idle watchdog, overall job timeout | infinite loops are stopped; the container is killed if the whole job overruns |

Inside the container, function-style code runs in a fresh Node `vm` context with no `require` or `process`, and Java code runs in a fresh class loader per test. Child processes get a minimal environment, so server secrets such as API keys are never visible to the code under test (tested in `test/sandbox.test.js`).

Without Docker, DoubleCheck falls back to local child processes with the same time and memory limits but **without** isolation. The server prints a warning and the interface shows it. Use local mode only for your own code.

## GenAI

- The problem statement is sent to the configured model. The **code under test is never sent to the models that write the references or the test generator**, so the references stay independent. The code is sent only for the optional explanation step, together with the failing input.
- Model output is never executed on the host. It is syntax-checked on the host (compiled, not run) and executed only in the sandbox.
- API keys live in `.env`, which is git-ignored.

## Web server

- Listens on `127.0.0.1` by default.
- Helmet security headers with a strict Content-Security-Policy (`default-src 'self'`, no inline scripts).
- Request size limit (300 KB), per-IP rate limit on new runs, and a cap on concurrent runs.
- All user and model text is inserted into the page with `textContent`, never as HTML.
- Set `STORE_CODE=false` to keep submitted code out of the database.

## Reporting a problem

Please open a GitHub issue (without exploit details) or contact the maintainer directly.
