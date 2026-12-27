'use strict';
// Connects tidying and freeing space to this PC's folders, the model and Scold's window.
const { execFile } = require('node:child_process'), os = require('node:os'), path = require('node:path');
const { createTidier } = require('./tidy-files'), { createSpaceFinder } = require('./free-space');
const { requestModel, providerDestinations } = require('../ai/model-client');
function registerPcCare(ipcMain, { app, shell, helperPath, readSettings, modelKey, send, windows = process.platform === 'win32' }) {
  const helper = job => new Promise((resolve, reject) => windows ? execFile(helperPath(), [job], { windowsHide: true, timeout: job === 'bin-empty' ? 120000 : 15000 }, (error, out) => error ? reject(error) : resolve(out)) : resolve(''));
  const tidier = createTidier({ places: () => ({ desktop: app.getPath('desktop'), downloads: app.getPath('downloads') }), journal: path.join(app.getPath('userData'), 'tidy-undo.json'), arrange: () => helper('arrange'),
    ask: async (instructions, content) => { const settings = readSettings(); return requestModel(settings, await modelKey(settings), instructions, [{ role: 'user', content }], null, null, { responseFormat: 'json', maxOutputTokens: 3000, deadlineMs: 25000, reasoningEffort: 'none', task: 'tidy-files' }); } });
  const finder = createSpaceFinder({ home: app.getPath('home'), temp: os.tmpdir(), helper, trash: file => shell.trashItem(file), onProgress: text => send('fluffy:care:progress', text),
    folders: () => ['downloads', 'desktop', 'documents', 'videos', 'pictures', 'music'].map(name => app.getPath(name)) });
  const handlers = {
    plan: async values => ({ ...await tidier.plan(values), sentTo: providerDestinations(readSettings()) }), apply: values => tidier.apply(values), undo: () => tidier.undo(),
    scan: values => finder.scan(values), remove: values => finder.remove(values), cancel: () => { finder.cancel(); return true; }
  };
  for (const [name, run] of Object.entries(handlers)) ipcMain.handle('fluffy:care:' + name, (_event, value) => run(value));
  return { handlers };
}
module.exports = { registerPcCare };
