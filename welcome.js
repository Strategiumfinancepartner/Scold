// First open: your name, then a working API key, then the app.
(function () {
'use strict';
const el = id => document.getElementById(id), dialog = el('welcome-dialog');
let name = '';
const ready = settings => settings.provider === 'local' || (settings.configuredProviders || []).length > 0;
function greet() {
  if (!name) return;
  voiceUiText.off[0] = 'Hi, ' + name;
  if (voiceUiState() === 'off') el('talk-title').textContent = voiceUiText.off[0];
}
function showKeyStep() {
  el('welcome-name-step').hidden = true; el('welcome-key-step').hidden = false;
  dialog.setAttribute('aria-labelledby', 'welcome-key-title');
  el('welcome-key-title').textContent = 'Nice to meet you, ' + name;
  el('welcome-key').focus();
}
async function open() {
  const settings = await window.fluffy.getSettings();
  name = settings.userName || ''; greet();
  if (name && ready(settings)) { if (dialog.open) dialog.close(); return; }
  if (!dialog.open) dialog.showModal();
  if (name) showKeyStep(); else el('welcome-name').focus();
}
// Escape would leave an app that cannot do anything yet.
dialog.addEventListener('cancel', event => event.preventDefault());
dialog.addEventListener('keydown', event => { if (event.key === 'Escape') event.preventDefault(); });
el('welcome-name-step').onsubmit = async event => {
  event.preventDefault();
  try { name = (await window.fluffy.saveUserName(el('welcome-name').value)).userName; }
  catch { el('welcome-name').value = ''; return el('welcome-name').focus(); }
  greet();
  if (ready(await window.fluffy.getSettings())) return dialog.close();
  showKeyStep();
};
const status = (text, bad = false) => { el('welcome-status').textContent = text; el('welcome-status').dataset.bad = String(bad); };
el('welcome-key-step').onsubmit = async event => {
  event.preventDefault();
  const button = el('welcome-connect'); if (button.disabled) return;
  button.disabled = true; button.textContent = 'Checking your key…'; status('');
  try {
    const result = await window.fluffy.connectFirstKey(el('welcome-key').value, el('welcome-service').value);
    if (result.choose) { el('welcome-service-row').hidden = false; el('welcome-service').focus(); return; }
    if (!result.ok) { status(result.reason, true); return; }
    el('welcome-key').value = ''; dialog.close();
    settings = await window.fluffy.getSettings(); el('setup-hint').hidden = true;
    void refreshSpeechEngine();
    toast(result.note || 'You are ready. Press the cloud or type a task.');
  } catch (error) { status(error.message || 'The key could not be saved.', true); }
  finally { button.disabled = false; button.textContent = 'Continue'; }
};
for (const link of dialog.querySelectorAll('a')) link.onclick = event => { event.preventDefault(); void window.fluffy.openUrl(link.href).catch(error => status(error.message, true)); };
// Other services need a model name or address, which Settings already asks for.
el('welcome-other').onclick = () => { dialog.close(); el('settings-open').click(); };
el('settings-dialog').addEventListener('close', () => void open());
el('settings-open').addEventListener('click', () => { el('user-name').value = name; });
el('user-name').onchange = async () => {
  try { name = (await window.fluffy.saveUserName(el('user-name').value)).userName; greet(); }
  catch { el('user-name').value = name; }
};
void open().catch(() => {});
})();
