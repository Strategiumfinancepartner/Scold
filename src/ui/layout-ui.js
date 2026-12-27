// Window views, settings tabs and the companion's picture.
function showSettingsTab(name) {
  $$('[data-settings-tab]').forEach(tab => tab.setAttribute('aria-selected', String(tab.dataset.settingsTab === name)));
  $$('#settings-form [data-tab]').forEach(section => { section.hidden = section.dataset.tab !== name; });
}
function showView(view) { $$('[data-view]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.view === view))); }
function showCompanion(appearance) {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches, still = reduced || appearance?.motion === false;
  document.body.dataset.motion = still ? 'off' : 'on';
  // A GIF cannot be paused, so the still icon stands in for the built-in cloud.
  $$('[data-companion]').forEach(image => { image.src = appearance?.image || (still ? '../../assets/fluffy-icon-512.png' : '../../assets/fluffy-cloud.gif'); });
}
if (typeof document !== 'undefined' && document.querySelector('.view-switch')) {
  $$('[data-settings-tab]').forEach(tab => { tab.onclick = () => showSettingsTab(tab.dataset.settingsTab); });
  // Saving from another tab must show the field that needs attention.
  $('#settings-form').addEventListener('invalid', event => { const section = event.target.closest('[data-tab]'); if (section) showSettingsTab(section.dataset.tab); }, true);
  $$('[data-view]').forEach(button => { button.onclick = () => window.fluffy.setView(button.dataset.view).then(showView).catch(error => toast(error.message)); });
  window.fluffy.setView().then(showView).catch(() => {});
  const refreshCompanion = () => window.fluffy.getCompanionAppearance().then(showCompanion).catch(() => {});
  $$('[data-companion]').forEach(image => image.addEventListener('error', () => { if (!image.src.endsWith('fluffy-icon-512.png')) image.src = '../../assets/fluffy-icon-512.png'; }));
  $('#settings-dialog').addEventListener('close', () => setTimeout(refreshCompanion, 300));
  void refreshCompanion();
}
