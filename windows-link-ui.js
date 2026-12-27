// The “Scold in Windows” switches in Settings. They only appear where Windows allows them.
if (typeof document !== 'undefined' && document.querySelector('#windows-link')) {
  const section = document.querySelector('#windows-link'), names = ['startup', 'menu'];
  const show = state => { for (const name of names) $('#link-' + name).checked = state[name] === true; };
  window.fluffy.windowsLink('status').then(state => {
    if (!state.available) { section.remove(); return; }
    show(state);
    for (const name of names) $('#link-' + name).onchange = async event => {
      const box = event.target; box.disabled = true;
      try { show(await window.fluffy.windowsLink('set', name, box.checked)); }
      catch (error) { box.checked = !box.checked; toast(error.message); }
      finally { box.disabled = false; }
    };
  }).catch(() => section.remove());
}
