// Browser microphone capture is used only after the user selects Gemini, Groq or local Whisper.
// Local Whisper servers read WAV, so convert the recording to 16 kHz mono first.
function encodeWav(samples, rate) {
  const view = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const text = (offset, value) => { for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i)); };
  text(0, 'RIFF'); view.setUint32(4, 36 + samples.length * 2, true); text(8, 'WAVEfmt '); view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); view.setUint16(22, 1, true); view.setUint32(24, rate, true); view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true); view.setUint16(34, 16, true); text(36, 'data'); view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const value = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(44 + i * 2, value < 0 ? value * 32768 : value * 32767, true);
  }
  return view.buffer;
}
// Say what to do, in words, when the microphone cannot be opened.
function microphoneProblem(error) {
  if (error?.name === 'NotAllowedError') return 'Windows is blocking the microphone. Open Windows Settings > Privacy & security > Microphone and allow desktop apps.';
  if (error?.name === 'NotFoundError') return 'No microphone was found. Connect one and try again.';
  if (error?.name === 'NotReadableError') return 'Another app is using the microphone, or its driver stopped. Close other apps that use it and try again.';
  return error?.message || 'The microphone could not be opened.';
}
async function openMicrophone({ autoGainControl = true } = {}) {
  const audio = { echoCancellation: true, noiseSuppression: true, autoGainControl };
  let device = '';
  try { device = localStorage.getItem('scold-microphone') || ''; } catch {}
  try { return await navigator.mediaDevices.getUserMedia({ audio: device ? { ...audio, deviceId: { exact: device } } : audio, video: false }); }
  catch (error) {
    // The chosen microphone may be unplugged. Use the Windows default until it returns.
    if (!device || !['OverconstrainedError', 'NotFoundError'].includes(error?.name)) throw error;
    return navigator.mediaDevices.getUserMedia({ audio, video: false });
  }
}
// Streams 32 ms pieces of 16 kHz sound from the audio thread.
async function captureMicrophone(onFrame) {
  let stream;
  try { stream = await openMicrophone(); } catch (error) { throw new Error(microphoneProblem(error)); }
  const context = new AudioContext({ sampleRate: ScoldVoiceSegments.RATE });
  const close = () => { stream.getTracks().forEach(track => { track.onended = null; track.stop(); }); void context.close().catch(() => {}); };
  try {
    await context.audioWorklet.addModule('../voice/voice-worklet.js');
    const node = new AudioWorkletNode(context, 'scold-capture'), mute = context.createGain();
    mute.gain.value = 0;
    context.createMediaStreamSource(stream).connect(node).connect(mute).connect(context.destination);
    node.port.onmessage = event => onFrame(event.data);
    await context.resume();
  } catch (error) { close(); throw error; }
  return { stream, close, label: stream.getAudioTracks()[0]?.label || 'the default microphone' };
}
const voiceProblem = error => String(error?.message || 'Voice transcription failed.').replace(/^Error invoking remote method '[^']*': (?:Error: )?/, '');
const onlineVoiceSessions = new Map();
function stopSelectedVoice(id) {
  const session = onlineVoiceSessions.get(id);
  if (!session) return window.fluffy.stopVoice(id);
  onlineVoiceSessions.delete(id);
  session.stopped = true;
  session.capture?.close(); session.dropEarly?.();
  void window.fluffy.cancelVoiceTranscription(id).catch(() => {});
  return Promise.resolve(true);
}
function startSelectedVoice(options) {
  const engine = speechEngine();
  if (['gemini', 'groq', 'whisper-local'].includes(engine)) return startGroqVoice({ ...options, engine });
  if (engine === 'openai-live' && !/Windows/i.test(navigator.userAgent)) return Promise.reject(new Error('Dictation needs Gemini, Groq or local Whisper here. Live voice is for conversation.'));
  return window.fluffy.startVoice(options);
}
async function startGroqVoice({ id, language, engine = 'groq' }) {
  const local = engine === 'whisper-local';
  const emit = event => {
    if (id.startsWith('conversation-')) receiveConversationVoice({ ...event, id });
    else receiveLocalVoice({ ...event, id });
  };
  const session = { stopped: false, queue: Promise.resolve(), pending: 0, failures: 0 };
  onlineVoiceSessions.set(id, session);
  const segments = ScoldVoiceSegments.createSegmenter();
  session.talking = () => segments.talking;
  // The speakers reach the microphone, so ignore it while Scold talks unless the
  // person talks over the reply.
  let ownUntil = 0;
  function hearingItself(now) {
    const talk = id.startsWith('conversation-') && typeof conversationVoice !== 'undefined' ? conversationVoice : null;
    if (!talk || talk.heldSpeech || now - (talk.bargedAt || 0) < 5000) { ownUntil = 0; return false; }
    if (typeof speechPlaying === 'function' && speechPlaying()) ownUntil = now + 350;
    return now < ownUntil;
  }
  // Words are worked out from the first short pause on. If nothing more is said, that answer is used
  // and the usual wait is gone. If the person goes on, it shows what they want so far.
  let early = null, earlyCount = 0, earlyPhrases = 0, earlyRest = 0; const wasted = [];
  const dropEarly = session.dropEarly = () => {
    if (!early) return;
    if (!early.settled) void window.fluffy.cancelVoiceTranscription(early.id).catch(() => {});
    early = null;
  };
  // Free keys allow few requests a minute, so guesses that come to nothing are limited.
  function mayGuess(now = Date.now()) {
    while (wasted.length && now - wasted[0] > 60000) wasted.shift();
    return !session.pending && now >= earlyRest && (local || wasted.length < 5);
  }
  // Only for starting a step early, so it is skipped when no step could start.
  function peekAt(peek) {
    if (!id.startsWith('conversation-') || !mayGuess() || typeof mayStartEarly !== 'function' || !mayStartEarly()) return;
    wasted.push(Date.now());
    const talk = conversationVoice, phrases = earlyPhrases, peekId = id + '-early-' + ++earlyCount;
    window.fluffy.transcribeVoice(encodeWav(peek.samples, ScoldVoiceSegments.RATE), language || 'auto', peekId, engine)
      .then(result => { if (!session.stopped && conversationVoice === talk && phrases === earlyPhrases && result?.text) emit({ type: 'partial', ...result, steady: true }); }, () => { earlyRest = Date.now() + 60000; });
  }
  function hearEarly(pause) {
    if (!mayGuess()) return;
    dropEarly();
    const mine = early = { id: id + '-early-' + ++earlyCount, settled: false };
    mine.answer = window.fluffy.transcribeVoice(encodeWav(pause.samples, ScoldVoiceSegments.RATE), language || 'auto', mine.id, engine)
      .then(result => ({ result }), () => { if (early === mine) earlyRest = Date.now() + 60000; return {}; }).finally(() => { mine.settled = true; });
    void mine.answer.then(({ result }) => { if (early === mine && !session.stopped && result?.text) emit({ type: 'partial', ...result, paused: true }); });
  }
  function transcribe(phrase) {
    earlyPhrases++;
    const ready = phrase.same && early ? early.answer : null;
    if (ready) early = null;
    else if (early) { wasted.push(Date.now()); dropEarly(); }
    if (session.pending >= 3) {
      emit({ type: 'notice', message: 'transcription is slow, so the last phrase was missed. Please say it again.' });
      return;
    }
    const spokeUntil = Date.now() - phrase.quietMs;
    session.pending++;
    emit({ type: 'notice', message: 'working out what you said…' });
    session.queue = session.queue.then(async () => {
      if (session.stopped) return;
      const result = (ready && (await ready).result) || await window.fluffy.transcribeVoice(encodeWav(phrase.samples, ScoldVoiceSegments.RATE), language || 'auto', id, engine);
      session.failures = 0;
      if (session.stopped) return;
      if (result.text) emit({ type: 'final', ...result, quietMs: Date.now() - spokeUntil });
      else emit({ type: 'notice', message: 'no clear words in that. Please say it again.' });
    }).catch(error => {
      if (session.stopped) return;
      const message = voiceProblem(error);
      // One dropped request should not end the conversation. A wrong key or missing server should.
      if (++session.failures < 3 && !/API key|No Whisper server|setting/i.test(message)) { emit({ type: 'notice', message: 'not transcribed: ' + message }); return; }
      emit({ type: 'error', message });
      void stopSelectedVoice(id);
    }).finally(() => { session.pending--; });
  }
  let frames = 0, sound = false;
  try {
    const capture = await captureMicrophone(frame => {
      if (session.stopped) return;
      const ignore = hearingItself(Date.now()), result = segments.feed(frame, ignore);
      // A working microphone always carries a little noise. Exact silence means muted or the wrong device.
      if (!sound && result.level > 0.00003) { sound = true; if (frames > 95) emit({ type: 'notice', message: 'speak or type at any time' }); }
      if (!sound && ++frames === 95) emit({ type: 'notice', message: 'no sound from “' + capture.label + '”. Unmute it, or choose another in More voice options.' });
      session.level = ignore ? 0 : result.level;
      if (result.started) { window.fluffy.warmModel?.(); emit({ type: 'notice', message: 'hearing you…' }); }
      if (result.peek) peekAt(result.peek);
      if (result.pause) hearEarly(result.pause);
      if (result.phrase) transcribe(result.phrase);
      else if (result.phrase === null) emit({ type: 'notice', message: 'speak or type at any time' });
    });
    if (session.stopped) { capture.close(); return; }
    session.capture = capture;
    capture.stream.getAudioTracks().forEach(track => { track.onended = () => {
      if (!session.stopped) { emit({ type: 'error', message: 'Microphone disconnected.' }); void stopSelectedVoice(id); }
    }; });
    emit({ type: 'ready', text: local ? 'Local Whisper' : engine === 'gemini' ? 'Gemini' : 'Groq multilingual' });
  } catch (error) {
    if (!session.stopped) { await stopSelectedVoice(id); throw error; }
  }
}
if (typeof window !== 'undefined') window.fluffy?.onVoiceShutdown?.(() => {
  if (typeof stopActiveDictation === 'function') stopActiveDictation();
  if (typeof stopVoiceConversation === 'function') stopVoiceConversation();
});
