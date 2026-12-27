'use strict';
// Asks the Windows helper what a window really is: a password manager, a
// terminal, or an administrator app that Windows will not let Scold control.
const { spawn: startProcess } = require('node:child_process');

function isPasswordManager(name) {
  const title = String(name || '');
  return /^(?:1Password|Bitwarden|KeePass(?:XC)?|LastPass|Dashlane|Proton Pass|NordPass|Keeper Password|Enpass|RoboForm)\b/i.test(title) &&
    !/(?:Chrome|Edge|Firefox|Brave|Opera)\s*$/i.test(title) || /[-–—] (?:KeePass(?:XC)?|1Password)$/i.test(title);
}
const number = value => Number.isFinite(value) ? Math.round(value) : 0;
// Resolves to null when Windows could not answer, so callers can refuse to go on.
function inspectWindow({ executable, handle = '0', display = null, spawn = startProcess, timeoutMs = 4000 }) {
  return new Promise(resolve => {
    let child, output = '';
    const finish = value => { clearTimeout(timer); resolve(value); };
    const timer = setTimeout(() => { child?.kill(); finish(null); }, timeoutMs);
    try {
      child = spawn(executable, ['--inspect', String(handle), ...['x', 'y', 'width', 'height'].map(key => String(number(display?.[key])))],
        { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    } catch { return finish(null); }
    child.stdout.on('data', chunk => { output = (output + chunk).slice(0, 100000); });
    child.once('error', () => finish(null));
    child.once('close', code => {
      try {
        const value = JSON.parse(output);
        if (code !== 0 || !Array.isArray(value.areas) || typeof value.private !== 'boolean') return finish(null);
        finish({ private: value.private, admin: value.admin === true, terminal: value.terminal === true, machine: value.machine === true, files: value.files === true, secure: value.secure === true,
          framework: String(value.framework || '').slice(0, 30), program: String(value.program || '').slice(0, 80), areas: value.areas });
      } catch { finish(null); }
    });
  });
}
// Paints password manager areas black. Areas and display use physical pixels.
function maskPixels(pixels, size, areas, display) {
  const { width, height } = size;
  if (pixels.length !== width * height * 4 || !(display?.width > 0) || !(display?.height > 0))
    throw new Error('The screen preview could not be checked for password managers.');
  const across = width / display.width, down = height / display.height;
  for (const area of areas) {
    // One extra pixel each way covers edges blended while scaling.
    const left = Math.max(0, Math.floor((area.x - display.x) * across) - 1), top = Math.max(0, Math.floor((area.y - display.y) * down) - 1);
    const right = Math.min(width, Math.ceil((area.x + area.width - display.x) * across) + 1);
    const bottom = Math.min(height, Math.ceil((area.y + area.height - display.y) * down) + 1);
    for (let y = top; y < bottom; y++) for (let x = left; x < right; x++) pixels.writeUInt32LE(0xff000000, (y * width + x) * 4);
  }
  return pixels;
}
module.exports = { isPasswordManager, inspectWindow, maskPixels };
