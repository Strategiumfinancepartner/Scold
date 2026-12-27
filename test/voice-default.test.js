'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '..', 'src/voice/agent-voice.js'), 'utf8');

async function engineFor({ keys = [], stored = {}, userAgent = 'Windows NT 10.0' }) {
  const element = value => ({ value, options: [], addEventListener() {}, replaceChildren() {}, append() {}, querySelector: () => null });
  const nodes = { '#voice-engine': element('auto'), '#voice-language': element(''), '#voice-summary': element('') };
  const context = vm.createContext({ Intl, Option: function () {}, navigator: { userAgent, language: 'en-US' }, document: { querySelector: id => nodes[id] || null },
    localStorage: { getItem: key => stored[key] ?? null, setItem() {}, removeItem() {} },
    window: { fluffy: { voiceLanguages: async () => [], getSettings: async () => ({ configuredProviders: keys }) } } });
  vm.runInContext(source, context);
  await vm.runInContext('initializeSpeechLanguages().then(refreshSpeechEngine)', context);
  return [vm.runInContext('speechEngine()', context), nodes['#voice-summary'].textContent];
}
test('voice picks the best engine without setup and says where audio goes', async () => {
  assert.match((await engineFor({ keys: ['gemini', 'groq'] })).join(' '), /^groq .*goes to Groq/);
  assert.match((await engineFor({ keys: ['gemini', 'openai'] })).join(' '), /^gemini .*goes to Google/);
  assert.match((await engineFor({ keys: ['openai'] })).join(' '), /^windows .*Add a Groq or Gemini key/);
  assert.equal((await engineFor({ userAgent: 'X11; Linux' }))[0], 'groq');
});
test('an engine someone already chose is kept', async () => {
  const keys = ['groq', 'gemini'];
  assert.equal((await engineFor({ keys, stored: { 'scold-speech-engine': 'gemini' } }))[0], 'gemini');
  assert.equal((await engineFor({ keys, stored: { 'scold-speech-engine': 'windows' } }))[0], 'windows');
  assert.equal((await engineFor({ keys, stored: { 'scold-speech-choice': 'done' } }))[0], 'windows', 'answered Keep Windows');
});
