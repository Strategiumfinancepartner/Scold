'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const path = require.resolve('../src/ai/model-client');
const settings = { provider: 'groq', model: 'qwen/qwen3.8-27b', apiBase: 'https://api.groq.com/openai/v1', apiMode: 'chat-completions' };
const json = (status, value, headers = {}) => new Response(JSON.stringify(value), { status, headers });
const ok = text => json(200, { choices: [{ message: { content: text } }] }, { 'x-ratelimit-limit-tokens': '12000' });
function client(t, answer) {
  delete require.cache[path]; const real = globalThis.fetch, calls = [];
  globalThis.fetch = async (url, options) => { const body = JSON.parse(options.body); calls.push(body.model); return answer(body.model, calls.length); };
  t.after(() => { globalThis.fetch = real; });
  const model = require('../src/ai/model-client'); model.setFallbackKeyProvider?.(async () => 'k');
  return { model, calls, ask: (options = {}) => model.requestModel(settings, 'k', 'i', [{ role: 'user', content: 'hi' }], null, null, options) };
}
test('a request too large for one Groq model goes to its other model, and the limit is remembered', async t => {
  const { model, calls, ask } = client(t, name => name.startsWith('qwen') ? json(413, { error: { message: 'Request too large for model on tokens per minute (TPM): Limit 6000, Requested 7100' } }) : ok('fine'));
  assert.equal(await ask(), 'fine'); assert.deepEqual(calls, ['qwen/qwen3.8-27b', 'openai/gpt-oss-120b']); assert.equal(model.groqTokenLimit(), 12000);
});
test('when both are out for a few seconds, Scold waits once and then answers', async t => {
  const waits = [], { calls, ask } = client(t, (_name, count) => count <= 2 ? json(429, { error: { message: 'Rate limit reached on tokens per minute (TPM): Limit 8000, Used 7000, Requested 3000. Please try again in 6.2s.' } }) : ok('after the wait'));
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const result = ask({ onWaiting: ms => waits.push(ms) });
  for (let i = 0; i < 60 && calls.length < 3; i++) { await new Promise(resolve => setImmediate(resolve)); if (waits.length) t.mock.timers.tick(7000); }
  assert.equal(await result, 'after the wait'); assert.equal(waits.length, 1); assert.ok(waits[0] > 5000);
});
