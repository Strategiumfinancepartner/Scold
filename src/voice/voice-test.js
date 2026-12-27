// Checks each step between the microphone and the words, and names the one that fails.
async function listMicrophones() {
  const select = document.querySelector('#voice-microphone');
  if (!select || !navigator.mediaDevices?.enumerateDevices) return;
  const devices = (await navigator.mediaDevices.enumerateDevices()).filter(item => item.kind === 'audioinput' && !['default', 'communications', ''].includes(item.deviceId));
  let saved = '';
  try { saved = localStorage.getItem('scold-microphone') || ''; } catch {}
  select.replaceChildren(new Option('Windows default', ''), ...devices.map((item, index) => new Option(item.label || 'Microphone ' + (index + 1), item.deviceId)));
  select.value = devices.some(item => item.deviceId === saved) ? saved : '';
}
let voiceTesting = false;
async function testMicrophone() {
  if (voiceTesting) return;
  voiceTesting = true;
  const list = document.querySelector('#voice-test-results'), button = document.querySelector('#voice-test'), engine = await refreshSpeechEngine();
  const add = (state, text) => { const item = document.createElement('li'); item.dataset.state = state; item.textContent = text; list.append(item); return item; };
  if (typeof stopVoiceConversation === 'function') stopVoiceConversation();
  stopActiveDictation(); list.replaceChildren(); button.disabled = true;
  const version = navigator.userAgent.match(/scold\S*?\/([\d.]+)/i)?.[1];
  add('ok', 'Scold ' + (version || 'version unknown') + ' · recognition: ' + engine);
  const segments = ScoldVoiceSegments.createSegmenter(), live = add('optional', 'Opening the microphone…');
  let peak = 0, phrase = null, capture = null, shown = 0;
  try {
    capture = await captureMicrophone(frame => {
      const result = segments.feed(frame);
      peak = Math.max(peak, result.level); phrase ||= result.phrase || null;
      if (Date.now() - shown > 100) { shown = Date.now(); live.textContent = 'Say a sentence now ' + '▮'.repeat(Math.min(12, Math.round(Math.sqrt(result.level) * 30))); }
    });
    for (const end = Date.now() + 8000; Date.now() < end && !phrase;) await new Promise(resolve => setTimeout(resolve, 100));
    capture.close(); live.remove(); void listMicrophones();
    add(peak > 0.00003 ? 'ok' : 'fix', peak > 0.00003 ? 'Microphone: ' + capture.label + (peak < 0.01 ? ' (quiet, so Scold will boost it)' : '')
      : 'No sound at all from “' + capture.label + '”. Unmute it, or choose another microphone in More voice options.');
    if (peak <= 0.00003) return;
    if (!phrase) return void add('fix', 'Sound arrived, but no speech was found in it. Speak closer, or choose another microphone in More voice options.');
    add('ok', 'Your speech was detected (' + (phrase.samples.length / ScoldVoiceSegments.RATE).toFixed(1) + ' s).');
    if (!['gemini', 'groq', 'whisper-local'].includes(engine))
      return void add('optional', engine === 'windows' ? 'Windows recognition listens separately and often gets words wrong. Save a Groq or Gemini key and choose Automatic in More voice options for better results.' : 'OpenAI Live listens separately. Start voice to try it.');
    const started = Date.now(), waiting = add('optional', 'Sending it to ' + engine + '…');
    try {
      const result = await window.fluffy.transcribeVoice(encodeWav(phrase.samples, ScoldVoiceSegments.RATE), speechLanguage(), 'test-' + started, engine);
      add(result.text ? 'ok' : 'fix', result.text ? engine + ' heard: “' + result.text + '” (' + ((Date.now() - started) / 1000).toFixed(1) + ' s)' : engine + ' answered, but heard no words.');
    } catch (error) { add('fix', 'Transcription failed: ' + voiceProblem(error)); }
    waiting.remove();
  } catch (error) { live.remove(); capture?.close(); add('fix', voiceProblem(error)); }
  finally { voiceTesting = false; button.disabled = false; }
}
if (typeof document !== 'undefined' && document.querySelector('#voice-test')) {
  document.querySelector('#voice-test').onclick = () => void testMicrophone();
  document.querySelector('#voice-microphone').addEventListener('change', event => { try { localStorage.setItem('scold-microphone', event.target.value); } catch {} });
  navigator.mediaDevices?.addEventListener?.('devicechange', () => void listMicrophones().catch(() => {}));
  void listMicrophones().catch(() => {});
}
