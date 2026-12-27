'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { createTidier, checkedGroups, folderName } = require('../src/care/tidy-files'), { createSpaceFinder, junkRoots } = require('../src/care/free-space');
const { mayRunAtOnce, named } = require('../src/ui/pc-care-ui'), { planIssue } = require('../src/ai/plan-validation');
const folder = () => fs.mkdtempSync(path.join(os.tmpdir(), 'scold-care-'));
const put = (root, name, content = name) => { const file = path.join(root, name); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, content); return file; };
const tree = root => fs.readdirSync(root, { recursive: true }).map(name => name.replaceAll('\\', '/')).sort();
function desk(answer) {
  const root = folder(), store = folder(), asked = [];
  for (const name of ['trip plan.docx', 'trip photo.jpg', 'invoice 1.pdf', 'invoice 2.pdf', 'odd.xyz', 'Game.lnk', '.hidden', 'desktop.ini']) put(root, name);
  put(root, 'Trips/trip photo.jpg', 'older');
  const tidier = createTidier({ places: () => ({ desktop: root }), journal: path.join(store, 'undo.json'), ask: async (_rules, content) => { asked.push(content); return typeof answer === 'function' ? answer(JSON.parse(content).items) : answer; } });
  return { root, tidier, asked };
}
const number = (items, name) => Number(items.find(item => item.endsWith(name)).split(' ')[0]);
const grouped = items => JSON.stringify({ groups: [{ folder: 'trips', items: [number(items, 'trip plan.docx'), number(items, ' trip photo.jpg')] }, { folder: 'Invoices', items: [number(items, 'invoice 1.pdf'), number(items, 'invoice 2.pdf')] }] });

test('sorts by meaning, keeps both files of one name, and puts everything back', async () => {
  const { root, tidier, asked } = desk(grouped), before = tree(root), plan = await tidier.plan({});
  assert.deepEqual(plan.groups.map(group => [group.folder, group.existing, group.items.length]), [['Trips', true, 2], ['Invoices', false, 2]]);
  assert.ok(!/Game|hidden|desktop\.ini|scold-care/.test(asked[0]), 'shortcuts, hidden files and the path are not sent');
  assert.deepEqual(tree(root), before, 'looking changes nothing');
  const keep = [plan.groups[1].items[1].id], done = await tidier.apply({ id: plan.id, keep });
  assert.equal(done.moved, 3); assert.ok(fs.existsSync(path.join(root, 'invoice 2.pdf')), 'an unticked file stays');
  assert.equal(fs.readFileSync(path.join(root, 'Trips/trip photo.jpg'), 'utf8'), 'older'); assert.ok(fs.existsSync(path.join(root, 'Trips/trip photo (2).jpg')));
  await assert.rejects(tidier.apply({ id: plan.id }), /out of date/);
  assert.equal((await tidier.undo()).restored, 3); assert.deepEqual(tree(root), before); assert.equal((await tidier.undo()).restored, 0);
});
test('undo never replaces a file that took the old place', async () => {
  const { root, tidier } = desk(grouped), plan = await tidier.plan({}); await tidier.apply({ id: plan.id }); put(root, 'trip plan.docx', 'new one');
  const back = await tidier.undo(); assert.equal(back.failed.length, 1); assert.equal(fs.readFileSync(path.join(root, 'trip plan.docx'), 'utf8'), 'new one'); assert.ok(fs.existsSync(path.join(root, 'Trips/trip plan.docx')));
  fs.rmSync(path.join(root, 'trip plan.docx')); assert.equal((await tidier.undo()).restored, 1, 'the rest can be put back later');
});
test('falls back to file types when the model fails', async () => {
  const { tidier } = desk(() => { throw Error('offline'); }), plan = await tidier.plan({}); assert.equal(plan.by, 'type'); assert.deepEqual(plan.groups.map(group => group.folder), ['Documents']);
});
test('a model answer cannot leave the folder, use a number twice or nest a folder in itself', () => {
  const items = [{ id: 0, name: 'a.txt' }, { id: 1, name: 'b.txt' }, { id: 2, name: 'Work', folder: true }, { id: 3, name: 'c.txt' }];
  assert.deepEqual([folderName('CON'), folderName('a/b: c.'), folderName('...')], ['', 'a b c', '']);
  assert.ok(!/[\\/]|^\./.test(folderName('..\\..\\Windows')));
  const groups = checkedGroups({ groups: [{ folder: 'Work', items: [0, 0, 2, 99, '1'] }, { folder: 'New', items: [0, 1, 3] }, { folder: 'a.txt', items: [1, 3] }] }, items);
  assert.deepEqual(groups.map(group => [group.folder, group.items.map(item => item.id)]), [['Work', [0]], ['New', [1, 3]]]);
});

function disk({ helper } = {}) {
  const home = path.join(folder(), 'Users', 'me'), temp = path.join(home, 'AppData', 'Local', 'Temp'), old = new Date(Date.now() - 40 * 86400000), trashed = [];
  const stale = file => { fs.utimesSync(file, old, old); return file; };
  stale(put(temp, 'x/old.tmp', 'x'.repeat(5000))); put(temp, 'fresh.tmp', 'in use'); stale(put(home, 'AppData/Local/Google/Chrome/User Data/Default/Cache/f_1', 'c'.repeat(3000)));
  put(home, 'AppData/Local/Google/Chrome/User Data/Default/Login Data', 'secret');
  stale(put(home, 'Downloads/setup.exe', 'i'.repeat(2000))); put(home, 'Downloads/new-setup.exe', 'i'.repeat(2000));
  const big = 'v'.repeat(2 * 1048576); stale(put(home, 'Videos/holiday film.mp4', big)); put(home, 'Desktop/holiday film copy.mp4', big); put(home, 'Documents/other.mp4', 'w'.repeat(2 * 1048576));
  put(home, 'Documents/mail.pst', 'p'.repeat(4 * 1048576)); put(home, 'code/node_modules/lib.zip', big); put(path.dirname(home), 'someone/their.mp4', big);
  const finder = createSpaceFinder({ home, temp, env: {}, seconds: 10, largeBytes: 2 * 1048576, folders: () => ['Downloads', 'Desktop', 'Documents', 'Videos'].map(name => path.join(home, name)),
    helper: helper || (async job => ({ drives: '', 'bin-size': '700 2', 'bin-empty': '0' })[job]), trash: async file => { trashed.push(path.basename(file)); fs.rmSync(file); } });
  return { home, temp, finder, trashed };
}
const only = ['temp', 'browser_cache', 'crash_reports', 'recycle_bin'];
test('clears leftovers and nothing that is in use or private', async () => {
  const { home, temp, finder } = disk(), scan = await finder.scan({ only });
  assert.deepEqual(scan.leftovers.map(group => [group.kind, group.bytes]), [['temp', 5000], ['browser_cache', 3000], ['crash_reports', 0], ['recycle_bin', 700]]);
  const done = await finder.remove({ id: scan.id, kinds: ['temp', 'browser_cache', 'recycle_bin'] });
  assert.equal(done.freed, 8700); assert.deepEqual(fs.readdirSync(temp), ['fresh.tmp']); assert.ok(fs.existsSync(path.join(home, 'AppData/Local/Google/Chrome/User Data/Default/Login Data')));
  await assert.rejects(finder.remove({ id: 'other' }), /out of date/);
});
test('finds copies, large files and old installers, and only ever recycles them', async () => {
  const { home, finder, trashed } = disk({ helper: async () => { throw Error('no helper'); } });
  const scan = await finder.scan(), names = kind => scan.files.find(group => group.kind === kind).items.filter(item => item.folder.startsWith(home)).map(item => item.name).sort();
  assert.deepEqual(names('old_installers'), ['setup.exe']); assert.deepEqual(names('duplicates'), ['holiday film copy.mp4'], 'the oldest one is kept'); assert.deepEqual(names('large_files'), ['holiday film.mp4', 'other.mp4']);
  assert.ok(!JSON.stringify(scan).includes('their.mp4') && !JSON.stringify(scan).includes('node_modules'));
  const all = scan.files.flatMap(group => group.items), id = name => all.find(item => item.name === name && item.folder.startsWith(home)).id;
  fs.appendFileSync(path.join(home, 'Documents/other.mp4'), 'changed'); fs.rmSync(path.join(home, 'Videos/holiday film.mp4'));
  const done = await finder.remove({ id: scan.id, items: [id('setup.exe'), id('other.mp4'), id('holiday film copy.mp4'), 'C:\\Windows'] });
  assert.deepEqual(trashed, ['setup.exe']); assert.deepEqual(done.failed.map(item => item.reason), ['it changed since the scan', 'the other copy is gone']); assert.equal(done.freed, 0);
});
test('an unusual TEMP setting is left alone', () => { for (const temp of ['C:\\', '/', '/home/me/Documents', '/tmp']) assert.deepEqual(junkRoots({}, '/home/me', temp).temp, []); });
test('removes at once only when leftovers were asked for in plain words', () => {
  assert.ok(mayRunAtOnce('Delete the temp files', { remove: ['temp'] }));
  for (const [request, args] of [['How much space can I free?', { remove: ['temp'] }], ['Delete my duplicates', { remove: ['duplicates'] }], ['Empty the bin', { remove: ['recycle_bin'] }], ['Show temp files but do not delete them', { remove: ['temp'] }], ['Delete temp and film', { remove: ['temp'], names: ['film'] }], ['Clean my PC', {}]]) assert.ok(!mayRunAtOnce(request, args), request);
  assert.deepEqual(named([{ name: 'Holiday-Film.mp4' }, { name: 'filming.mp4' }], ['holiday film']).length, 1);
});
test('plans for tidying and clean-up are checked', () => {
  const issue = (tool, args) => planIssue({ route: 'tools', reply: 'ok', steps: [{ tool, args }] });
  assert.equal(issue('tidy_files', { folder: 'desktop' }), ''); assert.equal(issue('free_space', { remove: ['temp'] }), '');
  assert.ok(issue('tidy_files', { folder: 'C:\\Windows' })); assert.ok(issue('free_space', { remove: ['documents'] }));
});

test('a dragged cloud follows the pointer and stays on its screen', () => {
  const load = require('node:module')._load; require('node:module')._load = function (name, ...rest) { return name === 'electron' ? {} : load.call(this, name, ...rest); };
  try {
    const { dragBounds } = require('../src/main/companion-config'), size = { width: 120, height: 138 }, area = { x: -1920, y: 0, width: 1920, height: 1040 };
    assert.deepEqual(dragBounds({ x: -900, y: 500 }, { x: 60, y: 70 }, size, area), { ...size, x: -960, y: 430 });
    assert.deepEqual(dragBounds({ x: -5, y: 1039 }, { x: 60, y: 70 }, size, area), { ...size, x: -120, y: 902 });
  } finally { require('node:module')._load = load; }
});
