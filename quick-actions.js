'use strict';
// Everyday spoken requests that need no model: sound, media keys, the desktop, locking, and timers.
const { spawn } = require('node:child_process');
const MAX_TIMER = 24 * 3600000;
const press = (key, times = 1) => `(New-Object -ComObject WScript.Shell).SendKeys([string][char]${key} * ${times})`;
// Each press of the volume key moves Windows by two points.
const steps = percent => Math.max(0, Math.min(50, Math.round(Number(percent) / 2)));
const scripts = {
  'volume-up': () => press(175, 5), 'volume-down': () => press(174, 5), 'volume-mute': () => press(173),
  'volume-set': value => press(174, 50) + (steps(value) ? '; ' + press(175, steps(value)) : ''),
  next: () => press(176), previous: () => press(177),
  desktop: () => '(New-Object -ComObject Shell.Application).MinimizeAll()',
  lock: () => 'rundll32.exe user32.dll,LockWorkStation'
};
function runScript(script) {
  return new Promise((resolve, reject) => {
    const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true, stdio: 'ignore' });
    const timer = setTimeout(() => child.kill(), 10000);
    child.once('error', error => { clearTimeout(timer); reject(error); });
    child.once('close', code => { clearTimeout(timer); code === 0 ? resolve(true) : reject(new Error('Windows did not accept that.')); });
  });
}
function createQuickActions({ platform = process.platform, run = runScript, onTimer = () => {}, now = Date.now } = {}) {
  const timers = new Map(); let count = 0;
  const list = () => [...timers.values()].map(({ id, text, due }) => ({ id, text, left: Math.max(0, due - now()) })).sort((a, b) => a.left - b.left);
  return {
    async pc(name, value) {
      if (!Object.hasOwn(scripts, name)) throw new Error('Unknown action.');
      if (platform !== 'win32') throw new Error('This works on Windows only.');
      return run(scripts[name](value));
    },
    startTimer({ ms, text = '' } = {}) {
      const length = Number(ms);
      if (!Number.isFinite(length) || length < 1000 || length > MAX_TIMER) throw new Error('A timer can run for up to 24 hours.');
      if (timers.size >= 20) throw new Error('There are already 20 timers.');
      const item = { id: ++count, text: String(text).trim().slice(0, 200), due: now() + length };
      item.handle = setTimeout(() => { timers.delete(item.id); onTimer({ id: item.id, text: item.text }); }, length);
      timers.set(item.id, item); return { id: item.id, left: length };
    },
    timers: list,
    cancelTimers() { const total = timers.size; this.stop(); return total; },
    stop() { for (const item of timers.values()) clearTimeout(item.handle); timers.clear(); }
  };
}
module.exports = { createQuickActions };
