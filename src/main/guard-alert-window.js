'use strict';
// Shows Scold Guard's warnings beside the cloud without taking keyboard focus.
const path = require('node:path');
const { KINDS } = require('../care/scold-guard');
const WIDTH = 400;

function createAlertWindow({ BrowserWindow, screen, ipcMain, getCompanion, onAnswer }) {
  let window = null, loading = null, current = null, height = 190;
  const open = () => window && !window.isDestroyed();
  function place() {
    const companion = getCompanion(), beside = companion && !companion.isDestroyed() && companion.isVisible() ? companion.getBounds() : null;
    const area = (beside ? screen.getDisplayMatching(beside) : screen.getDisplayNearestPoint(screen.getCursorScreenPoint())).workArea;
    const x = beside ? beside.x + beside.width / 2 - WIDTH / 2 : area.x + area.width - WIDTH - 20;
    let y = beside ? beside.y - height : area.y + area.height - height - 20;
    if (beside && y < area.y) y = beside.y + beside.height;
    window.setBounds({ width: WIDTH, height, x: Math.round(Math.max(area.x, Math.min(x, area.x + area.width - WIDTH))),
      y: Math.round(Math.max(area.y, Math.min(y, area.y + area.height - height))) });
  }
  async function show(warning) {
    current = warning;
    if (!open()) {
      window = new BrowserWindow({ width: WIDTH, height, show: false, frame: false, transparent: true, hasShadow: false, focusable: false,
        skipTaskbar: true, alwaysOnTop: true, resizable: false, fullscreenable: false,
        webPreferences: { preload: path.join(__dirname, '../ui/guard-alert-preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true } });
      window.setAlwaysOnTop(true, 'screen-saver');
      loading = window.loadFile(path.join(__dirname, '../ui/guard-alert.html'));
    }
    try { await loading; } catch { return; }
    if (current !== warning || !open()) return;
    window.webContents.send('guard-alert:show', warning);
    place(); window.showInactive();
  }
  function hide() { current = null; if (open()) window.hide(); }
  const own = event => open() && event.sender === window.webContents;
  ipcMain.on('guard-alert:resize', (event, value) => {
    if (!own(event) || !Number.isFinite(value)) return;
    height = Math.max(120, Math.min(420, Math.round(value))); place();
  });
  ipcMain.on('guard-alert:answer', (event, answer) => { if (own(event) && current) onAnswer(answer === 'mute' && KINDS.includes(current.kind) ? current.kind : null); });
  return { show, hide, close() { if (open()) window.destroy(); } };
}
module.exports = { createAlertWindow };
