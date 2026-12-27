(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ScoldTaskContext = api;
})(globalThis, function () {
'use strict';
// What one desktop task knows across apps: which windows it used, what it read there, and what it
// still has to do. It is saved with the task, so it survives a change of window and a restart.
const secret = /(?:\b(?:sk-[A-Za-z0-9_-]{16,}|gsk_[A-Za-z0-9_-]{16,}|AIza[A-Za-z0-9_-]{20,})\b|\b(?:api[_ -]?key|secret|token|password|passcode|pin|cvv|one.?time.?code)\b\s*(?:is|[:=])\s*\S+)/i;
const files = /(?:^|[\s“"'(])((?:[A-Za-z]:\\)?[^\s\\/:*?"<>|“”]+(?: [^\s\\/:*?"<>|“”]+){0,5}\.(?:docx?|xlsx?|pptx?|pdf|csv|txt|md|png|jpe?g|zip|html?))\b/i;
const line = (value, length) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, length);
const list = (value, length, count) => (Array.isArray(value) ? value : typeof value === 'string' ? [value] : []).map(item => line(item, length)).filter(item => item && !secret.test(item)).slice(0, count);

function create(saved = null) {
  const data = {
    apps: (Array.isArray(saved?.apps) ? saved.apps : []).slice(-8).map(app => ({ name: line(app?.name, 120), sourceId: line(app?.sourceId, 120), did: line(app?.did, 240) })).filter(app => app.name),
    facts: list(saved?.facts, 300, 16), files: list(saved?.files, 160, 8), pending: list(saved?.pending, 160, 8)
  };
  return {
    data,
    visit(name, sourceId = '') {
      const app = line(name, 120); if (!app) return;
      const at = data.apps.findIndex(item => sourceId ? item.sourceId === sourceId : item.name === app);
      const known = at >= 0 ? data.apps.splice(at, 1)[0] : { did: '' };
      data.apps.push({ ...known, name: app, sourceId: line(sourceId, 120) }); data.apps = data.apps.slice(-8);
      const file = app.match(files)?.[1];
      if (file) { data.files = [...data.files.filter(item => item !== file), line(file, 160)].slice(-8); }
    },
    did(text) { const app = data.apps.at(-1); if (app) app.did = line(text, 240); },
    // remember and pending come from the model, so they are cut short and never hold a secret.
    learn(plan) {
      for (const fact of list(plan?.remember, 300, 6)) if (!data.facts.includes(fact)) data.facts = [...data.facts, fact].slice(-16);
      if (Array.isArray(plan?.pending)) data.pending = list(plan.pending, 160, 8);
    },
    // A window this task already worked in, so that going back does not need a new choice.
    windowFor(name) {
      const wanted = line(name, 120).toLowerCase(); if (wanted.length < 3) return '';
      const found = data.apps.slice(0, -1).filter(app => app.sourceId && (app.name.toLowerCase() === wanted || app.name.toLowerCase().endsWith(' ' + wanted) || app.name.toLowerCase().includes(wanted)));
      return new Set(found.map(app => app.sourceId)).size === 1 ? found[0].sourceId : '';
    },
    describe() {
      const parts = [];
      if (data.apps.length > 1) parts.push('Windows used so far: ' + data.apps.map(app => app.name + (app.did ? ' (' + app.did + ')' : '')).join('; '));
      if (data.files.length) parts.push('Files: ' + data.files.join(', '));
      if (data.facts.length) parts.push('Learned: ' + data.facts.join('; '));
      if (data.pending.length) parts.push('Still to do: ' + data.pending.join('; '));
      return parts.join('\n').slice(0, 5000);
    },
    save() { return JSON.parse(JSON.stringify(data)); }
  };
}
return { create };
});
