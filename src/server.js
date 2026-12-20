'use strict';
const config = require('./config');
const { createApp } = require('./app');
const { Engine } = require('./pipeline/engine');
const { Sandbox } = require('./sandbox');
const { LlmClient } = require('./llm/client');
const { createStore } = require('./store');

async function main() {
  const sandbox = new Sandbox(config.sandbox).init();
  const llm = new LlmClient(config.llm);
  const llmB = config.llmB.model ? new LlmClient(Object.assign({}, config.llmB, { cacheMode: config.llm.cacheMode, cacheDir: config.llm.cacheDir })) : null;
  const store = await createStore(config.mongoUri);
  const engine = new Engine({ sandbox, llm, llmB });
  const app = createApp({ engine, store, sandbox, llm, config });

  const sb = sandbox.describe();
  const server = app.listen(config.port, config.host, () => {
    console.log('');
    console.log('  DoubleCheck is running:  http://' + (config.host === '0.0.0.0' ? 'localhost' : config.host) + ':' + config.port);
    console.log('  Sandbox : ' + sb.kind + (sb.isolated ? ' (isolated, no network)' : ''));
    if (sb.note) console.log('            ' + sb.note);
    console.log('  GenAI   : ' + (llm.configured ? `${llm.provider} / ${llm.model}${llmB ? ' + ' + llmB.model + ' (reference B)' : ''}` : 'not configured (built-in examples only; see .env.example)'));
    console.log('  Storage : ' + store.kind);
    console.log('');
  });

  const stop = async () => {
    server.close();
    await store.close().catch(() => {});
    process.exit(0);
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

main().catch((e) => {
  console.error(e.message || e);
  process.exit(1);
});
