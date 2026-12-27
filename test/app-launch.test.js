'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

test('Notepad opens by the name that works on Windows 10 and 11', async () => {
  const handlers = new Map();
  const spawns = [];
  const parserLoads = [];
  const electron = {
    ipcMain: { handle: (channel, handler) => handlers.set(channel, handler) },
    dialog: {},
    shell: { openPath: async () => '' },
    app: { getPath: () => 'C:\\test-documents' }
  };
  const load = Module._load;
  Module._load = function (request, parent, isMain) {
    if (request === 'electron') return electron;
    if (request === 'mammoth' || request === 'exceljs') parserLoads.push(request);
    if (request === 'node:child_process') return {
      spawn: (...args) => { spawns.push(args); return { unref() {}, once(event, done) { if (event === 'spawn') done(); } }; }
    };
    return load.call(this, request, parent, isMain);
  };
  try {
    const documents = require('../src/main/documents');
    assert.deepEqual(parserLoads, [], 'document parsers should stay unloaded for app-launch requests');
    documents.registerDocuments(() => null);
    const handler = handlers.get('fluffy:files:open-app');
    assert.equal(typeof handler, 'function');

    const result = await handler({}, 'Notepad');

    assert.equal(result.opened, 'notepad');
    assert.deepEqual(spawns, [[
      'notepad.exe', [], { detached: true, windowsHide: false, stdio: 'ignore' }
    ]]);
  } finally {
    Module._load = load;
    const resolved = require.resolve('../src/main/documents');
    delete require.cache[resolved];
  }
});
