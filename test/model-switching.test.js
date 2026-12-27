'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const client = require('../src/ai/model-client');
const { ModelSwitcher } = require('../src/ai/model-switching');
const { draftMeetingNote } = require('../src/meetings/meeting-notes');

const settings = { provider: 'gemini', model: 'gemini-3.8-flash', autoSwitch: true, modelUse: 'best' };
const json = (status, data, headers = {}) => new Response(JSON.stringify(data), { status, headers });
const gemini = text => json(200, { candidates: [{ content: { parts: [{ text }] } }] });
const quota = json(429, { error: { message: 'quota', details: [{ retryDelay: '40s' }] } });
async function scenario(t, answer, configured = ['gemini', 'groq']) {
  const calls = [], original = globalThis.fetch; t.after(() => { globalThis.fetch = original; });
  client.setFallbackKeyProvider(async provider => provider + '-key', () => configured);
  globalThis.fetch = async (url, options) => {
    const body = JSON.parse(options.body), call = { host: new URL(url).host, model: body.model || url.match(/models\/([^:]+)/)[1], headers: options.headers, body };
    calls.push(call); return answer(call, calls.length);
  };
  const ask = (more = {}, options = {}) => client.requestModel({ ...settings, ...more }, 'gemini-key', 'Reply.', [{ role: 'user', content: 'Hello' }], null, null, options);
  return { calls, ask };
}

test('used-up models are skipped, then another provider answers with its own key', async t => {
  const told = [];
  const { calls, ask } = await scenario(t, call => call.host.includes('groq') ? json(200, { choices: [{ message: { content: 'from groq' } }] }) : quota.clone());
  assert.equal(await ask({}, { onProviderFallback: name => told.push(name) }), 'from groq');
  assert.deepEqual(calls.map(call => call.model), ['gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.1-flash-lite', 'qwen/qwen3.8-27b']);
  assert.equal(calls.at(-1).headers.Authorization, 'Bearer groq-key'); assert.equal(calls.at(-1).headers['x-goog-api-key'], undefined);
  assert.equal(calls[0].headers['x-goog-api-key'], 'gemini-key'); assert.ok(calls.at(-1).body.max_tokens >= 1500);
  assert.match(told[0], /^Groq/);
  // The used-up models rest, so the next request goes straight to the one that works.
  calls.length = 0; await ask(); assert.deepEqual(calls.map(call => call.host), ['api.groq.com']);
});

test('switching stays off by default and never reaches a provider without a key', async t => {
  let setup = await scenario(t, () => json(503, { error: { message: 'busy' } }), ['gemini']);
  await assert.rejects(setup.ask(), /None of your connected AI models.*HTTP 503/);
  assert.ok(setup.calls.every(call => call.host === 'generativelanguage.googleapis.com'));
  setup = await scenario(t, () => json(404, { error: { message: 'missing' } }));
  await assert.rejects(setup.ask({ autoSwitch: false })); assert.equal(setup.calls.length, 1);
});

test('a refused key skips that provider, and a faulty request is not sent around', async t => {
  let setup = await scenario(t, call => call.host.includes('groq') ? json(200, { choices: [{ message: { content: 'ok' } }] }) : json(400, { error: { message: 'API key not valid' } }));
  assert.equal(await setup.ask(), 'ok'); assert.equal(setup.calls.length, 2);
  setup = await scenario(t, () => json(400, { error: { message: 'Invalid value at contents' } }));
  await assert.rejects(setup.ask(), /Invalid value/); assert.equal(setup.calls.length, 1);
});

test('a daily limit rests until it resets, also after a restart', () => {
  const { isDailyLimit } = require('../src/ai/model-switching'); let saved = {}, now = Date.parse('2026-12-27T20:00:00Z');
  const store = { read: () => saved, write: value => { saved = value; } }, route = { provider: 'gemini', model: 'gemini-3.8-flash', keyId: 'k' };
  assert.equal(isDailyLimit({ error: { details: [{ violations: [{ quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier' }] }] } }), true);
  assert.equal(isDailyLimit({ error: { message: 'tokens per minute (TPM)' } }), false);
  new ModelSwitcher({ now: () => now, store }).failed(route, Object.assign(Error('HTTP 429'), { status: 429, daily: true }));
  const words = 'You exceeded your current quota, please check your plan and billing details. (HTTP 429)';
  assert.equal(new ModelSwitcher().failed(route, Object.assign(Error(words), { status: 429, daily: true })), 'limit', 'the other Gemini models still work');
  assert.equal(new ModelSwitcher().failed({ ...route, provider: 'openai' }, Object.assign(Error(words), { status: 429 })), 'key');
  // Noon in California: twelve hours to go.
  const again = new ModelSwitcher({ now: () => now, store }); assert.equal(again.until(route) - now, 12 * 3600000);
  now += 12 * 3600000; assert.ok(new ModelSwitcher({ now: () => now, store }).until(route) <= now);
});

test('with three services a long request moves on and is shortened for Groq', async t => {
  const { calls, ask } = await scenario(t, call => call.host.includes('groq') ? json(200, { choices: [{ message: { content: 'ok' } }] }, { 'x-ratelimit-limit-tokens': '8000', 'x-ratelimit-remaining-tokens': '100', 'x-ratelimit-reset-tokens': '50s' })
    : call.host.includes('openai') ? json(200, { output_text: 'paid' }) : quota.clone(), ['gemini', 'groq', 'openai']);
  const long = () => client.requestModel(settings, 'gemini-key', 'Reply.', [{ role: 'user', content: 'old '.repeat(9000) }, { role: 'user', content: 'START ' + 'word '.repeat(12000) + 'END' }]);
  assert.equal(await long(), 'ok');
  const sent = calls.at(-1).body.messages.filter(item => item.role === 'user'); assert.equal(sent.length, 1);
  assert.match(sent[0].content, /^START [\s\S]*Shortened[\s\S]*END$/); assert.ok(sent[0].content.length < 24000);
  // Groq said this model is nearly empty, so it is passed over without a wasted call.
  calls.length = 0; await ask(); assert.deepEqual(calls.map(call => call.model), ['openai/gpt-oss-120b']);
  calls.length = 0; assert.equal(await ask(), 'paid'); assert.equal(calls.length, 1);
});

test('small checks use the small model, plans keep the main one', async t => {
  const { calls, ask } = await scenario(t, () => gemini('{}'));
  await ask({}, { task: 'tool-verification' }); await ask({}, { task: 'planning' }); await ask({ model: 'gemini-own' }, { task: 'risk-decision' });
  assert.deepEqual(calls.map(call => call.model), ['gemini-3.1-flash-lite', 'gemini-3.8-flash', 'gemini-own']);
});

test('meeting notes move to another model of the same service only', async t => {
  const { calls } = await scenario(t, () => quota.clone());
  await assert.rejects(draftMeetingNote(settings, 'gemini-key', { consent: true, provider: client.providerDestination(settings), title: 'T', transcript: 'Hi' }));
  assert.deepEqual(calls.map(call => call.model), ['gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.1-flash-lite']);
});

test('GPT-OSS on Groq gets room to think, and thinks little', async t => {
  const { calls, ask } = await scenario(t, () => json(200, { choices: [{ message: { content: 'ok' } }] }), ['groq']);
  await ask({ provider: 'groq', model: 'openai/gpt-oss-120b' }, { maxOutputTokens: 384, reasoningEffort: 'none' });
  const { reasoning_effort, include_reasoning, max_tokens } = calls[0].body; assert.deepEqual([reasoning_effort, include_reasoning, max_tokens], ['low', false, 1084]);
});

test('free limits last: everyday work starts light, hard work starts strong', async t => {
  const told = [], { calls, ask } = await scenario(t, call => call.host.includes('groq') ? json(200, { choices: [{ message: { content: 'ok' } }] }) : gemini('ok'));
  const saver = { modelUse: undefined }, note = name => told.push(name);
  await ask(saver, { onProviderFallback: note }); await ask(saver, { hard: true });
  await ask({ ...saver, provider: 'groq', model: 'qwen/qwen3.8-27b' }, { onProviderFallback: note });
  await ask({ ...saver, model: 'gemini-own' }); await ask({ ...saver, autoSwitch: false });
  assert.deepEqual(calls.map(call => call.model), ['gemini-3.1-flash-lite', 'gemini-3.8-flash', 'gemini-3.1-flash-lite', 'gemini-own', 'gemini-3.8-flash']);
  assert.deepEqual(told, [], 'the usual order is not announced as a problem');
  const order = client.switchingOrder({ provider: 'gemini', model: 'gemini-3.8-flash', autoSwitch: true }).map(item => item.name);
  assert.deepEqual(order.slice(0, 2), ['Gemini · gemini-3.1-flash-lite', 'Groq · qwen/qwen3.8-27b']);
});

test('a service that was only busy is asked again when the others are used up', async t => {
  const { calls, ask } = await scenario(t, (call, count) => call.model !== 'gemini-3.1-flash-lite' ? quota.clone() : count === 1 ? json(503, { error: { message: 'busy' } }) : gemini('ok'), ['gemini']);
  assert.equal(await ask({ modelUse: 'saver' }), 'ok');
  assert.deepEqual(calls.map(call => call.model), ['gemini-3.1-flash-lite', 'gemini-3.7-flash', 'gemini-3.8-flash', 'gemini-3.1-flash-lite']);
});

test('models return after their limit resets', () => {
  let now = 0; const switcher = new ModelSwitcher({ now: () => now }), config = client.providerConfig(settings);
  const first = () => switcher.routes(settings, config, client.presets, ['gemini'])[0];
  switcher.failed(first(), Object.assign(new Error('quota'), { status: 429, retryAfterMs: 40000 }));
  assert.equal(first().model, 'gemini-3.7-flash'); now = 41000; assert.equal(first().model, 'gemini-3.8-flash');
  const custom = { provider: 'openai', model: 'mine', apiBase: 'https://example.com/v1' };
  assert.deepEqual(switcher.routes(custom, client.providerConfig(custom), client.presets, []).map(route => route.model), ['mine']);
});

test('sharing prompts name every service, and meeting notes stay with one', async () => {
  client.setFallbackKeyProvider(async () => 'x', () => ['gemini', 'groq']);
  assert.equal(client.providerDestinations(settings), 'generativelanguage.googleapis.com, api.groq.com');
  assert.equal(client.providerDestinations({ ...settings, autoSwitch: false }), 'generativelanguage.googleapis.com');
  let used; await draftMeetingNote(settings, 'k', { consent: true, provider: client.providerDestination(settings), title: 'T', transcript: 'Hi' }, null,
    async value => { used = value; return '{"summary":"s","decisions":[],"actions":[],"followUp":""}'; });
  assert.equal(used.autoSwitch, false);
});
