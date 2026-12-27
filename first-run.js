'use strict';
// The two things Scold asks for when it first opens: a name and one working API key.
const { providerOf, splitKeys } = require('./provider-keys');

// Tried in turn when the first choice is busy or used up on a free key.
const lighter = { gemini: ['gemini-3.5-flash-lite'] };
const cleanName = value => String(value || '').replace(/[\p{C}<>]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 40);

// A refused key is never saved. When the service is only busy or out of reach the key may
// still be right, so it is saved and the reason is passed on.
async function connectFirstKey({ key, provider, presets, test, save }) {
  const value = splitKeys(key)[0];
  if (!value) return { ok: false, reason: 'Paste your API key first.' };
  const found = providerOf(value), id = ['gemini', 'groq', 'openai', 'anthropic'].includes(found) ? found : provider;
  if (found === 'compatible') return { ok: false, reason: 'This is an OpenRouter key. Use the link below to choose a model for it.' };
  if (!['gemini', 'groq', 'openai', 'anthropic'].includes(id)) return { ok: false, choose: true, reason: '' };
  const base = { provider: id, apiBase: presets[id].base, apiMode: presets[id].mode, fallbackProvider: '', autoSwitch: false };
  let note = '', model = presets[id].model;
  for (const candidate of [model, ...(lighter[id] || [])]) {
    try { await test({ ...base, model: candidate }, value); model = candidate; note = ''; break; }
    catch (error) {
      const text = String(error.message || error);
      if (/\b(?:400|401|403)\b|api.?key|unauthori[sz]ed|permission|credential/i.test(text))
        return { ok: false, reason: 'This key did not work. Copy the whole key again, or make a new one.' };
      note = /\b429\b|quota|rate.?limit/i.test(text) ? 'Your key is saved, but its limit is reached for now.' : 'Your key is saved, but I could not reach the service to check it.';
    }
  }
  await save(id, value, model);
  return { ok: true, provider: id, note };
}
module.exports = { cleanName, connectFirstKey };
