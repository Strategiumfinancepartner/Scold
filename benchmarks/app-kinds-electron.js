'use strict';
// The same small app in Electron, for scripts/check-app-kinds.js.
const { app, BrowserWindow, dialog, ipcMain } = require('electron');
const fs = require('node:fs');
const [file, title] = process.argv.slice(-2);
app.setPath('userData', file + '-data');
app.whenReady().then(async () => {
  const window = new BrowserWindow({ x: 80, y: 60, width: 440, height: 380, title, autoHideMenuBar: true, webPreferences: { nodeIntegration: true, contextIsolation: false } });
  let asked = 0;
  ipcMain.on('ask', () => { asked++; void dialog.showMessageBox(window, { title: 'Unexpected question', message: 'Save changes?', buttons: ['Yes', 'No'] }); });
  await window.loadURL('data:text/html,' + encodeURIComponent(`<title>${title}</title><style>*{display:block;margin:8px;font-size:16px}</style>
    <input id="cityBox"><input id="after" aria-label="After"><label><input type="checkbox" id="on">Switch</label><input type="range" id="level" aria-label="Level" value="0">
    <button onclick="require('electron').ipcRenderer.send('ask')">Ask</button><button disabled>Not yet</button>`));
  window.focus();
  const handle = window.getNativeWindowHandle(), id = handle.length === 8 ? handle.readBigInt64LE().toString() : String(handle.readInt32LE());
  setInterval(async () => {
    const seen = await window.webContents.executeJavaScript('({ city: cityBox.value, on: on.checked, level: Number(level.value), after: after.value })').catch(() => null);
    if (seen) { try { fs.writeFileSync(file + '.tmp', JSON.stringify({ handle: id, asked, ...seen })); fs.renameSync(file + '.tmp', file); } catch {} }
  }, 80);
});
