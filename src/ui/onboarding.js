'use strict';
(function () {
  const el = id => document.getElementById(id);
  async function updateHint() {
    try {
      const settings = await window.fluffy.getSettings();
      el('setup-hint').hidden = settings.provider === 'local' || (settings.configuredProviders || []).includes(settings.provider) ||
        settings.autoSwitch === true && (settings.configuredProviders || []).length > 0;
      // Several services, but Scold stays with one: offer to use them all.
      const names = (settings.configuredProviders || []).filter(id => switchable.includes(id)).map(id => providerLabels[id]);
      el('switch-hint').hidden = names.length < 2 || settings.autoSwitch === true || settings.autoSwitchOff === true || ['local', 'compatible'].includes(settings.provider);
      el('switch-hint').firstElementChild.textContent = 'You have keys for ' + names.join(', ') + '. Scold can move to the next one when a limit is reached. Your requests and screenshots may then go to any of them, and paid ones may bill you.';
    } catch { el('setup-hint').hidden = false; }
  }
  el('settings-dialog').addEventListener('close', () => void updateHint());
  for (const [id, on] of [['switch-on', true], ['switch-off', false]]) el(id).onclick = async () => {
    try { await window.fluffy.setAutoSwitch(on); if (on) toast('Done. Scold now switches models by itself.'); } catch (error) { toast(error.message); }
    void updateHint();
  };
  el('setup-open').onclick = () => el('settings-open').click();
  el('test-provider').onclick = async () => {
    const button = el('test-provider'), status = el('test-provider-status');
    button.disabled = true; status.textContent = 'Testing…';
    try {
      await flushProviderKey();
      const saved = await window.fluffy.getSettings();
      if (saved.provider !== el('provider').value || saved.model !== el('model').value.trim() ||
          String(saved.apiBase || '').replace(/\/+$/,'') !== el('api-base').value.trim().replace(/\/+$/,''))
        throw Error('Save settings first to test this provider and model.');
      const result = await window.fluffy.testSavedProvider();
      const bad = (result.keys || []).filter(item => item.error), total = result.keys?.length || 1;
      status.textContent = (total > 1 ? total - bad.length + ' of ' + total + ' keys work. ' : '') + result.provider + ' responded in ' + result.ms + ' ms.' +
        bad.map(item => ' ' + item.hint + ': ' + (/HTTP 429/.test(item.error) ? 'limit reached for now.' : item.error)).join('');
    } catch (error) { status.textContent = error.message || 'The provider test failed.'; }
    finally { button.disabled = false; void updateHint(); }
  };
  // The demo's plan is scripted. The file it creates is real and made on this PC.
  el('demo-run').onclick = async () => {
    if (isSubmittingTask || activeAgentRun || activeScreenTask) return toast('Finish or stop the current task first.');
    const prompt = 'Create a spreadsheet for a weekly study plan';
    const plan = { route: 'tools', reply: 'This is a demo with a scripted plan: no AI model or key is used. Scold is creating a real, editable spreadsheet.', continue: false,
      steps: [{ tool: 'create_artifact', args: { kind: 'spreadsheet', title: 'Weekly study plan', rows: [
        ['Day', 'Subject', 'Hours'], ['Monday', 'Maths', 2], ['Tuesday', 'Biology', 1.5], ['Wednesday', 'History', 1], ['Thursday', 'Maths', 1.5], ['Friday', 'Review', 2], ['Total', '', '=SUM(C2:C6)']] } }] };
    addMessage('user', prompt);
    await runAgentTask(prompt, [], addMessage('assistant', ''), 'act', null, null, Promise.resolve({ output: JSON.stringify(plan), provider: 'Demo' }));
  };
  el('setup-check').onclick = async () => {
    const button = el('setup-check'), list = el('setup-check-results');
    const add = (label, state, detail) => {
      const row = document.createElement('li'); row.dataset.state = state;
      row.textContent = ({ ok: 'Ready', fix: 'Needs attention', optional: 'Optional', unsupported: 'Not on this system' })[state] + ' · ' + label + ': ' + detail; list.append(row);
    };
    button.disabled = true; list.replaceChildren(); button.textContent = 'Checking…';
    try {
      await flushProviderKey();
      for (const item of (await window.fluffy.checkSetup()).checks) if (item.id !== 'speech' || speechEngine() === 'windows') add(item.label, item.state, item.detail);
    } catch (error) { add('Setup check', 'fix', error.message || 'The check could not finish.'); }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      add('Microphone', 'ok', stream.getAudioTracks()[0]?.label || 'Available.'); stream.getTracks().forEach(track => track.stop());
    } catch (error) { add('Microphone', 'fix', error.name === 'NotFoundError' ? 'No microphone was found.' : 'Allow microphone access for desktop apps in your system privacy settings.'); }
    button.disabled = false; button.textContent = 'Check my setup';
  };
  const privacy = document.createElement('dialog'); privacy.className = 'app-dialog';
  privacy.setAttribute('aria-labelledby','privacy-guide-title');
  const title = document.createElement('h2'); title.id = 'privacy-guide-title'; title.textContent = 'Privacy guide'; privacy.append(title);
  for (const text of [
    'Model-assisted tasks send your request and relevant conversation context to the provider you choose. Provider policies and charges may apply.',
    'Selected files, clipboard content, browser content and window previews can be shared when you approve the relevant preview. A task can include permission to share fresh previews of the same target.',
    'Chats, task checkpoints, memories and settings are stored on this PC. Clearing chat history does not remove task checkpoints, memories, connected services or provider keys.',
    'With a saved Groq or Gemini key, voice sends your microphone audio to that service while it is on. Otherwise it runs locally through Windows. You can choose under More voice options. The transcript becomes conversation text when you send it. Continuous voice planning can send stable interim transcripts to the configured provider.',
    'Connected services and optional cloud tasks use the accounts and external services you configure. Calendar monitoring checks accessible calendars while Scold is open and can be stopped in Agent memory and tasks. Review service settings before enabling them.'
  ]) { const p = document.createElement('p'); p.textContent = text; privacy.append(p); }
  const close = document.createElement('button'); close.type = 'button'; close.textContent = 'Close'; close.onclick = () => privacy.close();
  privacy.append(close); document.body.append(privacy);
  el('privacy-open').onclick = () => privacy.showModal();
  el('support-open').onclick = () => window.fluffy.openUrl('https://github.com/realahmad07/Scold/issues').catch(error => toast(error.message));
  void updateHint();
})();
