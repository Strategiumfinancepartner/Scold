'use strict';
// Checks on real Windows that Scold types exactly, clicks the right control and
// stays out of password managers. It only touches disposable windows it starts.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, execFileSync } = require('node:child_process');
const { inspectWindow } = require('../window-inspection');
const root = path.resolve(__dirname, '..'), helper = path.join(root, 'native', 'FluffyDesktop.exe');
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

async function main() {
  if (process.platform !== 'win32') throw new Error('This check needs an interactive Windows desktop.');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scold-control-')), running = [];
  const compiler = path.join(process.env.WINDIR || 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');
  const exe = path.join(dir, 'ScoldFixture.exe');
  execFileSync(compiler, ['/nologo', '/target:winexe', '/reference:System.Windows.Forms.dll', '/reference:System.Drawing.dll',
    '/reference:System.Web.Extensions.dll', '/out:' + exe, path.join(root, 'benchmarks', 'windows-control-fixture.cs')], { stdio: 'inherit' });
  const read = file => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } };
  async function open(name, title, left) {
    const program = path.join(dir, name + '.exe'), file = path.join(dir, name + '.json');
    if (program !== exe) fs.copyFileSync(exe, program);
    running.push(spawn(program, [file, title, String(left)], { stdio: 'ignore' }));
    for (let i = 0; i < 150 && !read(file); i++) await delay(100);
    assert.ok(read(file), title + ' did not open');
    return { state: () => read(file), handle: read(file).handle };
  }
  const query = args => execFileSync(helper, args.map(String), { encoding: 'utf8', timeout: 20000 }).trim();
  async function act(app, actions, options = {}) {
    const bounds = JSON.parse(query(['--bounds', app.handle]));
    const at = point => ({ x: point[0] - bounds.left, y: point[1] - bounds.top });
    const job = { windowHandle: app.handle, width: bounds.width, height: bounds.height, ...options,
      actions: actions.map(({ on, ...action }) => on ? { ...action, ...at(app.state()[on]) } : action) };
    const result = await new Promise(resolve => {
      const child = spawn(helper, [], { stdio: ['pipe', 'pipe', 'pipe'] });
      let error = '';
      const timer = setTimeout(() => child.kill(), 60000);
      child.stderr.on('data', chunk => { error += chunk; });
      child.stdout.resume();
      child.on('close', code => { clearTimeout(timer); resolve({ ok: code === 0, error: error.trim() }); });
      child.stdin.write(JSON.stringify(job) + '\n');
    });
    await delay(250);
    return result;
  }
  const passed = async (name, work) => { await work(); console.log('ok - ' + name); };
  try {
    const app = await open('ScoldFixture', 'Scold control fixture', 40);
    const long = Array.from({ length: 40 }, (_, i) => 'Line ' + i + ' keeps every letter, aabbccdd.').join(' ');
    const mixed = 'Hello, wörld! 100% اردو नमस्ते 😀 aaaa bbbb '.repeat(5);
    await passed('long text arrives exactly in a text box', async () => {
      assert.deepEqual(await act(app, [{ type: 'click', on: 'noteAt' }, { type: 'type', text: long + '\nSecond line' }]), { ok: true, error: '' });
      assert.equal(app.state().note, long + '\r\nSecond line');
    });
    await passed('single key presses arrive exactly, in every script', async () => {
      assert.deepEqual(await act(app, [{ type: 'click', on: 'keysAt' }, { type: 'type', text: mixed }]), { ok: true, error: '' });
      assert.equal(app.state().keys, mixed);
    });
    await passed('one click presses the button once', async () => {
      assert.deepEqual(await act(app, [{ type: 'click', on: 'saveAt' }]), { ok: true, error: '' });
      assert.equal(app.state().clicks, 1);
    });
    await passed('password fields are not listed and never typed into', async () => {
      const labels = query(['--elements-window', app.handle, 10000, 10000]);
      assert.match(labels, /Save note/); assert.doesNotMatch(labels, /Account password/);
      const result = await act(app, [{ type: 'click', on: 'secretAt' }, { type: 'type', text: 'abc' }]);
      assert.match(result.error, /password field/); assert.equal(app.state().secret, 0);
    });
    await passed('terminals need a review before typing', async () => {
      const terminal = await open('mintty', 'Terminal fixture', 40);
      assert.equal((await inspectWindow({ executable: helper, handle: terminal.handle })).terminal, true);
      const steps = [{ type: 'click', on: 'noteAt' }, { type: 'type', text: 'dir' }];
      assert.match((await act(terminal, steps)).error, /terminal is in front/); assert.equal(terminal.state().note, '');
      assert.deepEqual(await act(terminal, steps, { allowTerminal: true }), { ok: true, error: '' });
      assert.equal(terminal.state().note, 'dir');
    });
    await passed('password managers are found, hidden and refused', async () => {
      const display = { x: 0, y: 0, width: 4000, height: 3000 };
      assert.deepEqual((await inspectWindow({ executable: helper, handle: app.handle, display })).areas, []);
      const manager = await open('Bitwarden', 'My vault', 500);
      const found = await inspectWindow({ executable: helper, handle: manager.handle, display });
      assert.equal(found.private, true);
      const bounds = JSON.parse(query(['--bounds', manager.handle]));
      const area = found.areas.reduce((total, item) => total + item.width * item.height, 0);
      assert.equal(area, bounds.width * bounds.height);
      assert.throws(() => query(['--capture', manager.handle]));
      assert.equal(query(['--elements-window', manager.handle, 10000, 10000]), '');
      assert.match((await act(manager, [{ type: 'click', on: 'saveAt' }])).error, /password managers/);
      assert.equal(manager.state().clicks, 0);
    });
  } finally { for (const child of running) child.kill(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
