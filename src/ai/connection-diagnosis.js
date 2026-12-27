'use strict';
// Turns a provider's error into what is wrong and what to do about it.
const names = { openai: 'OpenAI', anthropic: 'Anthropic', gemini: 'Gemini', groq: 'Groq', compatible: 'the service', local: 'the local model' };
const rules = [
  ['limit', /\b429\b|quota|rate.?limit|limit reached/i, name => ({ problem: name + ' says that your limit is used up for now.', fix: 'Wait a minute, add a second key, or turn on automatic switching so another service can take over.' })],
  ['credit', /\b402\b|insufficient|billing|credit|payment required/i, name => ({ problem: 'The ' + name + ' account has no credit left.', fix: 'Add credit on the provider’s site, or use a free Gemini or Groq key.' })],
  ['key', /\b40[13]\b|api.?key|unauthori[sz]ed|permission|credential/i, name => ({ problem: name + ' did not accept the key.', fix: 'Copy the whole key again, or make a new one and paste it here.' })],
  ['model', /\b404\b|model.{0,40}(?:not found|does not exist|decommission|not available)|not found.{0,20}model|no such model/i, name => ({ problem: name + ' does not have the chosen model.', fix: 'Clear the model name under Advanced model settings to get the recommended one back, or pick a model that is listed there.' })],
  ['vision', /image|vision|multimodal/i, () => ({ problem: 'The chosen model cannot read pictures.', fix: 'Choose a model that can. Tasks in your apps need one.' })],
  ['proxy', /certificate|self.signed|\bCERT|proxy|\b407\b/i, name => ({ problem: 'Something between this PC and ' + name + ' blocks the secure connection.', fix: 'A company proxy or antivirus web filter is the usual cause. Try another network, or ask whoever runs this one.' })],
  ['local', /ECONNREFUSED|fetch failed|no answer/i, (name, provider) => provider === 'local'
    ? { problem: 'No local model answered.', fix: 'Open Ollama or LM Studio, then press “Find models on this PC”.' }
    : { problem: name + ' could not be reached.', fix: 'Check your internet connection. If it works elsewhere, a firewall may block Scold.' }],
  ['network', /ENOTFOUND|EAI_AGAIN|network|offline|ENETUNREACH|ECONNRESET|could not reach/i, name => ({ problem: name + ' could not be reached.', fix: 'Check your internet connection, then try again.' })],
  ['slow', /timed? ?out|too long|deadline|abort/i, (name, provider) => ({ problem: name + ' did not answer in time.', fix: provider === 'local' ? 'The first answer is slow while the model loads. Try once more, or choose a smaller model.' : 'Try again in a minute, or choose a lighter model.' })],
  ['busy', /\b5\d\d\b|capacity|overloaded|unavailable/i, name => ({ problem: name + ' is having trouble right now.', fix: 'Your key is fine. Try again in a few minutes, or turn on automatic switching.' })]
];
function explainConnection(error, provider = '') {
  const text = String(error?.message || error || ''), name = names[provider] || 'the service', capital = name[0].toUpperCase() + name.slice(1);
  const found = rules.find(rule => rule[1].test(text));
  if (!found) return { kind: 'unknown', problem: text.slice(0, 240) || 'The connection failed.', fix: '' };
  return { kind: found[0], ...found[2](['credit', 'proxy'].includes(found[0]) ? name : capital, provider) };
}
module.exports = { explainConnection };
