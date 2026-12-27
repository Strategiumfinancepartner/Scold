// Shows what Scold is doing with your voice: one state, one cloud that moves with it.
function voiceUiState() {
  const live = typeof realtimeVoiceActive === 'function' && realtimeVoiceActive();
  const busy = !!(isSubmittingTask || activeAgentRun || activeScreenTask);
  if (activeAgentRun?.voiceApproval || conversationVoice?.confirming) return 'asking';
  if (!conversationVoice && !live) return busy ? 'working' : 'off';
  if (nativeSpeaking || window.speechSynthesis?.speaking) return 'speaking';
  if (conversationVoice && onlineVoiceSessions.get(conversationVoice.id)?.talking?.()) return 'hearing';
  return busy ? 'working' : 'listening';
}
const voiceUiText = {
  off: ['Talk to Scold', 'Press the cloud and say what you want done.'],
  listening: ['I’m listening', 'Just say it. Scold starts while you talk.'],
  hearing: ['I’m listening', 'Go on…'],
  speaking: ['Scold is talking', 'Talk over it at any time.'],
  working: ['Working on it', 'Say “stop”, or tell Scold what to change.'],
  asking: ['One question', 'Answer yes or no.']
};
let voiceUiShown = '', voiceUiCompact = false, voiceUiExpandedTask = null;
function updateVoiceUi() {
  const state = voiceUiState(), body = document.body;
  if (state !== voiceUiShown) {
    voiceUiShown = state; body.dataset.voice = state;
    $('#talk-title').textContent = voiceUiText[state][0]; $('#talk-copy').textContent = voiceUiText[state][1];
    const on = !!conversationVoice || realtimeVoiceActive();
    $('#talk').setAttribute('aria-pressed', String(on)); $('#talk').setAttribute('aria-label', on ? 'Stop voice' : 'Talk to Scold');
    $('#voice-stop').textContent = ['working', 'asking'].includes(state) ? 'Stop task' : 'End voice';
  }
  // Shows at once what has already started, so a wrong word can be corrected mid-sentence.
  const ahead = conversationVoice?.early?.name || '', copy = ahead ? 'Opening ' + ahead + '. Go on, or say “no, …” to change it.' : voiceUiText[state][1];
  if ($('#talk-copy').textContent !== copy) $('#talk-copy').textContent = copy;
  // What Scold is doing, under the words it hears.
  const now = ahead ? 'Opening ' + ahead : state === 'working' && typeof agentNow === 'string' ? agentNow : '', line = $('#voice-now');
  if (line.textContent !== now) { line.textContent = now; line.hidden = !now; }
  const level = state === 'hearing' ? onlineVoiceSessions.get(conversationVoice?.id)?.level || 0 : 0;
  body.style.setProperty('--voice-level', Math.min(1, Math.sqrt(level) * 2.2).toFixed(2));
  // Keep the screen visible while a spoken task works in other apps.
  const task = activeScreenTask, compact = !!(task && !task.paused && task.mode === 'act' && conversationVoice && state !== 'asking' && voiceUiExpandedTask !== task);
  if (compact !== voiceUiCompact) { voiceUiCompact = compact; body.toggleAttribute('data-compact', compact); window.fluffy.setCompact?.(compact); }
}
if (typeof document !== 'undefined' && document.querySelector('#talk')) {
  $('#talk').onclick = () => $('#mic').onclick();
  $('#voice-stop').onclick = () => {
    if (isSubmittingTask || activeAgentRun || activeScreenTask) return stopEverything();
    if (realtimeVoiceActive()) stopRealtimeVoice(); else stopVoiceConversation();
  };
  $('#voice-expand').onclick = () => { voiceUiExpandedTask = activeScreenTask; };
  const start = $('#voice-autostart');
  try { start.checked = localStorage.getItem('scold-voice-autostart') === 'on'; } catch {}
  const ahead = $('#voice-early');
  try { ahead.checked = localStorage.getItem('scold-early-start') !== 'off'; } catch {}
  ahead.onchange = () => { try { localStorage.setItem('scold-early-start', ahead.checked ? 'on' : 'off'); } catch {} };
  start.onchange = () => { try { localStorage.setItem('scold-voice-autostart', start.checked ? 'on' : 'off'); } catch {} };
  if (start.checked === true) setTimeout(() => { if (!conversationVoice && !realtimeVoiceActive()) void $('#mic').onclick(); }, 800);
  window.fluffy.setCompact?.(false);
  setInterval(updateVoiceUi, 80);
}
