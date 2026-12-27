'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), Module = require('node:module');
const client = require('../src/ai/model-client');
const { ProviderKeys, keyId } = require('../src/main/provider-keys');

const storage = { encryptStringAsync: async value => Buffer.from('x' + value), decryptStringAsync: async bytes => ({ result: bytes.toString().slice(1) }) };
const json = (status, data) => new Response(JSON.stringify(data), { status });
const answer = text => json(200, { choices: [{ message: { content: text } }] });
const settings = { provider: 'groq', model: 'qwen/qwen3.8-27b', autoSwitch: false };
function serve(t, reply, saved = { groq: ['a', 'b', 'c'] }) {
  const calls = [], original = globalThis.fetch; t.after(() => { globalThis.fetch = original; client.setFallbackKeyProvider(null); });
  client.setFallbackKeyProvider(async id => saved[id][0], () => Object.keys(saved), async id => saved[id] || []);
  globalThis.fetch = async (url, options) => {
    const body = JSON.parse(options.body), call = { host: new URL(url).host, key: (options.headers.Authorization || options.headers['x-goog-api-key']).replace('Bearer ', ''), model: body.model || url.match(/models\/([^:]+)/)[1] };
    calls.push(call); return reply(call);
  };
  return { calls, ask: (more = {}, options = {}) => client.requestModel({ ...settings, ...more }, saved[more.provider || 'groq'][0], 'Reply.', [{ role: 'user', content: 'Hello' }], null, null, options) };
}

test('several keys are stored together, sorted to their provider and removed one at a time', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scold-many-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const keys = new ProviderKeys(dir, storage, client.presets);
  fs.writeFileSync(path.join(dir, 'provider-groq.bin'), 'xgsk_oldsinglekey0001'); // saved by an earlier version
  assert.deepEqual(await keys.add('groq', 'gsk_newkeynumber0002\nAIzaFixtureKey000003, gsk_newkeynumber0004'), ['groq', 'gemini']);
  assert.deepEqual(await keys.readAll('groq'), ['gsk_newkeynumber0002', 'gsk_newkeynumber0004', 'gsk_oldsinglekey0001']);
  assert.equal(await keys.read('gemini'), 'AIzaFixtureKey000003');
  await keys.add('groq', 'gsk_newkeynumber0004'); assert.equal((await keys.readAll('groq')).length, 3);
  const shown = await keys.describe(); assert.doesNotMatch(JSON.stringify(shown), /newkeynumber|FixtureKey/); assert.equal(shown.length, 4);
  await keys.remove('groq', keyId('gsk_newkeynumber0004')); assert.equal(await keys.read('groq'), 'gsk_newkeynumber0002');
  await keys.remove('gemini', keyId('AIzaFixtureKey000003')); assert.equal(keys.configured('gemini'), false);
  await keys.save('openai', 'sk-half'); await keys.save('openai', 'sk-half-and-the-rest'); assert.deepEqual(await keys.readAll('openai'), ['sk-half-and-the-rest']);
  assert.deepEqual(await keys.add('compatible', 'gsk_forcustomserver01'), ['compatible']);
});

test('a used-up key hands over to the next one for the same model, even with switching off', async t => {
  const { calls, ask } = serve(t, call => call.key === 'a' ? json(429, { error: { message: 'limit' } }) : call.key === 'b' ? json(401, { error: { message: 'bad' } }) : answer('from c'));
  assert.equal(await ask(), 'from c'); assert.deepEqual(calls.map(call => call.key), ['a', 'b', 'c']);
  assert.ok(calls.every(call => call.model === settings.model && call.host === 'api.groq.com'));
  calls.length = 0; assert.equal(await ask(), 'from c'); assert.deepEqual(calls.map(call => call.key), ['c']);
  calls.length = 0; await assert.rejects(ask({ autoSwitch: true }, { onlyThisKey: true })); assert.ok(calls.every(call => call.key === 'a'));
});

test('a model that is down is not asked again with every key', async t => {
  const { calls, ask } = serve(t, call => call.host.includes('groq') ? json(503, { error: { message: 'busy' } }) : json(200, { candidates: [{ content: { parts: [{ text: 'gemini' }] } }] }), { groq: ['a', 'b'], gemini: ['g'] });
  assert.equal(await ask({ autoSwitch: true, modelUse: 'best' }), 'gemini');
  assert.deepEqual(calls.map(call => call.key + ':' + call.model), ['a:qwen/qwen3.8-27b', 'a:openai/gpt-oss-120b', 'g:gemini-3.8-flash']);
});

test('when every key is used up the reply says so without naming a key', async t => {
  const { calls, ask } = serve(t, () => json(429, { error: { message: 'limit' } }), { groq: ['secret-one', 'secret-two'] });
  await assert.rejects(ask(), error => /limit reached.*add another key.*HTTP 429/.test(error.message) && !/secret/.test(error.message));
  assert.deepEqual(calls.map(call => call.key + ':' + call.model), ['secret-one:qwen/qwen3.8-27b', 'secret-two:qwen/qwen3.8-27b', 'secret-one:openai/gpt-oss-120b', 'secret-two:openai/gpt-oss-120b']);
});

test('voice moves to the next key and remembers the one that ran out', async () => {
  const file = path.resolve(__dirname, '../src/voice/groq-transcription.js'), mod = new Module(file, module); mod.filename = file; mod.paths = module.paths;
  const original = mod.require.bind(mod); mod.require = name => name === 'electron' ? { ipcMain: {} } : original(name); mod._compile(fs.readFileSync(file, 'utf8'), file);
  const tried = [], keys = { readAll: async () => ['v1', 'v2'] };
  const hear = async key => { tried.push(key); if (key === 'v1') throw Object.assign(Error('limit'), { nextKey: true }); return 'heard'; };
  assert.equal(await mod.exports.withEachKey(keys, 'groq', hear), 'heard'); assert.equal(await mod.exports.withEachKey(keys, 'groq', hear), 'heard');
  assert.deepEqual(tried, ['v1', 'v2', 'v2']);
  await assert.rejects(mod.exports.withEachKey(keys, 'x', async () => { throw Error('Voice recording is empty.'); }), /empty/);
});
