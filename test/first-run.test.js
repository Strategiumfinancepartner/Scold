'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { cleanName, connectFirstKey } = require('../src/main/first-run');
const { presets } = require('../src/ai/model-client');
const read = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
function run(options, failure) {
  const saved = [], tested = [];
  return connectFirstKey({ presets, test: async (settings, key) => { tested.push([settings.provider, key]); if (failure) throw new Error(failure); },
    save: async (...args) => { saved.push(args); }, ...options }).then(result => ({ result, saved, tested }));
}
test('a name is trimmed, kept short and free of markup and control characters', () => {
  assert.equal(cleanName('  Sara \n  Khan '), 'Sara Khan');
  assert.equal(cleanName('<b>Omar</b>').includes('<'), false);
  assert.equal(cleanName('علی'), 'علی');
  assert.equal(cleanName('x'.repeat(90)).length, 40);
  assert.equal(cleanName(' \u0000 '), '');
});
test('the first key finds its own service, is checked, then saved', async () => {
  const { result, saved, tested } = await run({ key: ' gsk_fixture_key_value ' });
  assert.deepEqual(result, { ok: true, provider: 'groq', note: '' });
  assert.deepEqual(tested, [['groq', 'gsk_fixture_key_value']]); assert.deepEqual(saved, [['groq', 'gsk_fixture_key_value', presets.groq.model]]);
});
test('a refused key is not saved and says what to do', async () => {
  const { result, saved } = await run({ key: 'AIzaFixtureOnlyValue' }, 'Gemini rejected the API key or its permissions (HTTP 403).');
  assert.equal(result.ok, false); assert.match(result.reason, /did not work/); assert.deepEqual(saved, []);
});
test('a good key is still saved while its service is busy or out of reach', async () => {
  for (const [failure, note] of [['Gemini returned HTTP 429 (rate or quota limit).', /limit/], ['fetch failed', /could not reach/]]) {
    const { result, saved } = await run({ key: 'AIzaFixtureOnlyValue' }, failure);
    assert.equal(result.ok, true); assert.match(result.note, note); assert.equal(saved.length, 1);
  }
});
test('a free Gemini key moves to the lighter model when the first one is busy', async () => {
  const saved = [], result = await connectFirstKey({ key: 'AIzaFixtureOnlyValue', presets, save: async (...args) => { saved.push(args); },
    test: async settings => { if (settings.model === presets.gemini.model) throw new Error('Gemini returned HTTP 429 (rate or quota limit).'); } });
  assert.deepEqual(result, { ok: true, provider: 'gemini', note: '' }); assert.equal(saved[0][2], 'gemini-3.5-flash-lite');
});
test('an unfamiliar key asks which service it is from', async () => {
  const first = await run({ key: 'unfamiliar-fixture' });
  assert.equal(first.result.choose, true); assert.deepEqual(first.tested, []); assert.deepEqual(first.saved, []);
  assert.equal((await run({ key: 'unfamiliar-fixture', provider: 'gemini' })).result.provider, 'gemini');
  assert.equal((await run({ key: 'sk-or-fixture' })).result.ok, false);
  assert.equal((await run({ key: '  ' })).result.ok, false);
});
test('the first screen asks for a name, then a key, and cannot be skipped with Escape', () => {
  const html = read('src/ui/index.html'), source = read('src/ui/welcome.js');
  assert.ok(html.indexOf('id="welcome-name-step"') < html.indexOf('id="welcome-key-step"'));
  assert.match(html, /id="welcome-key" type="password"/);
  assert.match(source, /addEventListener\('cancel', event => event\.preventDefault\(\)\)/);
  assert.doesNotMatch(source, /localStorage/);
});
