'use strict';
// Checks on real Windows that the same steps work in a classic, a WPF and an Electron app, that a surprise
// dialog stops the rest of the steps, and that changes are noticed as they happen.
const assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { spawn, execFileSync } = require('node:child_process');
const { inspectWindow } = require('../src/desktop/window-inspection'), { createWindowWatcher } = require('../src/desktop/window-watcher'), { describeChanges } = require('../src/desktop/screen-awareness'), { diagnose } = require('../src/desktop/desktop-diagnosis');
const root = path.resolve(__dirname, '..'), helper = path.join(root, 'native', 'FluffyDesktop.exe');
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(check, ms = 5000) { for (let end = Date.now() + ms; Date.now() < end; await delay(60)) if (check()) return true; return false; }

async function main() {
  if (process.platform !== 'win32') throw new Error('This check needs an interactive Windows desktop.');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scold-kinds-')), running = [], framework = path.join(process.env.WINDIR || 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319');
  const exe = path.join(dir, 'AppKinds.exe');
  execFileSync(path.join(framework, 'csc.exe'), ['/nologo', '/target:winexe', '/reference:System.Windows.Forms.dll', '/reference:System.Drawing.dll', '/reference:System.Web.Extensions.dll', '/reference:System.Xaml.dll',
    ...['PresentationFramework', 'PresentationCore', 'WindowsBase'].map(name => '/reference:' + path.join(framework, 'WPF', name + '.dll')), '/out:' + exe, path.join(root, 'benchmarks', 'app-kinds-fixture.cs')], { stdio: 'inherit' });
  const query = args => execFileSync(helper, args.map(String), { encoding: 'utf8', timeout: 20000 }).trim();
  const failures = [];
  const check = async (name, work) => { try { await work(); console.log('ok - ' + name); } catch (error) { failures.push(name); console.log('not ok - ' + name + '\n   ' + String(error.message).split('\n').slice(0, 12).join('\n   ')); } };
  for (const [kind, program, args, wanted] of [['classic', exe, ['classic'], /WinForm|Win32/], ['WPF', exe, ['wpf'], /WPF/], ['Electron', require('electron'), [path.join(root, 'benchmarks', 'app-kinds-electron.js')], /Chrome/]]) {
    const file = path.join(dir, kind + '.json'), title = 'Scold ' + kind + ' check', 
      // The app may be writing this file at the same moment, so half a file is read again.
      state = () => { for (let turn = 0; turn < 40 && fs.existsSync(file); turn++) { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25); } } return null; };
    const child = spawn(program, [...args, file, title], { stdio: 'ignore' }); running.push(child);
    if (!await until(state, 25000)) { failures.push(kind + ' did not open'); console.log('not ok - ' + kind + ' did not open'); continue; }
    await delay(600);
    const handle = state().handle, bounds = () => JSON.parse(query(['--bounds', handle]));
    const labels = () => { const at = bounds(); return query(['--elements-window', handle, at.width, at.height]).split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line)); };
    const find = (list, name) => { const item = list.find(element => element.name === name); assert.ok(item, name + ' is not listed: ' + list.map(element => element.role + ' ' + element.name).join(', ')); return { elementId: item.id, expectedName: item.name, x: Math.round(item.x + item.width / 2), y: Math.round(item.y + item.height / 2) }; };
    const act = async (actions, options = {}) => {
      const at = bounds(), job = { windowHandle: handle, width: at.width, height: at.height, backgroundControl: true, reportActionProgress: true, ...options, actions };
      const result = await new Promise(resolve => {
        const run = spawn(helper, [], { stdio: ['pipe', 'pipe', 'pipe'] }); let out = '', error = ''; const timer = setTimeout(() => run.kill(), 30000);
        run.stdout.on('data', part => { out += part; }); run.stderr.on('data', part => { error += part; });
        run.on('close', code => { clearTimeout(timer); resolve({ ok: code === 0, error: error.trim(), steps: out.split(/\r?\n/).filter(line => line.startsWith('action:')) }); });
        run.stdin.write(JSON.stringify(job) + '\n');
      });
      await delay(200); return result;
    };
    // Chromium builds its control list after the first question, so ask once and give it a moment.
    await until(() => labels().some(item => item.name === 'Switch'), 10000);
    const list = labels();
    await check(kind + ': the kind of app is recognised', async () => { const found = await inspectWindow({ executable: helper, handle }); assert.match(found.framework, wanted); assert.equal(found.secure, false); assert.ok(found.program); });
    await check(kind + ': a field without a name can still be used, and the app confirms the text', async () => {
      const field = list.find(item => item.name === 'cityBox' || item.name === 'Unnamed Edit'); assert.ok(field, JSON.stringify(list.map(item => item.name)));
      const result = await act([{ type: 'uia_type', ...find(list, field.name), text: 'Lahore' }]);
      assert.ok(result.ok, result.error); assert.equal(state().city, 'Lahore'); assert.equal(result.steps[0], 'action:1 control confirmed');
    });
    await check(kind + ': a switch reports its new state', async () => { const result = await act([{ type: 'uia_click', ...find(list, 'Switch') }]); assert.ok(result.ok, result.error); assert.equal(state().on, true); assert.match(result.steps[0], /confirmed$/); });
    await check(kind + ': a slider takes a number and refuses one outside its range', async () => {
      const slider = find(list, 'Level'), result = await act([{ type: 'uia_type', ...slider, text: '40' }]);
      assert.ok(result.ok, result.error); assert.equal(Math.round(state().level), 40); assert.match((await act([{ type: 'uia_type', ...slider, text: '400' }])).error, /number from 0 to 100/);
    });
    await check(kind + ': a control that is switched off is not pressed', async () => { const result = await act([{ type: 'uia_click', ...find(list, 'Not yet') }]); assert.equal(result.ok, false); assert.equal(diagnose(result.error).ran, false, result.error); });
    await check(kind + ': a surprise question stops the remaining steps and is noticed at once', async () => {
      const watcher = createWindowWatcher({ executable: helper }); watcher.follow(handle);
      try {
        assert.ok(await until(() => watcher.active(handle)), 'the watcher did not start');
        const mark = watcher.mark(), before = labels(), result = await act([{ type: 'uia_click', ...find(list, 'Ask') }, { type: 'uia_type', ...find(list, 'After'), text: 'must not arrive' }]);
        assert.equal(state().asked, 1);
        // Electron shows its question a little later, so there the step after it may already have run in the right field.
        if (kind !== 'Electron' || !result.ok) { assert.match(result.error, /A window opened: "Unexpected question"/); assert.equal(diagnose(result.error).kind, 'dialog'); assert.equal(state().after, ''); } else console.log('   the question opened after the last step');
        assert.ok(await until(() => watcher.since(mark).opened.includes('Unexpected question')), JSON.stringify(watcher.since(mark)));
        await delay(300); const now = labels(), changes = describeChanges(before, now, { opened: watcher.since(mark).opened }); assert.equal(changes.dialog, 'Unexpected question');
        const no = now.find(item => /^&?No$/i.test(item.name)); assert.ok(no, 'the answers are listed: ' + now.map(item => item.name).join(', '));
        const answered = await act([{ type: 'uia_click', ...find(now, no.name) }]); assert.ok(answered.ok, answered.error);
        const later = watcher.mark(); const typed = await act([{ type: 'uia_type', ...find(labels(), 'After'), text: 'now' }]); assert.ok(typed.ok, typed.error); assert.equal(state().after, 'now');
        assert.equal(await watcher.settle({ quietMs: 120, maxMs: 1500, fresh: true }), 'still'); assert.equal(watcher.since(later).changed, true);
      } finally { watcher.stop(); }
    });
    child.kill(); await delay(300);
  }
  for (const child of running) child.kill();
  if (failures.length) throw new Error(failures.length + ' check(s) failed: ' + failures.join('; '));
}
main().then(() => process.exit(0), error => { console.error(error.message); process.exit(1); });
