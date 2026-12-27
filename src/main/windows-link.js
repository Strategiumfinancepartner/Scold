'use strict';
// Scold's places in Windows: starting at sign-in, “Ask Scold” when a file is right-clicked,
// and tasks on the taskbar icon. Everything belongs to this Windows user, needs no
// administrator, and is removed by the uninstaller.
const { execFile } = require('node:child_process');
const types = ['txt', 'md', 'csv', 'json', 'docx', 'pdf', 'xlsx', 'pptx'];
const START_NAME = 'Fluffy Scold';
const menuKey = type => 'HKCU\\Software\\Classes\\SystemFileAssociations\\.' + type + '\\shell\\Scold';
const runFile = (file, args) => new Promise((resolve, reject) => execFile(file, args, { windowsHide: true, timeout: 10000 }, (error, stdout) => error ? reject(error) : resolve(String(stdout))));

// What Scold was opened for. It only fills in the message box or opens something: another
// program can start Scold with these words too, so nothing is ever sent by them.
function launchRequest(argv = []) {
  const items = argv.map(String), file = (items.find(item => item.startsWith('--ask-file=')) || '').slice(11);
  if (file) return /^[a-z]:\\[^\0\r\n]{1,1000}$/i.test(file) ? { type: 'file', path: file } : { type: 'notice', text: 'Copy this file to a folder on this PC first, then ask Scold about it.' };
  if (items.includes('--talk')) return { type: 'talk' };
  if (items.includes('--tidy')) return { type: 'draft', text: 'Tidy up my desktop' };
  if (items.includes('--summary')) return { type: 'draft', text: 'What did I miss? Check my unread email and today’s calendar.' };
  return null;
}
function createWindowsLink({ app, available = false, executable = process.execPath, run = runFile } = {}) {
  const command = '"' + executable + '" "--ask-file=%1"';
  const hasMenu = async () => { try { return (await run('reg.exe', ['query', menuKey('txt') + '\\command', '/ve'])).includes(executable); } catch { return false; } };
  const startsWithWindows = () => app.getLoginItemSettings({ name: START_NAME, path: executable, args: ['--at-sign-in'] }).openAtLogin === true;
  async function setMenu(on) {
    for (const type of types) {
      if (!on) { await run('reg.exe', ['delete', menuKey(type), '/f']).catch(() => {}); continue; }
      await run('reg.exe', ['add', menuKey(type), '/ve', '/d', 'Ask Scold', '/f']);
      await run('reg.exe', ['add', menuKey(type), '/v', 'Icon', '/d', '"' + executable + '"', '/f']);
      await run('reg.exe', ['add', menuKey(type) + '\\command', '/ve', '/d', command, '/f']);
    }
  }
  return {
    async status() { return available ? { available: true, startup: startsWithWindows(), menu: await hasMenu() } : { available: false, startup: false, menu: false }; },
    async set(name, on) {
      if (!available) throw new Error('This works in the installed Windows app.');
      if (name === 'startup') app.setLoginItemSettings({ openAtLogin: on === true, name: START_NAME, path: executable, args: ['--at-sign-in'] });
      else if (name === 'menu') await setMenu(on === true);
      else throw new Error('Unknown Windows option.');
      const now = await this.status();
      if (now[name] !== (on === true)) throw new Error('Windows did not keep this setting. It may be turned off in Windows Settings under Apps, Startup.');
      return now;
    },
    taskbar() {
      if (!available) return false;
      const task = (title, description, args) => ({ program: executable, arguments: args, iconPath: executable, iconIndex: 0, title, description });
      return app.setUserTasks([task('Talk to Scold', 'Start speaking', '--talk'), task('Tidy up my desktop', 'Write this request, ready to send', '--tidy'), task('What did I miss?', 'Write a request for a summary, ready to send', '--summary')]);
    }
  };
}
module.exports = { createWindowsLink, launchRequest, menuKey, types, START_NAME };
