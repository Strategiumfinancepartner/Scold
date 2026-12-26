'use strict';
// Connects the meeting assistant to Scold's settings, voices, notes and window.
const { providerDestination, modelFetch, presets } = require('./model-client');
const { createMeetingAssistant } = require('./meeting-assistant');
const { createMeetingWindow } = require('./meeting-window');
const { draftMeetingNote, normalizeMeetingNote } = require('./meeting-notes');
const { createTranscriber, withEachKey } = require('./groq-transcription');
const CHUNK = 22000;
function wavHeader(bytes, rate) {
  const head = Buffer.alloc(44);
  head.write('RIFF', 0); head.writeUInt32LE(36 + bytes, 4); head.write('WAVEfmt ', 8); head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22);
  head.writeUInt32LE(rate, 24); head.writeUInt32LE(rate * 2, 28); head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34); head.write('data', 36); head.writeUInt32LE(bytes, 40);
  return head;
}
const speechModels = ['gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts'];
async function geminiSpeech(text, key, request = modelFetch) {
  let failure;
  for (const model of speechModels) {
    const response = await request(presets.gemini.base + '/models/' + model + ':generateContent', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, signal: AbortSignal.timeout(12000),
      body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text }] }], generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } } } } }) });
    const data = await response.json().catch(() => ({})), sound = data.candidates?.[0]?.content?.parts?.find(part => part.inlineData)?.inlineData;
    if (response.ok && sound?.data) {
      const pcm = Buffer.from(sound.data, 'base64');
      return pcm.subarray(0, 4).toString('latin1') === 'RIFF' ? pcm : Buffer.concat([wavHeader(pcm.length, Number(String(sound.mimeType).match(/rate=(\d+)/)?.[1]) || 24000), pcm]);
    }
    failure = Object.assign(new Error('Gemini speech failed (HTTP ' + response.status + ').'), { nextKey: [401, 403, 429].includes(response.status) });
  }
  throw failure;
}
// The Windows voice answers at once and for free. It cannot pronounce other scripts,
// so those use Gemini's voice, which also stands in where there is no Windows voice.
function createSpeech({ keys, windowsVoice, request }) {
  return async text => {
    const online = () => withEachKey(keys, 'gemini', key => geminiSpeech(text, key, request)), can = keys.configured?.('gemini');
    if (can && /[^\u0000-\u024f\u2000-\u206f\u20a0-\u20cf]/.test(text)) { try { return await online(); } catch {} }
    try { return await windowsVoice(text); } catch (error) { if (!can) throw error; return online(); }
  };
}
// Long meetings are summarised in parts and put together without another request.
async function writeNotes({ settings, key, title, transcript, passOn = [], request }) {
  const parts = []; let rest = transcript;
  while (rest.length > CHUNK) { const cut = rest.lastIndexOf('\n', CHUNK), at = cut > CHUNK / 2 ? cut : CHUNK; parts.push(rest.slice(0, at)); rest = rest.slice(at).trim(); }
  parts.push(rest);
  const drafts = [];
  for (const part of parts) drafts.push(await draftMeetingNote(settings, key, { title, transcript: part, provider: providerDestination(settings), consent: true }, undefined, request));
  const questions = passOn.length ? 'Waiting for your answer:\n' + passOn.map(item => '- ' + item).join('\n') + '\n\n' : '';
  return normalizeMeetingNote({ title, summary: drafts.map(note => note.summary).join('\n\n'), decisions: drafts.flatMap(note => note.decisions), actions: drafts.flatMap(note => note.actions),
    followUp: questions + drafts.map(note => note.followUp).filter(Boolean).join('\n\n'), source: 'manual' });
}
function registerMeetingAssistant(ipcMain, { keys, readSettings, modelKey, agentState, joinTarget, findBrowser, userDataPath, windowsVoice, send, windowOptions = {}, request }) {
  const saved = () => agentState.data.preferences.meetingAssistant || {};
  const transcriber = createTranscriber(keys, request);
  const window = createMeetingWindow({ userDataPath, findBrowser, ...windowOptions });
  const model = async () => { const settings = readSettings(); return { settings, key: await modelKey(settings) }; };
  // Named to the user before the first meeting. Changing a service asks again.
  const destination = () => {
    const hears = { gemini: 'Google Gemini', groq: 'Groq' }[transcriber.service()] || '';
    return { hears, thinks: providerDestination(readSettings()), ready: !!hears, id: hears + '|' + providerDestination(readSettings()) };
  };
  const assistant = createMeetingAssistant({ openPage: options => window.open(options), transcribe: transcriber.transcribe, speech: createSpeech({ keys, windowsVoice, request }), model,
    makeNotes: async note => { const { settings, key } = await model(); return agentState.put('meetingNotes', await writeNotes({ settings, key, ...note }), 100); },
    onUpdate: value => send('fluffy:meeting-assistant', value) });
  const setup = () => ({ user: saved().user || '', others: saved().others || '', brief: saved().brief || '', agreed: saved().agreed === destination().id, destination: destination(), session: assistant.status() });
  const handlers = {
    setup,
    status: () => assistant.status(),
    'sign-in': account => window.signIn(account),
    async join(values = {}) {
      const target = values.meetingId ? joinTarget(values.meetingId) : null;
      if (values.meetingId && !target) throw new Error('This meeting is not in its join window. Refresh the calendar and try again.');
      if (!destination().ready) throw new Error('Add a Gemini or Groq key in Settings first. Scold needs one to hear a meeting.');
      const result = await assistant.join({ link: target?.joinUrl || values.link, user: values.user, others: values.others, brief: values.brief, title: values.title, consent: values.consent });
      agentState.data.preferences.meetingAssistant = { user: String(values.user).trim().slice(0, 60), others: String(values.others || '').slice(0, 300), brief: String(values.brief || '').slice(0, 6000), agreed: destination().id };
      agentState.save();
      return result;
    },
    leave: () => assistant.leave(), mute: on => assistant.mute(on), say: text => assistant.say(text)
  };
  for (const [name, run] of Object.entries(handlers)) ipcMain.handle('fluffy:meeting-assistant:' + name, (_event, value) => run(value));
  return { handlers, active: () => !['idle', 'ended', 'failed'].includes(assistant.status().state), stop: () => { void assistant.leave().catch(() => {}); window.stop(); } };
}
module.exports = { registerMeetingAssistant, createSpeech, geminiSpeech, writeNotes };
