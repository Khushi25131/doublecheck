'use strict';
const { spawnSync } = require('child_process');
const { Sandbox } = require('../src/sandbox');

function hasJava() {
  try { return spawnSync('javac', ['-version'], { stdio: 'ignore' }).status === 0; } catch (e) { return false; }
}

function testSandbox() {
  return new Sandbox({ mode: process.env.TEST_SANDBOX || 'local' }).init();
}

/** A fake fetch that answers like an OpenAI-compatible API, choosing a reply by looking at the prompt. */
function fakeOpenAI(route) {
  const calls = [];
  const fetch = async (url, init) => {
    const body = JSON.parse(init.body);
    const prompt = body.messages[body.messages.length - 1].content;
    calls.push({ url, body, prompt });
    const text = route(prompt, calls.length);
    return {
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ choices: [{ message: { content: text } }] }),
    };
  };
  return { fetch, calls };
}

const js = (code) => '```javascript\n' + code + '\n```';

module.exports = { hasJava, testSandbox, fakeOpenAI, js };
