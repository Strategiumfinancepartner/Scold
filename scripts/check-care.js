'use strict';
// Checks tidying and freeing space with the real Windows helper and the real Recycle Bin.
// It uses folders of its own. Emptying the bin is tested only on a build machine.
const assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { execFileSync } = require('node:child_process');
const { createSpaceFinder } = require('../src/care/free-space');
const say = value => process.stdout.write(value + '\n');
if (process.platform !== 'win32') { say('SCOLD_CARE_SKIPPED This check needs Windows.'); process.exit(0); }
if (!process.versions.electron) {
  const run = require('node:child_process').spawnSync(require('electron'), [__filename], { encoding: 'utf8', timeout: 90000 });
  process.stdout.write(run.stdout || ''); process.stderr.write(run.stderr || ''); process.exit(run.stdout?.includes('SCOLD_CARE_OK') ? 0 : 1);
}
const { app, shell } = require('electron');
app.whenReady().then(async () => {
  const exe = path.join(__dirname, '..', 'native', 'FluffyCare.exe'), helper = async job => execFileSync(exe, [job], { timeout: 60000 }).toString();
  const drives = (await helper('drives')).trim().split(/\r?\n/); assert.ok(drives.every(name => /^[A-Z]:\\$/.test(name)) && drives.length, drives.join());
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'scold-check-')), temp = path.join(home, 'Temp'); fs.mkdirSync(temp); fs.mkdirSync(path.join(home, 'Downloads'));
  const old = new Date(Date.now() - 40 * 86400000), put = (name, bytes) => { const file = path.join(home, name); fs.writeFileSync(file, Buffer.alloc(bytes, 1)); fs.utimesSync(file, old, old); return file; };
  put('Temp/left.tmp', 9000); const setup = put('Downloads/scold-check-setup.exe', 50000);
  const finder = createSpaceFinder({ home, temp, env: { LOCALAPPDATA: path.join(home, 'local') }, folders: () => [path.join(home, 'Downloads')], helper: job => job === 'drives' ? Promise.resolve('') : helper(job), trash: file => shell.trashItem(file) });
  const scan = await finder.scan(), item = scan.files[0].items[0]; assert.equal(item.name, 'scold-check-setup.exe'); assert.ok(scan.drives[0].free > 0);
  const size = async () => Number((await helper('bin-size')).split(' ')[0]), before = await size();
  const done = await finder.remove({ id: scan.id, kinds: ['temp'], items: [item.id] });
  assert.equal(done.freed, 9000); assert.equal(done.binnedCount, 1); assert.ok(!fs.existsSync(setup)); assert.ok(await size() >= before + 50000, 'the file is in the Recycle Bin');
  if (process.env.CI) { await helper('bin-empty'); assert.equal(await size(), 0); }
  const icons = (await helper('arrange')).trim(); assert.match(icons, /^(?:arranged|none|refused)$/);
  // A real scan of this whole PC, reading only.
  const started = Date.now(), whole = await createSpaceFinder({ home: os.homedir(), temp: os.tmpdir(), folders: () => [path.join(os.homedir(), 'Downloads')], helper, seconds: 30 }).scan();
  fs.rmSync(home, { recursive: true, force: true });
  say('SCOLD_CARE_OK ' + JSON.stringify({ drives, icons, scanMs: Date.now() - started, complete: whole.complete, leftovers: whole.leftovers.map(group => [group.kind, group.bytes]), files: whole.files.map(group => [group.kind, group.items.length]) }));
  app.exit(0);
}).catch(error => { console.error(error); app.exit(1); });
