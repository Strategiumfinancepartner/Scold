'use strict';
// "Use a model on this PC" in the welcome window and in Settings.
(function () {
  const el = id => document.getElementById(id);
  const row = (server, model, best, pick) => {
    const button = document.createElement('button'), name = document.createElement('strong'), about = document.createElement('span');
    button.type = 'button'; button.className = 'local-model'; name.textContent = model.id;
    about.textContent = [server.name, model.sizeGb ? model.sizeGb + ' GB' : '', model.vision ? 'reads pictures' : 'text only', best ? 'recommended' : ''].filter(Boolean).join(' · ');
    button.append(name, about); button.onclick = () => pick(server, model, button); return button;
  };
  async function look(list, status, done) {
    list.replaceChildren(); status.textContent = 'Looking for Ollama and LM Studio…';
    try {
      const found = await window.fluffy.findLocalModels();
      status.textContent = found.recommended ? found.recommended.note : found.help;
      const connect = async (server, model, button) => {
        for (const item of list.children) item.disabled = true;
        status.textContent = 'Starting ' + model.id + '. The first answer can take a minute…';
        try { const result = await window.fluffy.connectLocalModel({ base: server.base, model: model.id }); if (!result.ok) throw Error(result.reason); await done(model); }
        catch (error) { status.textContent = error.message; for (const item of list.children) item.disabled = false; button.focus(); }
      };
      const best = found.recommended, models = found.servers.flatMap(server => server.models.map(model => ({ server, model, best: !!best && best.model === model.id && best.base === server.base })));
      list.replaceChildren(...models.sort((a, b) => b.best - a.best).slice(0, 8).map(item => row(item.server, item.model, item.best, connect)));
    } catch (error) { status.textContent = error.message || 'The search did not work.'; }
  }
  el('welcome-local').onclick = () => look(el('welcome-local-models'), el('welcome-status'), async () => {
    settings = await window.fluffy.getSettings(); el('welcome-dialog').close(); el('setup-hint').hidden = true; toast('You are ready. Press the cloud or type a task.');
  });
  el('local-find').onclick = () => look(el('local-models'), el('local-status'), async model => {
    settings = await window.fluffy.getSettings(); ensureProviderRegistry(settings);
    el('provider').value = 'local'; populateProvider(); el('model').value = settings.model; el('api-base').value = settings.apiBase; el('local-models').replaceChildren();
    el('local-status').textContent = 'Scold now uses ' + model.id + ' on this PC.';
  });
})();
