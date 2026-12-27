// Continuous local speech recognition. Interim plans are read-only and are
// reused only when the final utterance matches the text that was planned.
let conversationVoice = null;
let queuedVoiceDirection = '';
let queuedVoiceCheckpoint = null;
let spokenVoiceText = '';
let spokenVoiceGeneration = 0;
let lastVoiceProgress = 0;
let spokenHistory = [];
let voiceListenerInstalled = false;
const voiceTextKey = text => String(text || '').toLowerCase().replace(/[\s.,!?]+/g, ' ').trim();
function isVoiceStopCommand(text) {
  return /^(?:(?:please )?(?:stop|cancel|pause)(?: (?:the |this )?task| working| now)?(?: please)?|رک جاؤ|روک دو|بند کرو|رکیں|रुको|रुक जाओ|बंद करो|काम रोको)$/.test(voiceTextKey(text));
}
function voiceConversationActive() { return !!conversationVoice; }
function trackSpokenText(utterance) {
  if (typeof expectSpeech === 'function') expectSpeech(utterance.text);
  const generation = ++spokenVoiceGeneration;
  spokenVoiceText = voiceTextKey(utterance.text);
  const entry = { text: utterance.text, endedAt: null };
  spokenHistory = [...spokenHistory, entry].slice(-12);
  utterance.onstart = () => {
    utterance.__scoldSpeechGeneration = ++spokenVoiceGeneration;
    spokenVoiceText = voiceTextKey(utterance.text);
  };
  utterance.onend = utterance.onerror = () => { entry.endedAt ??= Date.now(); setTimeout(() => {
    const activeGeneration = utterance.__scoldSpeechGeneration || generation;
    if (activeGeneration === spokenVoiceGeneration) spokenVoiceText = '';
  }, 600); };
}
// What Scold was saying when this speech reached the microphone. Online
// recognition answers later, so it reports how long ago the speech ended.
function spokenAround(event) {
  const speaking = nativeSpeaking || !!window.speechSynthesis?.speaking;
  const timed = Number.isFinite(event.quietMs), heardAt = Date.now() - (timed ? event.quietMs : 0);
  return spokenHistory.filter(entry => entry.endedAt === null ? speaking : heardAt <= entry.endedAt + (timed ? 700 : 1500));
}
function ownVoice(event, text) {
  const spoken = spokenAround(event);
  if (!spoken.length || globalThis.ScoldVoiceTurns?.approvalAnswer(text)) return false;
  if (spoken.some(entry => globalThis.ScoldVoiceTurns?.soundsLike(text, entry.text))) return true;
  // Unclear words heard over Scold's own voice are not worth a question.
  return event.type === 'final' && !conversationVoice?.heldSpeech && event.confidence < 0.72;
}
function voiceProgress(text) {
  if (!conversationVoice || nativeSpeaking || window.speechSynthesis?.speaking || Date.now() - lastVoiceProgress < 15000) return;
  lastVoiceProgress = Date.now();
  speakAgentReply(String(text).slice(0, 160), true);
}
// A short spoken sign of life when a request takes longer than a natural pause.
function acknowledgeSoon(session) {
  clearTimeout(session.ackTimer);
  session.ackTimer = setTimeout(() => {
    if (conversationVoice !== session || !(isSubmittingTask || activeAgentRun || activeScreenTask)) return;
    if (nativeSpeaking || window.speechSynthesis?.speaking || activeAgentRun?.voiceApproval) return;
    lastVoiceProgress = Date.now();
    speakAgentReply('On it.', true);
  }, 1200);
}
function cancelVoicePreview(session) {
  clearTimeout(session.previewTimer);
  if (session.previewId) window.fluffy.cancelAgentTask(session.previewId);
  session.previewId = ''; session.preview = null;
}
function stopVoiceConversation(reason = '') {
  const session = conversationVoice;
  if (!session) return;
  conversationVoice = null;
  session.ended = true; session.stopBargeIn?.();
  if (typeof dropHeldSpeech === 'function') dropHeldSpeech(session);
  settleEarlyStep(session, ''); clearTimeout(session.finalTimer); cancelVoicePreview(session);
  (typeof stopSelectedVoice === 'function' ? stopSelectedVoice(session.id) : window.fluffy.stopVoice(session.id)).catch(() => {});
  if (typeof cancelStreamingAgentReply === 'function') cancelStreamingAgentReply();
  else window.speechSynthesis?.cancel();
  const button = document.querySelector('#voice-conversation');
  document.querySelector('#mic')?.setAttribute('aria-pressed', 'false');
  document.querySelector('#mic')?.classList.remove('listening');
  const status = document.querySelector('#voice-conversation-status');
  if (button) { button.textContent = 'Start voice conversation'; button.setAttribute('aria-pressed', 'false'); }
  // Keep the reason on screen when voice stops by itself.
  if (status) { status.hidden = !reason; status.textContent = reason; }
}
// Starts the first step while the person is still talking, if that step can be undone.
function mayStartEarly() {
  return !!globalThis.ScoldEarly && !!window.fluffy.earlyStart && document.querySelector('#voice-early')?.checked !== false && $('#task-mode').value === 'act' &&
    globalThis.scoldInMeeting !== true && !isSubmittingTask && !activeAgentRun && !activeScreenTask;
}
function hearEarlyStep(session, text, { paused = false, steady: complete = false, confidence } = {}) {
  const early = globalThis.ScoldEarly;
  if (!early || !window.fluffy.earlyStart) return;
  if (session.early) {
    const wanted = early.stillWanted(session.early.step, text);
    // One odd guess of the recogniser is not a change of mind.
    if (wanted) session.earlyDoubt = 0;
    else if (paused || (session.earlyDoubt = (session.earlyDoubt || 0) + 1) >= 2) takeBackEarlyStep(session);
  }
  if (session.early || (session.earlyTries || 0) >= 3 || confidence < 0.55 || !mayStartEarly()) return;
  let step = early.readEarly(text, { paused });
  // With the invisible browser there is nothing to show early.
  if (step?.kind === 'web' && document.querySelector('#background-browser')?.checked === true) step = null;
  const key = step ? step.kind + ':' + step.name.toLowerCase() : '';
  // Words that are still being recognised can change, so they must be heard the same way twice.
  const steady = paused || complete || session.earlyKey === key;
  session.earlyKey = key;
  if (!step || !steady) return;
  session.earlyTries = (session.earlyTries || 0) + 1;
  const mine = session.early = { step, name: '' };
  void window.fluffy.stepAside?.()?.catch?.(() => {});
  mine.done = Promise.resolve(window.fluffy.earlyStart(step)).then(started => {
    if (started) mine.name = started.name;
    else if (session.early === mine) session.early = null;
    return started;
  }, () => { if (session.early === mine) session.early = null; return null; });
  clearTimeout(session.earlyTimer);
  session.earlyTimer = setTimeout(() => { if (session.early === mine) takeBackEarlyStep(session); }, 20000);
}
function takeBackEarlyStep(session) {
  const mine = session.early;
  clearTimeout(session.earlyTimer); session.early = null; session.earlyKey = ''; session.earlyDoubt = 0;
  if (!mine) return;
  void mine.done.then(started => started && window.fluffy.earlyBack(started.id)).then(result => {
    if (result?.closed && conversationVoice === session && !isSubmittingTask && !activeAgentRun && !activeScreenTask) $('#voice-conversation-status').textContent = 'Listening · Closed ' + result.name + ' again';
  }).catch(() => {});
}
// The sentence is complete: the started step now belongs to the task, or is taken back.
function settleEarlyStep(session, request) {
  if (session.early && !globalThis.ScoldEarly.stillWanted(session.early.step, request)) takeBackEarlyStep(session);
  clearTimeout(session.earlyTimer); session.early = null; session.earlyKey = ''; session.earlyTries = 0;
}
function prepareVoicePreview(session, text, delay = 700) {
  const key = voiceTextKey(text);
  // Preserve an in-flight preview when the final transcript has the same text.
  if (session.preview?.key === key) return;
  cancelVoicePreview(session);
  // Commands Scold runs by itself need no plan.
  if (globalThis.ScoldLocalCommands?.parseInstantCommand?.(text, { previous: typeof lastInstantCommand === 'undefined' ? null : lastInstantCommand })) return;
  if (key.length < 12 || isSubmittingTask || activeAgentRun || activeScreenTask || typeof pendingOfficeContext !== 'undefined' && pendingOfficeContext) return;
  session.previewTimer = setTimeout(() => {
    if (conversationVoice !== session) return;
    const id = 'voice-preview-' + Date.now() + '-' + Math.random().toString(36).slice(2);
    session.previewId = id;
    const history = $$('#agent-thread > [data-role]').slice(-12).map(node => ({ role: node.dataset.role, content: messageText(node) }));
    const promise = Promise.resolve().then(() => window.fluffy.planTask({ taskId: id, prompt: text, history,
      workspaceContext: getActiveSpaceContext(), workMethod: $('#task-method').value,
      taskMode: $('#task-mode').value, selectedDesktopTarget: $('#screen-window-select').value || '' }));
    promise.cancel = () => window.fluffy.cancelAgentTask(id);
    promise.catch(() => {});
    session.preview = { key, promise };
  }, delay);
}
function routeVoiceDirection(text) {
  const direction = String(text || '').trim();
  if (!direction) return false;
  // Pause, undo, skip and "let me do it" act at once and keep the task.
  const order = globalThis.ScoldSteering?.readOrder(direction) || { kind: 'direction', direction };
  if (activeScreenTask && !['stop', 'direction'].includes(order.kind)) return steerScreenTask(activeScreenTask, order);
  if (!activeScreenTask && (activeAgentRun || isSubmittingTask) && order.kind === 'resume') { toast('Scold is already working on it.'); return true; }
  if (order.kind === 'stop' || !activeScreenTask && ['pause', 'takeover'].includes(order.kind) && (activeAgentRun || isSubmittingTask) || isVoiceStopCommand(direction)) {
    queuedVoiceDirection = ''; queuedVoiceCheckpoint = null;
    if (isSubmittingTask && !activeAgentRun && !activeScreenTask) submissionCancelled = true;
    stopAgentRun();
    stopScreenTaskOnNavigation('Task stopped by your request.');
    return true;
  }
  if (activeScreenTask) {
    return steerScreenTask(activeScreenTask, order);
  }
  if (activeAgentRun || isSubmittingTask) {
    const said = order.direction || direction;
    const original = queuedVoiceDirection || activeAgentRun?.prompt || (isSubmittingTask ? submittingPrompt : '');
    queuedVoiceDirection = (original ? original + '\nNew direction: ' : '') + said +
      (original ? '\nContinue from the current state. Do not repeat completed actions. Verify any interrupted step before acting.' : '');
    queuedVoiceDirection = queuedVoiceDirection.slice(0, 16000);
    if (isSubmittingTask && !activeAgentRun) submissionCancelled = true;
    const hadActiveRun = !!activeAgentRun;
    if (hadActiveRun) activeAgentRun.redirectRequested = true;
    const checkpoint = stopAgentRun();
    if (hadActiveRun) queuedVoiceCheckpoint = checkpoint
      ? { ...checkpoint, prompt: queuedVoiceDirection } : null;
    else if (queuedVoiceCheckpoint) queuedVoiceCheckpoint = { ...queuedVoiceCheckpoint, prompt: queuedVoiceDirection };
    return true;
  }
  return false;
}
function drainVoiceDirection() {
  if (!queuedVoiceDirection || isSubmittingTask || activeAgentRun || activeScreenTask) return;
  const next = queuedVoiceDirection, checkpoint = queuedVoiceCheckpoint;
  queuedVoiceDirection = ''; queuedVoiceCheckpoint = null;
  setTimeout(() => { void sendTask(next, null, checkpoint); }, 0);
}
function receiveConversationVoice(event) {
  const session = conversationVoice;
  if (!session || event.id !== session.id) return;
  const status = $('#voice-conversation-status');
  if (event.type === 'ready') {
    status.textContent = 'Listening · speak or type at any time';
    return;
  }
  if (event.type === 'recovering') {
    clearTimeout(session.finalTimer); cancelVoicePreview(session); session.parts = [];
    status.textContent = 'Reconnecting microphone · attempt ' + event.attempt + ' of 3';
    return;
  }
  if (event.type === 'notice') { status.textContent = 'Listening · ' + event.message; return; }
  if (event.type === 'error' || event.type === 'ended') {
    const reason = event.message || 'Voice recognition stopped.';
    stopVoiceConversation('Voice stopped · ' + reason);
    if (event.type === 'error') toast(reason);
    return;
  }
  if (!['partial', 'final'].includes(event.type)) return;
  let text = String(event.text || '').trim(), key = voiceTextKey(text);
  // A stop must remain available even when the spoken reply contains that word.
  // Matching echoes are otherwise ignored to avoid feeding speech back to the agent.
  const stoppingActiveTask = isVoiceStopCommand(text) && (activeAgentRun || activeScreenTask || isSubmittingTask);
  if (!key || (!stoppingActiveTask && spokenVoiceText && (spokenVoiceText.includes(key) || key.includes(spokenVoiceText)))) return;
  // Windows recognition listens to the speakers too. Once talking over Scold can be
  // measured, anything else heard while it speaks is its own voice.
  if (!stoppingActiveTask && session.stopBargeIn && !Number.isFinite(event.quietMs) && !session.heldSpeech &&
    Date.now() - (session.bargedAt || 0) > 5000 && (nativeSpeaking || window.speechSynthesis?.speaking)) return;
  if (!stoppingActiveTask && ownVoice(event, text)) return;
  if (!stoppingActiveTask && document.querySelector('#voice-wake')?.checked) {
    // Background talk must not start, redirect or question anything.
    const busy = activeAgentRun || activeScreenTask || isSubmittingTask;
    const command = globalThis.ScoldVoiceTurns?.wakeCommand(text);
    if (command != null) {
      if (event.type === 'partial') { status.textContent = 'Listening · ' + text; if (command) hearEarlyStep(session, command, event); return; }
      session.awakeUntil = Date.now() + 20000;
      if (!command) { status.textContent = 'Listening · go ahead'; return; }
      text = command; key = voiceTextKey(text);
    } else {
      const answering = activeAgentRun?.voiceApproval && globalThis.ScoldVoiceTurns?.approvalAnswer(text);
      if (!answering && !session.parts.length && Date.now() > (session.awakeUntil || 0)) {
        status.textContent = busy ? 'Working · say “Hey Scold” to redirect, or “stop”' : 'Say “Hey Scold” to start'; return;
      }
    }
  }
  // Speech runs without a button. Only unclear words, or a doubtful request that
  // could send, delete or pay, get a spoken question first.
  if (session.confirming && event.type === 'final') {
    const request = session.confirming, reply = globalThis.ScoldVoiceTurns?.approvalAnswer(text);
    session.confirming = '';
    if (reply) {
      status.textContent = 'Listening · speak or type at any time';
      settleEarlyStep(session, reply === 'yes' ? request : '');
      if (reply === 'yes' && !routeVoiceDirection(request)) { void sendTask(request); acknowledgeSoon(session); }
      return;
    }
  }
  if (event.type === 'final' && !stoppingActiveTask) {
    const doubt = globalThis.ScoldVoiceTurns?.speechDoubt(text, event.confidence, globalThis.ScoldActionRisk?.goalRisk(text));
    const answering = typeof activeAgentRun !== 'undefined' && activeAgentRun?.voiceApproval;
    if (doubt && !(answering && globalThis.ScoldVoiceTurns.approvalAnswer(text))) {
      clearTimeout(session.finalTimer); cancelVoicePreview(session);
      if (doubt === 'unclear') { settleEarlyStep(session, ''); status.textContent = 'Listening · I did not catch that. Please say it again.'; return; }
      session.confirming = [...session.parts, text].join(' '); session.parts = [];
      status.textContent = 'Did you say “' + session.confirming + '”? Say yes or no.';
      speakAgentReply('Did you say: ' + session.confirming + '?', true);
      return;
    }
  }
  // A clear yes or no answers a waiting question instead of redirecting the task.
  const approval = typeof activeAgentRun !== 'undefined' && activeAgentRun?.voiceApproval;
  if (approval && event.type === 'final') {
    const reply = globalThis.ScoldVoiceTurns?.approvalAnswer(text);
    if (reply) {
      clearTimeout(session.finalTimer); cancelVoicePreview(session); session.parts = [];
      if (reply === 'yes' && !approval.allowed) status.textContent = 'Use the button in Scold to approve a payment';
      else { status.textContent = reply === 'yes' ? 'Listening · Approved' : 'Listening · Declined'; approval.answer(reply === 'yes'); }
      return;
    }
  }
  // "Um", "okay" and "thanks" are not requests, even while a task runs.
  if (!session.parts.length && event.type === 'final' && globalThis.ScoldVoiceTurns?.isFiller(text)) { clearTimeout(session.finalTimer); return; }
  // Repeated partial stop recognition is enough to stop safely. A single
  // partial can still change as the recognizer finishes the utterance.
  if (event.type === 'partial') {
    const repeatedStop = session.lastPartialStop === key && isVoiceStopCommand(text);
    session.lastPartialStop = isVoiceStopCommand(text) ? key : '';
    if (repeatedStop) {
      clearTimeout(session.finalTimer); cancelVoicePreview(session); session.parts = [];
      routeVoiceDirection(text); return;
    }
  } else session.lastPartialStop = '';
  if (nativeSpeaking || window.speechSynthesis?.speaking) {
    // A stable partial can interrupt speech before the final transcript arrives.
    // Task directions still wait for the final transcript.
    const stable = event.type === 'final' || session.heldSpeech || isVoiceStopCommand(text) ||
      (key.length >= 4 && session.lastBargeIn === key);
    session.lastBargeIn = key;
    if (stable) { if (typeof dropHeldSpeech === 'function') dropHeldSpeech(session); window.speechSynthesis?.cancel(); stopNativeSpeech(); status.textContent = 'Listening · Speech interrupted'; }
  } else session.lastBargeIn = '';
  // A final stop command should interrupt work without waiting for the normal
  // sentence-completion delay. Partial recognition can still change.
  if (event.type === 'final' && isVoiceStopCommand(text)) {
    clearTimeout(session.finalTimer);
    cancelVoicePreview(session);
    session.parts = [];
    settleEarlyStep(session, '');
    status.textContent = 'Listening · Task stopped';
    routeVoiceDirection(text);
    return;
  }
  if (event.type === 'final' && (activeAgentRun || activeScreenTask || isSubmittingTask)) {
    clearTimeout(session.finalTimer); cancelVoicePreview(session); session.parts = [];
    status.textContent = 'Listening · Direction received';
    routeVoiceDirection(text); return;
  }
  const combined = [...session.parts, text].join(' ').trim();
  hearEarlyStep(session, combined, { paused: event.type === 'final' || event.paused === true, steady: event.steady === true, confidence: event.confidence });
  status.textContent = 'Listening · ' + combined;
  if (event.type === 'partial') {
    window.fluffy.warmModel?.();
    const said = globalThis.ScoldEarly?.corrected(combined) ?? combined;
    if (!event.paused && !event.steady) prepareVoicePreview(session, combined);
    // A sentence that sounds finished is planned at the first short pause. These words are reused if nothing follows.
    else if (event.paused && globalThis.ScoldVoiceTurns?.turnDelay?.(combined) <= 350 && !globalThis.ScoldEarly?.cancelled(combined)) prepareVoicePreview(session, said, 0);
    return;
  }
  session.parts.push(text);
  // The words are final, so plan during the pause that follows them.
  prepareVoicePreview(session, globalThis.ScoldEarly?.corrected(session.parts.join(' ')) ?? session.parts.join(' '), 60);
  clearTimeout(session.finalTimer);
  const finishTurn = () => {
    if (conversationVoice !== session) return;
    // Online recognition returns late. Wait if the person has already started talking
    // again, or if more of the same request is still being transcribed.
    const online = typeof onlineVoiceSessions !== 'undefined' ? onlineVoiceSessions.get(session.id) : null;
    if (online?.talking?.() || online?.pending > 0) {
      session.finalTimer = setTimeout(finishTurn, 150); return;
    }
    if (session.awakeUntil) session.awakeUntil = Date.now() + 20000;
    const said = session.parts.join(' ').trim(), request = globalThis.ScoldEarly?.corrected(said) ?? said;
    settleEarlyStep(session, request);
    if (globalThis.ScoldEarly?.cancelled(said)) {
      session.parts = []; cancelVoicePreview(session); status.textContent = 'Listening · Okay, never mind'; return;
    }
    const prepared = session.preview?.key === voiceTextKey(request) ? session.preview.promise : null;
    session.parts = [];
    if (prepared) {
      clearTimeout(session.previewTimer);
      session.previewId = ''; session.preview = null;
    } else cancelVoicePreview(session);
    status.textContent = 'Listening · speak or type at any time';
    if (!request) return;
    if (routeVoiceDirection(request)) return;
    void sendTask(request, prepared);
    acknowledgeSoon(session);
  };
  session.finalTimer = setTimeout(finishTurn, globalThis.ScoldVoiceTurns?.remainingDelay(session.parts.join(' '), event.quietMs) ?? 850);
}
// Windows recognition is weak at free speech. Offer the person's own online provider
// once, and never send microphone audio anywhere before they agree.
let speechChoicePending = false;
// Voice starts straight away. The first time it goes online, say where the audio goes.
async function withSpeechChoice(start) {
  if (speechChoicePending) return;
  speechChoicePending = true;
  try {
    const engine = conversationVoice ? '' : await refreshSpeechEngine();
    if (['groq', 'gemini'].includes(engine) && document.querySelector('#voice-engine')?.value === 'auto') showSpeechNotice(engine);
  } catch {} finally { speechChoicePending = false; }
  start();
}
function showSpeechNotice(engine) {
  const panel = document.querySelector('#voice-review');
  try { if (localStorage.getItem('scold-speech-notice') === engine) return; } catch { return; }
  if (!panel || !panel.hidden) return;
  const text = document.createElement('p'), actions = document.createElement('div');
  text.textContent = 'To understand you well, Scold sends your microphone audio to ' + (engine === 'groq' ? 'Groq' : 'Google') + ' while voice is on, using your saved key.';
  actions.className = 'voice-review-options';
  const add = (label, action) => {
    const button = document.createElement('button'); button.type = 'button'; button.textContent = label;
    button.onclick = () => { panel.replaceChildren(); panel.hidden = true; try { localStorage.setItem('scold-speech-notice', engine); } catch {} action?.(); };
    actions.append(button);
  };
  add('OK');
  if (onWindows()) add('Use Windows instead', () => {
    if (conversationVoice) stopVoiceConversation();
    stopActiveDictation();
    const select = document.querySelector('#voice-engine'); select.value = 'windows'; select.dispatchEvent(new Event('change'));
  });
  panel.replaceChildren(text, actions); panel.hidden = false;
}
function toggleVoiceConversation() {
  if (typeof realtimeVoiceActive === 'function' && realtimeVoiceActive()) return stopRealtimeVoice();
  if (conversationVoice) return stopVoiceConversation();
  stopActiveDictation();
  if (speechEngine() === 'openai-live' && typeof startRealtimeVoice === 'function') return void startRealtimeVoice();
  if (!voiceListenerInstalled) { window.fluffy.onVoiceEvent(receiveConversationVoice); voiceListenerInstalled = true; }
  const id = 'conversation-' + Date.now() + '-' + Math.random().toString(36).slice(2);
  conversationVoice = { id, parts: [], previewId: '', preview: null };
  if (typeof startBargeIn === 'function') {
    const session = conversationVoice;
    // Online recognition returns words later than Windows, so hold the reply longer for it.
    const wait = ['gemini', 'groq', 'whisper-local'].includes(speechEngine()) ? 4000 : 2500;
    void startBargeIn(session, () => {
      if (conversationVoice !== session) return;
      session.bargedAt = Date.now();
      holdSpeech(session, wait);
      $('#voice-conversation-status').textContent = 'Listening · go ahead';
    }).catch(() => {});
  }
  const button = $('#voice-conversation'), status = $('#voice-conversation-status');
  $('#mic').setAttribute('aria-pressed', 'true'); $('#mic').classList.add('listening');
  button.textContent = 'Stop voice conversation'; button.setAttribute('aria-pressed', 'true');
  status.hidden = false; status.textContent = 'Starting continuous voice…';
  const options = { id, language: typeof speechLanguage === 'function' ? speechLanguage() : navigator.language || 'en-US', continuous: true };
  (typeof startSelectedVoice === 'function' ? startSelectedVoice(options) : window.fluffy.startVoice(options)).catch(error => {
    if (conversationVoice?.id !== id) return;
    const reason = error.message || 'Voice conversation could not start.';
    stopVoiceConversation('Voice stopped · ' + reason); toast(reason);
  });
}
