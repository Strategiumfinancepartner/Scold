// The Scold Guard tab in Settings.
if (typeof document !== 'undefined' && document.querySelector('#guard-enabled')) {
  const kinds = ['signin', 'remote', 'attachment'];
  const notes = { on: 'On. Watching quietly on this PC.', paused: 'On. Paused while Scold works on a task.', off: 'Off.', unsupported: 'Works on Windows only.',
    failed: 'Scold Guard could not start. Turn it off and on, or reinstall Scold.' };
  const showGuard = state => {
    $('#guard-enabled').checked = state.enabled; $('#guard-enabled').disabled = state.status === 'unsupported';
    for (const kind of kinds) { $('#guard-' + kind).checked = !state.muted[kind]; $('#guard-' + kind).disabled = !state.enabled; }
    $('#guard-status').textContent = notes[state.status] || '';
  };
  const change = values => window.fluffy.scoldGuard('set', values).then(showGuard).catch(error => { $('#guard-status').textContent = error.message; });
  $('#guard-enabled').onchange = event => change({ enabled: event.target.checked });
  for (const kind of kinds) $('#guard-' + kind).onchange = event => change({ muted: { [kind]: !event.target.checked } });
  $('#guard-preview').onclick = () => window.fluffy.scoldGuard('preview').catch(error => toast(error.message));
  document.querySelector('[data-settings-tab="guard"]').addEventListener('click', () => change({}));
}
