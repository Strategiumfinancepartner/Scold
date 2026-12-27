'use strict';
// Windows, sound, brightness, colours, settings pages and power, asked of Windows directly.
// Looking at the screen and clicking would be slower and could go wrong.
const os = require('node:os'), path = require('node:path'), fs = require('node:fs/promises');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { normalizeWindowName, windowsNamed } = require('../desktop/window-targets');

// A name that ends this way tells the planner that nothing changed, so it may try another way.
const refuse = text => new Error(text + ' No action was run.');
const windowActions = { focus: 'focus', minimize: 'minimize', maximize: 'maximize', restore: 'restore', close: 'close', snap_left: 'left', snap_right: 'right', snap_top: 'top', snap_bottom: 'bottom', next_display: 'next-display' };
const actions = ['windows', 'status', ...Object.keys(windowActions), 'volume', 'mute', 'unmute', 'brightness', 'dark_mode', 'light_mode', 'settings', 'show_desktop', 'lock', 'sleep', 'shut_down', 'restart', 'cancel_shutdown'];
const readOnly = ['windows', 'status'];
const settingsPages = {
  '': ['', 'settings', 'windows settings', 'home'], 'network-wifi': ['wifi', 'wi fi', 'wireless'], 'network-status': ['network', 'internet', 'network and internet', 'ethernet'], bluetooth: ['bluetooth', 'bluetooth and devices', 'devices'],
  'network-airplanemode': ['airplane mode', 'aeroplane mode', 'flight mode'], 'network-mobilehotspot': ['hotspot', 'mobile hotspot'], 'network-vpn': ['vpn'], 'network-proxy': ['proxy'],
  display: ['display', 'screen', 'resolution', 'monitor', 'brightness', 'scale'], nightlight: ['night light', 'blue light'], sound: ['sound', 'audio', 'volume', 'speakers', 'microphone'], 'apps-volume': ['volume mixer'],
  notifications: ['notifications'], quiethours: ['focus', 'do not disturb', 'focus assist'], powersleep: ['power', 'sleep', 'power and sleep', 'power and battery'], batterysaver: ['battery', 'battery saver'], storagesense: ['storage', 'disk space'],
  multitasking: ['multitasking', 'snap'], about: ['about', 'about this pc', 'system information', 'specifications'], clipboard: ['clipboard', 'clipboard history'],
  printers: ['printer', 'printers', 'printers and scanners', 'scanner'], mousetouchpad: ['mouse', 'mouse settings'], 'devices-touchpad': ['touchpad'], typing: ['keyboard', 'typing'], usb: ['usb'],
  personalization: ['personalization', 'personalisation', 'appearance'], 'personalization-background': ['background', 'wallpaper'], colors: ['colors', 'colours', 'dark mode', 'theme colour'], themes: ['themes', 'theme'], lockscreen: ['lock screen'], taskbar: ['taskbar'], fonts: ['fonts'],
  appsfeatures: ['apps', 'installed apps', 'uninstall', 'apps and features', 'programs'], defaultapps: ['default apps', 'default browser'], startupapps: ['startup', 'startup apps'], optionalfeatures: ['optional features'],
  yourinfo: ['account', 'accounts', 'your info'], signinoptions: ['sign in', 'sign in options', 'pin', 'fingerprint'], dateandtime: ['date', 'time', 'date and time', 'time zone', 'clock'], regionlanguage: ['language', 'region', 'language and region'],
  'easeofaccess-display': ['accessibility', 'ease of access', 'text size'], 'easeofaccess-narrator': ['narrator'], 'easeofaccess-magnifier': ['magnifier'], 'gaming-gamebar': ['game bar', 'gaming'],
  privacy: ['privacy'], 'privacy-microphone': ['microphone access', 'microphone privacy', 'microphone permission'], 'privacy-webcam': ['camera', 'camera access', 'camera privacy'], 'privacy-location': ['location'],
  windowsupdate: ['update', 'updates', 'windows update'], windowsdefender: ['security', 'windows security', 'virus', 'antivirus'], troubleshoot: ['troubleshoot', 'troubleshooting'], recovery: ['recovery', 'reset'], activation: ['activation']
};
const pageNames = new Map(Object.entries(settingsPages).flatMap(([page, names]) => names.map(name => [name, page])));
function settingsPage(value) {
  const name = normalizeWindowName(value).replace(/^(?:the |my |windows )+(?=.)/, '').replace(/ (?:settings?|page|options)$/, '');
  if (pageNames.has(name)) return pageNames.get(name);
  const words = name.split(' ').filter(Boolean);
  const close = [...pageNames].filter(([known]) => known && (words.length > 1 && known.split(' ').every(word => words.includes(word)) || words.length === 1 && known.split(' ').includes(name)));
  const pages = [...new Set(close.sort((a, b) => b[0].length - a[0].length).map(item => item[1]))];
  return pages.length === 1 || words.length > 1 && pages.length ? pages[0] : null;
}
// What people call an app is not always what its window or program is called.
const programs = { chrome: /^chrome$/i, 'google chrome': /^chrome$/i, edge: /^msedge$/i, 'microsoft edge': /^msedge$/i, firefox: /^firefox$/i, word: /^winword$/i, 'microsoft word': /^winword$/i, excel: /^excel$/i, powerpoint: /^powerpnt$/i, outlook: /^(?:outlook|olk)$/i, teams: /^(?:ms-?teams)$/i,
  explorer: /^explorer$/i, 'file explorer': /^explorer$/i, files: /^explorer$/i, folder: /^explorer$/i, 'vs code': /^code$/i, vscode: /^code$/i, 'visual studio code': /^code$/i, terminal: /^windowsterminal$/i, whatsapp: /^whatsapp/i, zoom: /^zoom$/i, vlc: /^vlc$/i, 'task manager': /^taskmgr$/i };
const current = /^(?:(?:(?:the|this|that|my) )?(?:(?:current|active|front|top|this) ?)?(?:one|window|app)?|this|that|it|here)$/;
function matchWindows(windows, target) {
  const name = normalizeWindowName(target).replace(/^(?:the|my|all|every|all the|all my) /, '').replace(/ (?:windows?|apps?|program)$/, '');
  if (current.test(normalizeWindowName(target))) return windows.filter(item => item.state !== 'minimized').slice(0, 1);
  const program = windows.filter(item => programs[name]?.test(item.program) || normalizeWindowName(item.program) === name);
  if (program.length) return program;
  const named = windowsNamed(windows.map((item, index) => ({ id: 'window:' + index, name: item.title, item })), name).map(entry => entry.item);
  // "Notes" fits "Notes - OneNote" better than a page that only mentions notes.
  const ends = named.filter(item => normalizeWindowName(item.title).endsWith(name) || normalizeWindowName(item.title).startsWith(name));
  return ends.length ? ends : named;
}
const list = windows => windows.slice(0, 8).map(item => '“' + item.title.slice(0, 80) + '”').join(', ');
const amount = (value, now) => {
  const text = String(value ?? '').trim().replace(/ ?(?:%|percent)$/i, ''), found = text.match(/^([+-]?)(\d{1,3})$/);
  return found ? Math.max(0, Math.min(100, found[1] ? now + Number(text) : Number(text))) : NaN;
};
const brightnessScript = "$ErrorActionPreference='Stop'; [int](Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightness | Select-Object -First 1).CurrentBrightness";
const setBrightness = level => "$ErrorActionPreference='Stop'; Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightnessMethods | Select-Object -First 1 | Invoke-CimMethod -MethodName WmiSetBrightness -Arguments @{ Timeout = [uint32]0; Brightness = [byte]" + level + ' } | Out-Null; ' + brightnessScript.split('; ')[1];

function createPcControl({ platform = process.platform, helperPath = () => '', openExternal = async () => {}, quick = null, online = () => null, own = path.basename(process.execPath, '.exe'), run = null, schedule = setTimeout, cancel = clearTimeout, onError = () => {} } = {}) {
  const exec = run || (async (file, args, timeout = 15000) => {
    try { return (await promisify(execFile)(file, args, { windowsHide: true, timeout, encoding: 'utf8', maxBuffer: 1024 * 1024 })).stdout; }
    catch (error) { throw new Error(String(error.stderr || '').trim().split(/\r?\n/)[0].slice(0, 300) || (error.killed ? 'Windows took too long to answer.' : 'Windows did not accept that.')); }
  });
  const helper = async (...args) => JSON.parse(String(await exec(helperPath(), args.map(String))).trim() || 'null');
  const powershell = script => exec('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script]);
  let ending = null;
  const windows = async () => (await helper('--windows')).filter(item => item.program !== own && !/^Fluffy Scold/i.test(item.title));
  const seen = item => ({ title: item.title, app: item.program, state: item.state, ...(item.front ? { front: true } : {}) });

  async function onWindow(action, target) {
    const all = await windows(), wanted = String(target || 'current'), found = matchWindows(all, wanted);
    if (!found.length) throw refuse('No open window matches “' + wanted.slice(0, 80) + '”.' + (all.length ? ' Open windows: ' + list(all) + '.' : ' No other window is open.'));
    const every = /^(?:all|every)\b/i.test(wanted.trim());
    // Any of several windows may be shown or hidden. Which one to close is for the person to say.
    if (action === 'close' && found.length > 1 && !every) throw refuse('Several windows match: ' + list(found) + '. Say which one to close, or “all”.');
    const done = [], failed = [];
    for (const item of every ? found : found.slice(0, 1)) {
      try { done.push(await helper('--window', item.handle, windowActions[action])); }
      catch (error) { if (!every) throw error; failed.push(item.title); }
    }
    const waiting = done.filter(item => action === 'close' && item.open), names = list(done);
    const words = { focus: 'is in front', minimize: 'is minimised', maximize: 'fills the screen', restore: 'is back to its normal size', snap_left: 'is on the left half', snap_right: 'is on the right half', snap_top: 'is on the top half', snap_bottom: 'is on the bottom half', next_display: 'is on the next display', close: 'is closed' }[action];
    const message = waiting.length ? list(waiting) + ' did not close yet. It may be asking about unsaved work, so look at that window.'
      : !done.length ? 'None of these windows could be changed: ' + failed.join(', ') + '.' : done.length > 1 ? done.length + ' windows changed: ' + names + '.' : names + ' ' + words + '.';
    return { message, windows: done, ...(failed.length ? { failed } : {}), complete: !waiting.length && !failed.length };
  }
  async function sound(action, value) {
    const change = action === 'volume' ? String(value ?? '').trim().replace(/ ?(?:%|percent)$/i, '') : action;
    if (action === 'volume' && !/^[+-]?\d{1,3}$/.test(change)) throw refuse('A volume is a number from 0 to 100, or a change such as +10.');
    let state;
    try { state = await helper('--sound', change); }
    catch (error) {
      if (!quick || /No speakers/i.test(error.message)) throw refuse(error.message);
      // Some sound drivers only follow the volume keys.
      await quick.pc(action !== 'volume' ? 'volume-mute' : /^[+]/.test(change) ? 'volume-up' : /^-/.test(change) ? 'volume-down' : 'volume-set', Math.abs(Number(change)) || 0);
      return { message: action === 'volume' ? 'The volume keys were pressed.' : 'The mute key was pressed.' };
    }
    return { message: state.muted ? 'The sound is off.' : 'The volume is at ' + state.volume + ' percent.', ...state };
  }
  async function brightness(value) {
    let now;
    try { now = Number(String(await powershell(brightnessScript)).trim()); } catch { now = NaN; }
    if (!Number.isFinite(now)) throw refuse('This display does not let Windows change its brightness. Use the buttons on the monitor.');
    const level = amount(value, now);
    if (!Number.isFinite(level)) throw refuse('Brightness is a number from 0 to 100, or a change such as +10.');
    const after = Number(String(await powershell(setBrightness(level))).trim());
    return { message: 'The brightness is at ' + after + ' percent.', brightness: after };
  }
  async function status() {
    const [power, volume, disk] = await Promise.all([helper('--power').catch(() => null), helper('--sound', 'get').catch(() => null), fs.statfs((process.env.SystemDrive || 'C:') + '\\').catch(() => null)]);
    const gb = bytes => Math.round(bytes / 1024 ** 3 * 10) / 10, connected = online();
    const facts = {
      battery: power?.battery == null ? 'none' : power.battery + '%' + (power.plugged ? ', plugged in' : power.minutes ? ', about ' + (power.minutes >= 90 ? Math.round(power.minutes / 60) + ' hours' : power.minutes + ' minutes') + ' left' : ', not plugged in'),
      ...(disk ? { freeStorage: gb(disk.bavail * disk.bsize) + ' GB of ' + gb(disk.blocks * disk.bsize) + ' GB' } : {}),
      freeMemory: gb(os.freemem()) + ' GB of ' + gb(os.totalmem()) + ' GB', onForHours: Math.round(os.uptime() / 360) / 10,
      ...(typeof connected === 'boolean' ? { internet: connected ? 'connected' : 'not connected' } : {}),
      ...(volume ? { volume: volume.muted ? 'muted' : volume.volume + '%' } : {}), ...(power ? { colours: power.dark ? 'dark' : 'light' } : {}), windows: os.version?.() || os.release()
    };
    const say = { battery: 'Battery', freeStorage: 'Free storage', freeMemory: 'Free memory', onForHours: 'Hours since it started', internet: 'Internet', volume: 'Volume' };
    return { message: Object.entries(say).filter(([key]) => facts[key] !== undefined).map(([key, label]) => label + ': ' + facts[key]).join('. ') + '.', ...facts };
  }
  async function endSession(action, value) {
    const minutes = value == null || value === '' ? 0 : Number(value);
    if (!Number.isFinite(minutes) || minutes < 0 || minutes > 1440) throw refuse('Give the wait in minutes, up to 1440.');
    // Without a forced wait, Windows still lets an app stop this to save its work.
    const go = () => exec('shutdown.exe', [action === 'restart' ? '/r' : '/s', '/t', '0']);
    const what = action === 'restart' ? 'restart' : 'shut down';
    if (ending) cancel(ending);
    ending = null;
    if (!minutes) { await go(); return { message: 'This PC will ' + what + ' now.' }; }
    ending = schedule(() => { ending = null; go().catch(onError); }, minutes * 60000);
    return { message: 'This PC will ' + what + ' in ' + minutes + (minutes === 1 ? ' minute' : ' minutes') + ', if Scold is still open. Say “cancel the shutdown” to stop it.', minutes };
  }
  return {
    list: windows,
    window: (handle, action) => helper('--window', handle, action),
    async run({ action, target, value } = {}) {
      if (!actions.includes(action)) throw refuse('Unknown action.');
      if (platform !== 'win32') throw refuse('This works on Windows only.');
      if (windowActions[action]) return onWindow(action, target);
      if (action === 'windows') { const open = await windows(); return { message: open.length ? open.length + (open.length === 1 ? ' window is' : ' windows are') + ' open: ' + list(open) + '.' : 'No other window is open.', windows: open.slice(0, 40).map(seen) }; }
      if (action === 'status') return status();
      if (['volume', 'mute', 'unmute'].includes(action)) return sound(action, value);
      if (action === 'brightness') return brightness(value);
      if (action === 'dark_mode' || action === 'light_mode') { const { dark } = await helper('--theme', action === 'dark_mode' ? 'dark' : 'light'); return { message: 'Windows now uses ' + (dark ? 'dark' : 'light') + ' colours.', dark }; }
      if (action === 'settings') {
        const page = settingsPage(target);
        if (page === null) throw refuse('Scold does not know the settings page “' + String(target).slice(0, 60) + '”. Use a name such as wifi, bluetooth, display, sound, printers, apps or updates.');
        await openExternal('ms-settings:' + page);
        return { message: page ? 'Opened the Windows settings for ' + normalizeWindowName(target).replace(/ (?:settings?|page|options)$/, '') + '.' : 'Opened Windows Settings.', page: page || 'home' };
      }
      if (action === 'show_desktop') { await quick.pc('desktop'); return { message: 'Here is your desktop.' }; }
      if (action === 'lock') { await quick.pc('lock'); return { message: 'Locked.' }; }
      if (action === 'sleep') {
        // The helper answers only after the PC wakes up, so just an early refusal is waited for.
        const asleep = exec(helperPath(), ['--sleep'], 0); asleep.catch(() => {});
        await Promise.race([asleep, new Promise(resolve => setTimeout(resolve, 1500))]);
        return { message: 'This PC went to sleep.' }; }
      if (action === 'cancel_shutdown') { const had = !!ending; if (had) cancel(ending); ending = null; return { message: had ? 'The shutdown is cancelled.' : 'No shutdown was planned by Scold.' }; }
      return endSession(action, value);
    },
    stop() { if (ending) cancel(ending); ending = null; }
  };
}
module.exports = { createPcControl, settingsPage, matchWindows, actions, readOnly };
