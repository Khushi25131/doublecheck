'use strict';
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '..', '.env') });

const env = process.env;
const num = (v, d) => (v === undefined || v === '' || Number.isNaN(Number(v)) ? d : Number(v));

module.exports = {
  port: num(env.PORT, 3000),
  host: env.HOST || '127.0.0.1',
  sandbox: {
    mode: env.SANDBOX || 'auto', // auto | docker | local
    image: env.SANDBOX_IMAGE || 'doublecheck-sandbox',
    memMb: num(env.SANDBOX_MEMORY_MB, 384),
    cpus: num(env.SANDBOX_CPUS, 1.5),
  },
  llm: {
    provider: env.LLM_PROVIDER || 'openai',
    apiKey: env.LLM_API_KEY || '',
    model: env.LLM_MODEL || '',
    baseUrl: env.LLM_BASE_URL || '',
    maxTokens: num(env.LLM_MAX_TOKENS, 8000),
    reasoningEffort: env.LLM_REASONING_EFFORT || '',
    cacheMode: env.LLM_CACHE || 'readwrite',
    cacheDir: path.resolve(__dirname, '..', env.LLM_CACHE_DIR || '.cache/llm'),
  },
  // Optional second, different model for reference B (stronger independence).
  llmB: {
    provider: env.LLM_B_PROVIDER || env.LLM_PROVIDER || 'openai',
    apiKey: env.LLM_B_API_KEY || env.LLM_API_KEY || '',
    model: env.LLM_B_MODEL || '',
    baseUrl: env.LLM_B_BASE_URL || (env.LLM_B_PROVIDER ? '' : env.LLM_BASE_URL || ''),
    maxTokens: num(env.LLM_B_MAX_TOKENS, 8000),
    reasoningEffort: env.LLM_B_REASONING_EFFORT || '',
  },
  mongoUri: env.MONGODB_URI || '',
  storeCode: env.STORE_CODE !== 'false',
  maxConcurrentRuns: num(env.MAX_CONCURRENT_RUNS, 2),
  rateLimitPerMinute: num(env.RATE_LIMIT_PER_MINUTE, 20),
};
