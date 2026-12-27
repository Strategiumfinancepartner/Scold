'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const { requestModel } = require('../src/ai/model-client');
const settings = { provider: 'gemini', model: 'gemini-3.8-flash' };
test('a model that stays silent on a quick request is asked once more', async t => {
  const original = globalThis.fetch; t.after(() => { globalThis.fetch = original; });
  let calls = 0;
  const run = (more, hang) => { calls = 0;
    globalThis.fetch = (_url, options) => ++calls <= hang ? new Promise((_, reject) => { const wait = setTimeout(() => {}, 5000); options.signal.addEventListener('abort', () => { clearTimeout(wait); reject(new Error('aborted')); }, { once: true }); })
      : Promise.resolve(new Response('data: {"candidates":[{"content":{"parts":[{"text":"hello"}]}}]}\n\n', { status: 200, headers: { 'content-type': 'text/event-stream' } }));
    return requestModel(settings, 'key', 'i', [{ role: 'user', content: 'x' }], null, null, { deadlineMs: 400, _silentMs: 40, onDelta() {}, ...more }); };
  assert.equal(await run({ reasoningEffort: 'low' }, 1), 'hello'); assert.equal(calls, 2);
  // Careful thinking may take its time.
  await assert.rejects(run({ reasoningEffort: 'medium' }, 1), /did not respond/); assert.equal(calls, 1);
  await assert.rejects(run({ reasoningEffort: 'low' }, 9), /did not respond/); assert.equal(calls, 2);
});
