'use strict';
/**
 * Minimal LLM client with three wire formats:
 *   - openai      : any OpenAI-compatible /chat/completions API
 *                   (OpenAI, Groq, OpenRouter, Together, DeepSeek, Ollama, LM Studio ...)
 *   - anthropic   : Anthropic Messages API
 *   - gemini      : Google Gemini generateContent API
 *
 * Every response is cached on disk, keyed by a hash of the full request, so
 * benchmark runs can be replayed exactly without an API key.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DEFAULT_BASE = {
  openai: 'https://api.openai.com/v1',
  anthropic: 'https://api.anthropic.com/v1',
  gemini: 'https://generativelanguage.googleapis.com/v1beta',
};

class LlmError extends Error {}

class LlmClient {
  /**
   * @param {object} o {provider, apiKey, model, baseUrl, cacheMode: readwrite|readonly|off, cacheDir, timeoutMs, maxTokens}
   */
  constructor(o = {}) {
    this.provider = (o.provider || 'openai').toLowerCase();
    if (this.provider === 'openai-compatible') this.provider = 'openai';
    this.apiKey = o.apiKey || '';
    this.model = o.model || '';
    this.baseUrl = (o.baseUrl || DEFAULT_BASE[this.provider] || '').replace(/\/+$/, '');
    this.cacheMode = o.cacheMode || 'readwrite';
    this.cacheDir = o.cacheDir || path.resolve(process.cwd(), '.cache', 'llm');
    this.timeoutMs = o.timeoutMs || 180000;
    this.maxTokens = o.maxTokens || 8000;
    // Optional reasoning effort for reasoning models on OpenAI-compatible APIs (e.g. low | medium | high).
    this.reasoningEffort = o.reasoningEffort || '';
    this.fetch = o.fetch || globalThis.fetch;
    this.stats = { calls: 0, cacheHits: 0 };
  }

  get configured() {
    const local = /localhost|127\.0\.0\.1/.test(this.baseUrl);
    return !!this.model && (!!this.apiKey || local);
  }

  describe() {
    return { provider: this.provider, model: this.model || null, configured: this.configured };
  }

  cacheKey(req) {
    const parts = [this.provider, this.model, req.system, req.prompt, req.temperature, req.tag || ''];
    if (this.reasoningEffort) parts.push('reasoning:' + this.reasoningEffort);
    return crypto.createHash('sha256').update(JSON.stringify(parts)).digest('hex');
  }

  readCache(key) {
    if (this.cacheMode === 'off') return null;
    try {
      return JSON.parse(fs.readFileSync(path.join(this.cacheDir, key.slice(0, 2), key + '.json'), 'utf8'));
    } catch (e) {
      return null;
    }
  }

  writeCache(key, entry) {
    if (this.cacheMode !== 'readwrite') return;
    try {
      const dir = path.join(this.cacheDir, key.slice(0, 2));
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, key + '.json'), JSON.stringify(entry, null, 1));
    } catch (e) { /* cache is best effort */ }
  }

  /**
   * @param {{system:string, prompt:string, temperature?:number, tag?:string}} req
   * @returns {Promise<{text:string, cached:boolean, model:string}>}
   */
  async complete(req) {
    const r = Object.assign({ temperature: 0.2 }, req);
    const key = this.cacheKey(r);
    const hit = this.readCache(key);
    if (hit && typeof hit.text === 'string') {
      this.stats.cacheHits++;
      return { text: hit.text, cached: true, model: hit.model || this.model };
    }
    if (this.cacheMode === 'readonly') throw new LlmError('LLM cache miss in read-only mode (no API calls allowed).');
    if (!this.configured) throw new LlmError('No LLM is configured. Set LLM_PROVIDER, LLM_MODEL and LLM_API_KEY in .env (see .env.example).');
    let lastErr;
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        const text = await this._call(r);
        this.stats.calls++;
        this.writeCache(key, { provider: this.provider, model: this.model, at: new Date().toISOString(), tag: r.tag || '', system: r.system, prompt: r.prompt, temperature: r.temperature, text });
        return { text, cached: false, model: this.model };
      } catch (e) {
        lastErr = e;
        if (!e.retryable || attempt === 3) break;
        await new Promise((res) => setTimeout(res, (2 ** attempt) * 1500 + Math.random() * 500));
      }
    }
    throw lastErr;
  }

  async _post(url, headers, body) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), this.timeoutMs);
    let res;
    try {
      res = await this.fetch(url, { method: 'POST', headers: Object.assign({ 'content-type': 'application/json' }, headers), body: JSON.stringify(body), signal: ctrl.signal });
    } catch (e) {
      const err = new LlmError('LLM request failed: ' + (e.name === 'AbortError' ? 'timed out' : e.message));
      err.retryable = true;
      throw err;
    } finally {
      clearTimeout(timer);
    }
    const text = await res.text();
    if (!res.ok) {
      const err = new LlmError(`LLM API returned HTTP ${res.status}: ${text.slice(0, 400)}`);
      // A used-up daily quota will not recover by retrying; only rate spikes and server errors are retried.
      err.quota = res.status === 429 && /quota|exceeded your current|per day|rate_limit_exceeded.*day/i.test(text);
      err.retryable = (res.status === 429 && !err.quota) || res.status >= 500;
      throw err;
    }
    try {
      return JSON.parse(text);
    } catch (e) {
      throw new LlmError('LLM API returned non-JSON: ' + text.slice(0, 200));
    }
  }

  async _call(r) {
    if (this.provider === 'anthropic') {
      const j = await this._post(this.baseUrl + '/messages', { 'x-api-key': this.apiKey, 'anthropic-version': '2023-06-01' }, {
        model: this.model, max_tokens: this.maxTokens, temperature: r.temperature, system: r.system,
        messages: [{ role: 'user', content: r.prompt }],
      });
      if (j.stop_reason === 'max_tokens') throw truncated(this.maxTokens);
      const text = (j.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
      if (!text) throw new LlmError('Empty response from Anthropic API');
      return text;
    }
    if (this.provider === 'gemini') {
      const url = `${this.baseUrl}/models/${encodeURIComponent(this.model)}:generateContent`;
      const j = await this._post(url, { 'x-goog-api-key': this.apiKey }, {
        systemInstruction: { parts: [{ text: r.system }] },
        contents: [{ role: 'user', parts: [{ text: r.prompt }] }],
        generationConfig: { temperature: r.temperature, maxOutputTokens: this.maxTokens },
      });
      if (((j.candidates || [])[0] || {}).finishReason === 'MAX_TOKENS') throw truncated(this.maxTokens);
      const parts = (((j.candidates || [])[0] || {}).content || {}).parts || [];
      const text = parts.map((p) => p.text || '').join('');
      if (!text) throw new LlmError('Empty response from Gemini API' + (j.promptFeedback ? ': ' + JSON.stringify(j.promptFeedback) : ''));
      return text;
    }
    const headers = this.apiKey ? { authorization: 'Bearer ' + this.apiKey } : {};
    const body = {
      model: this.model, temperature: r.temperature, max_tokens: this.maxTokens,
      messages: [{ role: 'system', content: r.system }, { role: 'user', content: r.prompt }],
    };
    if (this.reasoningEffort) body.reasoning_effort = this.reasoningEffort;
    let j;
    for (let k = 0; ; k++) {
      try {
        j = await this._post(this.baseUrl + '/chat/completions', headers, body);
        break;
      } catch (e) {
        // Some newer models reject temperature / max_tokens: adapt once each.
        const m = String(e.message);
        if (k < 3 && /HTTP 400/.test(m) && /max_tokens/.test(m) && body.max_tokens) { body.max_completion_tokens = body.max_tokens; delete body.max_tokens; continue; }
        if (k < 3 && /HTTP 400/.test(m) && /temperature/.test(m) && 'temperature' in body) { delete body.temperature; continue; }
        throw e;
      }
    }
    if (((j.choices || [])[0] || {}).finish_reason === 'length') throw truncated(this.maxTokens);
    const msg = ((j.choices || [])[0] || {}).message || {};
    const text = typeof msg.content === 'string' ? msg.content : Array.isArray(msg.content) ? msg.content.map((c) => c.text || '').join('') : '';
    if (!text) throw new LlmError('Empty response from the chat completions API');
    return text;
  }
}

function truncated(maxTokens) {
  const e = new LlmError(`The model's answer was cut off at the ${maxTokens}-token limit before it finished. Use a lower reasoning effort or a higher max-tokens setting.`);
  e.truncated = true;
  return e;
}

/**
 * Pull the code out of a model reply. Replies can contain several fenced blocks
 * (notes, examples, the real program), so: prefer blocks in the given languages,
 * then blocks that match `mustInclude` (e.g. /class Solution/), then the longest one.
 */
function extractCode(text, langs = ['javascript', 'js'], mustInclude = null) {
  const re = /```([\w+-]*)[ \t]*\n([\s\S]*?)```/g;
  const blocks = [];
  let m;
  while ((m = re.exec(text))) blocks.push({ lang: m[1].toLowerCase(), code: m[2] });
  if (!blocks.length) return text.trim();
  const longest = (list) => list.slice().sort((a, b) => b.code.length - a.code.length)[0];
  const inLang = blocks.filter((b) => langs.includes(b.lang));
  if (mustInclude) {
    const hit = longest(inLang.filter((b) => mustInclude.test(b.code))) || longest(blocks.filter((b) => mustInclude.test(b.code)));
    if (hit) return hit.code.trim();
  }
  return (longest(inLang) || longest(blocks)).code.trim();
}

/** Pull a JSON object out of a model reply (fenced or bare). */
function extractJson(text) {
  const fenced = /```(?:json)?[ \t]*\n([\s\S]*?)```/.exec(text);
  const candidates = [];
  if (fenced) candidates.push(fenced[1]);
  const first = text.indexOf('{');
  const last = text.lastIndexOf('}');
  if (first >= 0 && last > first) candidates.push(text.slice(first, last + 1));
  for (const c of candidates) {
    try {
      return JSON.parse(c);
    } catch (e) { /* try next */ }
  }
  throw new LlmError('The model did not return valid JSON.');
}

module.exports = { LlmClient, LlmError, extractCode, extractJson };
