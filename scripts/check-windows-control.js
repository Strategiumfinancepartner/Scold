'use strict';
// Checks on real Windows that Scold types exactly, clicks the right control and
// stays out of password managers. It only touches disposable windows it starts.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, execFileSync } = require('node:child_process');
const { inspectWindow } = require('../src/desktop/window-inspection');
const root = path.resolve(__dirname, '..'), helper = path.join(root, 'native', 'FluffyDesktop.exe');
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

// Reads the helper's picture and counts the points of one colour.
function countColour(png, [red, green, blue]) {
  let at = 8, width, height, size; const parts = [];
  while (at < png.length) { const length = png.readUInt32BE(at), type = png.toString('latin1', at + 4, at + 8), data = png.subarray(at + 8, at + 8 + length);
    if (type === 'IHDR') { width = data.readUInt32BE(0); height = data.readUInt32BE(4); size = data[9] === 6 ? 4 : 3; } else if (type === 'IDAT') parts.push(data);
    at += length + 12; }
  const raw = require('node:zlib').inflateSync(Buffer.concat(parts)), row = width * size, out = Buffer.alloc(row * height); let count = 0;
  for (let y = 0; y < height; y++) { const filter = raw[y * (row + 1)];
    for (let x = 0; x < row; x++) { const i = y * row + x, a = x >= size ? out[i - size] : 0, b = y ? out[i - row] : 0, c = y && x >= size ? out[i - row - size] : 0, p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
      out[i] = raw[y * (row + 1) + 1 + x] + (filter === 1 ? a : filter === 2 ? b : filter === 3 ? (a + b) >> 1 : filter === 4 ? (pa <= pb && pa <= pc ? a : pb <= pc ? b : c) : 0); }
    for (let x = 0; x < row; x += size) if (Math.abs(out[y * row + x] - red) < 12 && Math.abs(out[y * row + x + 1] - green) < 12 && Math.abs(out[y * row + x + 2] - blue) < 12) count++; }
  return count;
}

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
    // The test window rewrites this file as it changes, so a read can land halfway through a write.
    const state = () => {
      for (let i = 0; i < 40; i++) { const seen = read(file); if (seen) return seen; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50); }
      throw new Error(title + ' stopped reporting its state');
    };
    return { state, handle: read(file).handle };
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
    const labels = () => { const bounds = JSON.parse(query(['--bounds', app.handle])); return query(['--elements-window', app.handle, bounds.width, bounds.height]).split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line)); };
    const named = (list, name) => list.find(item => item.name === name);
    const centre = item => ({ x: Math.round(item.x + item.width / 2), y: Math.round(item.y + item.height / 2) });
    const picture = () => execFileSync(helper, ['--capture', app.handle], { timeout: 20000, maxBuffer: 1 << 26 });
    const uia = item => ({ elementId: item.id, expectedName: item.name, ...centre(item) });
    await passed('labels say what is switched on, chosen and typed, but never a password', async () => {
      const list = labels(); assert.match(named(list, 'Bold text').state, /\bon\b/); assert.equal(named(list, 'Size').value, 'Medium'); assert.match(named(list, 'Note').value, /^Line 0 keeps/);
      assert.deepEqual(await act(app, [{ type: 'uia_click', ...uia(named(list, 'Bold text')) }], { backgroundControl: true }), { ok: true, error: '' });
      assert.match(named(labels(), 'Bold text').state, /\boff\b/); assert.doesNotMatch(JSON.stringify(list), /Account password/);
    });
    await passed('a question in front of the window is seen and answered', async () => {
      assert.ok(countColour(picture(), [255, 0, 255]) < 50);
      assert.deepEqual(await act(app, [{ type: 'click', on: 'moreAt' }]), { ok: true, error: '' });
      await delay(500); assert.ok(countColour(picture(), [255, 0, 255]) > 8000, 'the picture shows the question');
      const keep = named(labels(), 'Keep them'); assert.ok(keep, 'its button is listed');
      assert.deepEqual(await act(app, [{ type: 'click', ...centre(keep) }]), { ok: true, error: '' }); assert.equal(app.state().answers, 1);
    });
    await passed('a list that drops down can be used', async () => {
      assert.deepEqual(await act(app, [{ type: 'click', on: 'sizeAt' }]), { ok: true, error: '' }); assert.equal(app.state().open, true);
      assert.deepEqual(await act(app, [{ type: 'key', key: 'ARROWDOWN' }, { type: 'key', key: 'ENTER' }]), { ok: true, error: '' }); assert.equal(app.state().size, 'Large');
      assert.deepEqual(await act(app, [{ type: 'click', on: 'sizeAt' }]), { ok: true, error: '' });
      const place = app.state().sizeAt, bounds = JSON.parse(query(['--bounds', app.handle]));
      assert.deepEqual(await act(app, [{ type: 'click', x: place[0] - bounds.left, y: place[1] - bounds.top + 20 }]), { ok: true, error: '' }); assert.equal(app.state().size, 'Small');
    });
    await passed('a control is still found when the numbers have shifted', async () => {
      const save = uia(named(labels(), 'Save note'));
      assert.deepEqual(await act(app, [{ type: 'uia_click', ...save, elementId: 0 }], { backgroundControl: true }), { ok: true, error: '' }); assert.equal(app.state().clicks, 2);
      assert.match((await act(app, [{ type: 'uia_click', ...save, elementId: 0, expectedName: 'Gone' }], { backgroundControl: true })).error, /control/); assert.equal(app.state().clicks, 2);
    });
    await passed('editing keys work', async () => {
      const keys = (...names) => names.map(key => ({ type: 'key', key }));
      assert.deepEqual(await act(app, [{ type: 'click', on: 'noteAt' }, ...keys('CTRL+HOME', 'CTRL+SHIFT+END'), { type: 'type', text: 'one two' }]), { ok: true, error: '' });
      assert.deepEqual(await act(app, keys('HOME', 'DELETE', 'CTRL+ARROWRIGHT', 'SHIFT+END', 'SHIFT+DELETE', 'SPACE')), { ok: true, error: '' });
      assert.equal(app.state().note, 'ne  '); assert.ok(app.state().deletes >= 1);
    });
    await passed('windows are listed, moved, resized and closed', async () => {
      const list = () => JSON.parse(query(['--windows'])), mine = () => list().find(item => item.handle === app.handle), window = action => JSON.parse(query(['--window', app.handle, action]));
      assert.equal(mine().title, 'Scold control fixture'); assert.equal(mine().program, 'ScoldFixture'); assert.equal(window('minimize').state, 'minimized'); assert.equal(mine().state, 'minimized');
      assert.equal(window('focus').state, 'normal'); assert.equal(mine().front, true); assert.equal(window('maximize').state, 'maximized'); assert.equal(window('restore').state, 'normal');
      assert.equal(window('left').state, 'normal'); const left = JSON.parse(query(['--bounds', app.handle])); window('right'); const right = JSON.parse(query(['--bounds', app.handle]));
      assert.ok(right.left > left.left + 200 && Math.abs(left.width - right.width) < 40, JSON.stringify({ left, right }));
      assert.throws(() => window('explode')); assert.throws(() => query(['--window', '1', 'close']));
      const extra = await open('Extra', 'Spare window', 200); assert.equal(JSON.parse(query(['--window', extra.handle, 'close'])).open, false); assert.ok(!list().some(item => item.handle === extra.handle));
    });
    await passed('Windows colours, power and sound report what is really set', async () => {
      const power = JSON.parse(query(['--power'])); assert.equal(typeof power.plugged, 'boolean');
      assert.equal(JSON.parse(query(['--theme', power.dark ? 'light' : 'dark'])).dark, !power.dark); assert.equal(JSON.parse(query(['--power'])).dark, !power.dark); query(['--theme', power.dark ? 'dark' : 'light']);
      const { createPcControl } = require('../src/main/pc-control'), pc = createPcControl({ helperPath: () => helper, quick: require('../src/main/quick-actions').createQuickActions(), own: 'Fluffy Scold' });
      assert.match((await pc.run({ action: 'status' })).message, /memory/i); assert.match((await pc.run({ action: 'maximize', target: 'control fixture' })).message, /fills the screen/); await pc.run({ action: 'restore', target: 'control fixture' });
      let sound = null; try { sound = JSON.parse(query(['--sound', 'get'])); } catch { console.log('   this machine has no sound device, so the level was not checked'); }
      if (sound) { assert.equal(JSON.parse(query(['--sound', '35'])).volume, 35); assert.equal(JSON.parse(query(['--sound', '+10'])).volume, 45); assert.equal(JSON.parse(query(['--sound', 'mute'])).muted, true); query(['--sound', String(sound.volume)]); }
      else await assert.rejects(pc.run({ action: 'volume', value: '+10' }), /No speakers or headphones/);
    });
    await passed('a new line is added to an open Notepad file without losing what was there', async () => {
      const file = path.join(dir, 'kept.txt'); fs.writeFileSync(file, 'Kept line');
      running.push(spawn('notepad.exe', [file], { stdio: 'ignore' }));
      let handle = '';
      for (let i = 0; i < 40 && !handle; i++) { await delay(250);
        handle = execFileSync('powershell.exe', ['-NoProfile', '-Command', "(Get-Process notepad -ErrorAction SilentlyContinue | Where-Object MainWindowTitle -like 'kept*' | Select-Object -First 1).MainWindowHandle"], { encoding: 'utf8' }).trim(); if (handle === '0') handle = ''; }
      assert.ok(handle, 'Notepad did not open');
      const bounds = JSON.parse(query(['--bounds', handle]));
      const page = query(['--elements-window', handle, bounds.width, bounds.height]).split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line)).find(item => /^(?:document|edit)$/i.test(item.role));
      const at = { x: Math.round(page.x + page.width / 2), y: Math.round(page.y + page.height / 2) };
      assert.deepEqual(await act({ handle }, [{ type: 'uia_type', elementId: page.id, expectedName: page.name, text: '\nMilk', ...at }, { type: 'key', key: 'CTRL+S' }], { backgroundControl: true }), { ok: true, error: '' });
      await delay(500); assert.equal(fs.readFileSync(file, 'utf8').replace(/\r/g, ''), 'Kept line\nMilk');
    });
    await passed('an app opened mid-sentence is used by the task, or closed again on a change of mind', async () => {
      const { createEarlyActions } = require('../src/voice/early-actions'), { createPcControl } = require('../src/main/pc-control'), pc = createPcControl({ helperPath: () => helper });
      const early = createEarlyActions({ find: async name => ({ key: name, name }), windows: pc.list, control: pc.window, settings: async () => {},
        open: async name => { running.push(spawn('notepad.exe', [], { stdio: 'ignore' })); return { opened: name, launchRequested: true }; } });
      const pads = async () => (await pc.list()).filter(item => /^notepad$/i.test(item.program)), before = (await pads()).length;
      const begun = Date.now(), first = await early.start({ kind: 'app', name: 'notepad', sure: true }); console.log('   asked Windows to open it after ' + (Date.now() - begun) + ' ms');
      const back = await early.takeBack(first.id); assert.equal(back.closed, true); await delay(300); assert.equal((await pads()).length, before, 'only the new window was closed');
      await early.start({ kind: 'app', name: 'notepad', sure: true }); assert.equal((await early.reuse('notepad')).startedEarly, true);
      for (let i = 0; i < 20 && (await pads()).length === before; i++) await delay(200); assert.equal((await pads()).length, before + 1, 'it opened once');
    });
    await passed('spoken volume and desktop commands are accepted by Windows', async () => {
      const quick = require('../src/main/quick-actions').createQuickActions();
      for (const [name, value] of [['volume-up'], ['volume-down'], ['volume-set', 30], ['desktop']]) assert.equal(await quick.pc(name, value), true);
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
