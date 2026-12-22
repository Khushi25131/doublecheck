'use strict';
const test = require('node:test');
const assert = require('node:assert');
const os = require('os');
const fs = require('fs');
const path = require('path');
const { LlmClient, extractCode, extractJson } = require('../src/llm/client');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'dc-llm-'));

function recorder(reply, status = 200) {
  const calls = [];
  const fetch = async (url, init) => { calls.push({ url, init, body: JSON.parse(init.body) }); return { ok: status < 400, status, text: async () => JSON.stringify(typeof reply === 'function' ? reply(calls.length) : reply) }; };
  return { fetch, calls };
}

test('extractCode prefers javascript blocks; extractJson finds objects', () => {
  assert.strictEqual(extractCode('hi\n```python\nx=1\n```\n```javascript\nfunction solve(){}\n```'), 'function solve(){}');
  assert.strictEqual(extractCode('no fences here'), 'no fences here');
  assert.deepStrictEqual(extractJson('Sure!\n```json\n{"a":1}\n```'), { a: 1 });
  assert.deepStrictEqual(extractJson('text {"b": [1,2]} trailing'), { b: [1, 2] });
  assert.throws(() => extractJson('nothing'));
});

test('OpenAI-compatible request shape', async () => {
  const { fetch, calls } = recorder({ choices: [{ message: { content: 'ok' } }] });
  const c = new LlmClient({ provider: 'openai', apiKey: 'k', model: 'm', baseUrl: 'https://example.test/v1/', fetch, cacheMode: 'off' });
  const r = await c.complete({ system: 's', prompt: 'p' });
  assert.strictEqual(r.text, 'ok');
  assert.strictEqual(calls[0].url, 'https://example.test/v1/chat/completions');
  assert.strictEqual(calls[0].init.headers.authorization, 'Bearer k');
  assert.deepStrictEqual(calls[0].body.messages, [{ role: 'system', content: 's' }, { role: 'user', content: 'p' }]);
});

test('Anthropic request shape', async () => {
  const { fetch, calls } = recorder({ content: [{ type: 'text', text: 'hello' }] });
  const c = new LlmClient({ provider: 'anthropic', apiKey: 'k', model: 'm', fetch, cacheMode: 'off' });
  assert.strictEqual((await c.complete({ system: 's', prompt: 'p' })).text, 'hello');
  assert.strictEqual(calls[0].url, 'https://api.anthropic.com/v1/messages');
  assert.strictEqual(calls[0].init.headers['x-api-key'], 'k');
  assert.strictEqual(calls[0].body.system, 's');
});

test('Gemini request shape', async () => {
  const { fetch, calls } = recorder({ candidates: [{ content: { parts: [{ text: 'g' }] } }] });
  const c = new LlmClient({ provider: 'gemini', apiKey: 'k', model: 'gm', fetch, cacheMode: 'off' });
  assert.strictEqual((await c.complete({ system: 's', prompt: 'p' })).text, 'g');
  assert.ok(calls[0].url.endsWith('/models/gm:generateContent'));
  assert.strictEqual(calls[0].init.headers['x-goog-api-key'], 'k');
});

test('cache: second identical call does not hit the network; readonly mode refuses misses', async () => {
  const dir = tmp();
  const { fetch, calls } = recorder({ choices: [{ message: { content: 'cached!' } }] });
  const c = new LlmClient({ provider: 'openai', apiKey: 'k', model: 'm', fetch, cacheDir: dir });
  await c.complete({ system: 's', prompt: 'p' });
  const r = await c.complete({ system: 's', prompt: 'p' });
  assert.strictEqual(calls.length, 1);
  assert.strictEqual(r.cached, true);
  const ro = new LlmClient({ provider: 'openai', model: 'm', cacheDir: dir, cacheMode: 'readonly' });
  assert.strictEqual((await ro.complete({ system: 's', prompt: 'p' })).text, 'cached!');
  await assert.rejects(ro.complete({ system: 's', prompt: 'other' }), /read-only/);
});

test('retries on 429 and adapts when max_tokens is rejected', async () => {
  let n = 0;
  const fetch = async (url, init) => {
    n++;
    const body = JSON.parse(init.body);
    if (n === 1) return { ok: false, status: 429, text: async () => 'slow down' };
    if (body.max_tokens) return { ok: false, status: 400, text: async () => '{"error":"Unsupported parameter: max_tokens"}' };
    return { ok: true, status: 200, text: async () => JSON.stringify({ choices: [{ message: { content: 'fine' } }] }) };
  };
  const c = new LlmClient({ provider: 'openai', apiKey: 'k', model: 'm', fetch, cacheMode: 'off' });
  const orig = global.setTimeout;
  global.setTimeout = (f) => orig(f, 0); // no real back-off wait in tests
  try {
    assert.strictEqual((await c.complete({ system: 's', prompt: 'p' })).text, 'fine');
  } finally {
    global.setTimeout = orig;
  }
});

test('unconfigured client explains what to set', async () => {
  const c = new LlmClient({ provider: 'openai', model: '', cacheMode: 'off' });
  assert.strictEqual(c.configured, false);
  await assert.rejects(c.complete({ system: 's', prompt: 'p' }), /LLM_PROVIDER, LLM_MODEL and LLM_API_KEY/);
});

test('extractCode picks the real solution when a reply has several Java blocks', () => {
  const reply = 'Notation:\n```java\nLsm[i] - index of the nearest smaller element\n```\nCode:\n```java\nclass Solution {\n  public int f(int[] a) { return 0; }\n}\n```\nDone.';
  const code = extractCode(reply, ['java'], /class\s+Solution/);
  assert.ok(code.startsWith('class Solution'));
  assert.ok(extractCode(reply, ['java']).startsWith('class Solution'), 'without a pattern the longest block wins');
});

test('reasoning effort is sent, kept in the cache key, and a cut-off answer is an error', async () => {
  let body;
  const fetch = async (url, init) => { body = JSON.parse(init.body); return { ok: true, status: 200, text: async () => JSON.stringify({ choices: [{ finish_reason: 'length', message: { content: 'half an ans' } }] }) }; };
  const dir = tmp();
  const c = new LlmClient({ provider: 'openai', apiKey: 'k', model: 'm', fetch, cacheDir: dir, reasoningEffort: 'low', maxTokens: 6000 });
  await assert.rejects(c.complete({ system: 's', prompt: 'p' }), (e) => e.truncated === true && /cut off at the 6000-token limit/.test(e.message));
  assert.strictEqual(body.reasoning_effort, 'low');
  const plain = new LlmClient({ provider: 'openai', apiKey: 'k', model: 'm', cacheDir: dir });
  assert.notStrictEqual(c.cacheKey({ system: 's', prompt: 'p', temperature: 0.2 }), plain.cacheKey({ system: 's', prompt: 'p', temperature: 0.2 }));
});
