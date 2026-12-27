'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { createWindowsLink, launchRequest, menuKey, types, START_NAME } = require('../src/main/windows-link');

test('a file, a taskbar task or nothing is read from how Scold was opened', () => {
  assert.deepEqual(launchRequest(['Scold.exe', '--allow-file-access', '--ask-file=C:\\My files\\Plan 1.docx']), { type: 'file', path: 'C:\\My files\\Plan 1.docx' });
  for (const odd of ['\\\\server\\share\\a.txt', 'https://x.example/a.txt', '..\\a.txt', 'C:\\a\nb.txt']) assert.equal(launchRequest(['--ask-file=' + odd]).type, 'notice', odd);
  assert.equal(launchRequest(['--talk']).type, 'talk'); assert.equal(launchRequest(['--tidy']).type, 'draft'); assert.equal(launchRequest(['Scold.exe', '--at-sign-in']), null);
});
function pretend() {
  const keys = new Map(); let startup = null, tasks = [];
  const run = async (_file, [verb, key, ...rest]) => {
    if (verb === 'add') { keys.set(key + (rest[0] === '/v' ? ':' + rest[1] : ''), rest[rest.indexOf('/d') + 1]); return ''; }
    if (verb === 'delete') { for (const name of [...keys.keys()]) if (name.startsWith(key)) keys.delete(name); return ''; }
    if (!keys.has(key)) throw Error('not found'); return keys.get(key);
  };
  const app = { getLoginItemSettings: () => ({ openAtLogin: startup === true }), setLoginItemSettings: value => { startup = value.openAtLogin; }, setUserTasks: list => { tasks = list; return true; } };
  return { keys, tasks: () => tasks, link: options => createWindowsLink({ app, run, available: true, executable: 'C:\\Apps\\Fluffy Scold.exe', ...options }) };
}
test('the switches write only to this user, report what is really set, and undo themselves', async () => {
  const pc = pretend(), link = pc.link();
  assert.deepEqual(await link.status(), { available: true, startup: false, menu: false });
  assert.equal((await link.set('menu', true)).menu, true); assert.equal(pc.keys.get(menuKey('pdf') + '\\command'), '"C:\\Apps\\Fluffy Scold.exe" "--ask-file=%1"'); assert.ok([...pc.keys.keys()].every(key => key.startsWith('HKCU\\')));
  assert.equal((await link.set('menu', false)).menu, false); assert.equal(pc.keys.size, 0); assert.equal((await link.set('startup', true)).startup, true);
  assert.equal(link.taskbar(), true); assert.ok(pc.tasks().every(task => launchRequest([task.arguments])));
  await assert.rejects(pc.link({ available: false }).set('menu', true), /installed Windows app/); assert.equal(pc.link({ available: false }).taskbar(), false);
});
test('the uninstaller removes everything the switches can add, but not during an update', () => {
  const script = fs.readFileSync(path.join(__dirname, '..', 'build', 'installer.nsh'), 'utf8');
  for (const type of types) assert.ok(script.includes(menuKey(type).slice(5)), type);
  assert.ok(script.includes('CurrentVersion\\Run" "' + START_NAME + '"')); assert.match(script, /\$\{ifNot\} \$\{isUpdated\}/);
});
