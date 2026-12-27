'use strict';
// Finds what fills the disk and removes what the user chose. Leftovers that programs make again
// are deleted. The user's own files only ever go to the Recycle Bin. Everything stays on this PC:
// no name or path from here is sent to a model.
const fs = require('node:fs/promises'), path = require('node:path'), { createHash, randomUUID } = require('node:crypto');
const DAY = 86400000, MB = 1048576;
const skipFolders = new Set(['windows', 'program files', 'program files (x86)', 'programdata', 'appdata', 'application data', 'system volume information', 'recovery', 'perflogs', 'msocache', 'config.msi', 'windowsapps',
  'node_modules', 'steamapps', 'steamlibrary', 'xboxgames', 'epic games', 'riot games', 'gog games', 'venv', 'site-packages', 'virtual machines', 'virtualbox vms']);
const skipFolder = name => /^[.$]/.test(name) || skipFolders.has(name.toLowerCase());
// In use by Windows or an app even when it looks like a loose file.
const keepFile = /\.(?:sys|dll|vhdx?|vmdk|vdi|avhdx?|pst|ost|db|sqlite|mdb|accdb|kdbx|lnk)$/i;
const copyType = /\.(?:pdf|docx?|xlsx?|pptx?|jpe?g|png|heic|gif|webp|tiff?|raw|psd|mp4|mov|mkv|avi|webm|wmv|mp3|wav|flac|m4a|zip|rar|7z|iso|exe|msi)$/i;
const installer = /\.(?:exe|msi|msix|iso)$/i;
const junk = { temp: 'Temporary files', browser_cache: 'Browser caches', crash_reports: 'Crash reports' };
const personal = { old_installers: 'Old installers', duplicates: 'Duplicate files', large_files: 'Large files' };
const categories = [...Object.keys(junk), 'recycle_bin', ...Object.keys(personal)];
// A cloud-only file takes no room here, and reading it would download it.
const onDisk = info => info.blocks == null || info.blocks > 0;

async function walk(roots, { visit, until, stopped, skip = skipFolder, width = 24 }) {
  const queue = [...roots], seen = new Set(); let complete = true;
  const worker = async () => {
    for (;;) {
      if (stopped()) return;
      if (Date.now() > until) { if (queue.length) complete = false; return; }
      const folder = queue.shift(); if (!folder) return;
      const key = path.resolve(folder).toLowerCase(); if (seen.has(key)) continue; seen.add(key);
      let entries; try { entries = await fs.readdir(folder, { withFileTypes: true }); } catch { continue; }
      for (const entry of entries) {
        const full = path.join(folder, entry.name);
        if (entry.isSymbolicLink()) continue;
        if (entry.isDirectory()) { if (!skip(entry.name, full)) queue.push(full); }
        else if (entry.isFile()) { try { await visit(full, await fs.lstat(full)); } catch {} }
      }
    }
  };
  // Workers stop on an empty queue, so go on until none of them left work behind.
  while (queue.length && !stopped() && Date.now() <= until) await Promise.all(Array.from({ length: width }, worker));
  return complete && !queue.length;
}
async function fingerprint(file, size, until) {
  const handle = await fs.open(file, 'r');
  try {
    const hash = createHash('sha256'), part = Buffer.alloc(4 * MB);
    for (let at = 0; at < size;) { if (Date.now() > until) return ''; const { bytesRead } = await handle.read(part, 0, part.length, at); if (!bytesRead) return ''; hash.update(part.subarray(0, bytesRead)); at += bytesRead; }
    return hash.digest('hex');
  } finally { await handle.close(); }
}
function junkRoots(env, home, temp) {
  const local = env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
  return {
    // TEMP can be set to anything. Only a folder that is plainly for temporary files is touched,
    // and never one directly on a drive, such as C:\Temp, where people keep files of their own.
    temp: /(?:^|[\\/])te?mp(?:[\\/]|$)/i.test(temp) && path.relative(path.parse(path.resolve(temp)).root, path.resolve(temp)).split(path.sep).length > 1 ? [temp] : [],
    crash_reports: [path.join(local, 'CrashDumps')],
    browsers: [['Google', 'Chrome'], ['Microsoft', 'Edge'], ['BraveSoftware', 'Brave-Browser']].map(parts => path.join(local, ...parts, 'User Data')), firefox: path.join(local, 'Mozilla', 'Firefox', 'Profiles')
  };
}
async function cacheRoots(roots) {
  const found = [], children = async folder => (await fs.readdir(folder, { withFileTypes: true }).catch(() => [])).filter(entry => entry.isDirectory()).map(entry => path.join(folder, entry.name));
  for (const browser of roots.browsers) for (const profile of await children(browser)) if (/^(?:Default|Profile \d+)$/.test(path.basename(profile))) for (const name of ['Cache', 'Code Cache', 'GPUCache']) found.push(path.join(profile, name));
  for (const profile of await children(roots.firefox)) found.push(path.join(profile, 'cache2'));
  return found;
}
function createSpaceFinder({ home, folders, temp, env = process.env, helper = async () => '', trash, seconds = 45, now = Date.now, largeBytes = 100 * MB, onProgress = () => {} }) {
  let last = null, run = 0;
  const drives = async () => {
    const names = String(await helper('drives').catch(() => '')).split(/\r?\n/).map(line => line.trim()).filter(line => /^[A-Z]:\\$/i.test(line));
    return names;
  };
  const room = async root => { try { const info = await fs.statfs(root); return { drive: root, free: info.bavail * info.bsize, total: info.blocks * info.bsize }; } catch { return null; } };
  const measure = async (roots, minAge, until, stopped) => {
    const files = []; let bytes = 0;
    await walk(roots, { until, stopped, skip: () => false, visit: (file, info) => { if (now() - info.mtimeMs < minAge) return; bytes += info.size; files.push(file); } });
    return { files, bytes };
  };
  async function scan({ only = null } = {}) {
    const mine = ++run, stopped = () => mine !== run, until = Date.now() + seconds * 1000, wants = name => !only || only.includes(name);
    const roots = junkRoots(env, home, temp), groups = {}, items = new Map(); let complete = true, looked = 0;
    onProgress('Looking for leftovers…');
    if (wants('temp')) groups.temp = await measure(roots.temp, 2 * DAY, until, stopped);
    if (wants('browser_cache')) groups.browser_cache = await measure(await cacheRoots(roots), 0, until, stopped);
    if (wants('crash_reports')) groups.crash_reports = await measure(roots.crash_reports, 0, until, stopped);
    if (wants('recycle_bin')) { const [bytes, count] = String(await helper('bin-size').catch(() => '')).trim().split(/\s+/).map(Number); groups.recycle_bin = { bytes: bytes || 0, count: count || 0 }; }
    const list = await drives();
    if (Object.keys(personal).some(wants)) {
      const large = [], sizes = new Map(), old = [], usersRoot = path.dirname(home).toLowerCase(), own = [home, path.join(path.dirname(home), 'Public')].map(name => name.toLowerCase());
      complete = await walk([...folders(), home, ...list], { until, stopped,
        skip: (name, full) => skipFolder(name) || path.dirname(full).toLowerCase() === usersRoot && !own.includes(full.toLowerCase()),
        visit: (file, info) => {
          if (++looked % 5000 === 0) onProgress('Checked ' + looked.toLocaleString('en-US') + ' files…');
          if (keepFile.test(file) || !info.size || !onDisk(info)) return;
          const item = { path: file, size: info.size, time: info.mtimeMs, ino: info.ino };
          if (installer.test(file) && folders().slice(0, 2).some(folder => path.dirname(file) === folder) && now() - info.mtimeMs > 14 * DAY) { old.push(item); return; }
          if (info.size >= largeBytes) large.push(item);
          if (info.size >= MB && copyType.test(file)) sizes.set(info.size, [...(sizes.get(info.size) || []), item]);
        } });
      if (stopped()) throw new Error('The scan was stopped.');
      const put = (kind, item, note = '') => { const id = randomUUID(); items.set(id, { ...item, id, kind, note }); };
      for (const item of old) put('old_installers', item);
      const copies = new Set();
      if (wants('duplicates')) {
        onProgress('Comparing files of the same size…');
        const compareUntil = Date.now() + Math.min(20, seconds) * 1000;
        for (const same of [...sizes.values()].filter(group => group.length > 1).sort((a, b) => b[0].size - a[0].size)) {
          if (stopped()) throw new Error('The scan was stopped.');
          if (Date.now() > compareUntil) { complete = false; break; }
          const marks = new Map();
          for (const item of same) { const mark = await fingerprint(item.path, item.size, compareUntil).catch(() => ''); if (mark) marks.set(mark, [...(marks.get(mark) || []), item]); }
          for (const group of marks.values()) {
            // Two names for one file on disk free nothing, so they count once.
            const files = [...new Map(group.map(item => [item.ino || item.path, item])).values()].sort((a, b) => a.time - b.time || a.path.length - b.path.length);
            for (const item of files.slice(1)) { copies.add(item.path); put('duplicates', { ...item, original: files[0] }, 'Same as ' + files[0].path); }
          }
        }
      }
      for (const item of large) if (!copies.has(item.path)) put('large_files', item);
    }
    if (stopped()) throw new Error('The scan was stopped.');
    last = { id: randomUUID(), groups, items };
    const view = kind => [...items.values()].filter(item => item.kind === kind).sort((a, b) => b.size - a.size).slice(0, 60).map(item => ({ id: item.id, name: path.basename(item.path), folder: path.dirname(item.path), size: item.size, time: item.time, note: item.note }));
    return { id: last.id, complete, drives: (await Promise.all((list.length ? list : [path.parse(home).root]).map(room))).filter(Boolean),
      leftovers: [...Object.keys(junk), 'recycle_bin'].filter(kind => groups[kind]).map(kind => ({ kind, label: junk[kind] || 'Recycle Bin', bytes: groups[kind].bytes, count: groups[kind].count ?? groups[kind].files.length })),
      files: Object.keys(personal).filter(wants).map(kind => ({ kind, label: personal[kind], items: view(kind) })) };
  }
  async function remove({ id, kinds = [], items = [] } = {}) {
    if (!last || last.id !== id) throw new Error('This list is out of date. Ask Scold to look again.');
    const result = { freed: 0, binned: 0, binnedCount: 0, skipped: 0, failed: [] };
    // The bin is emptied first, so files chosen now can still be brought back.
    if (kinds.includes('recycle_bin') && last.groups.recycle_bin?.bytes) {
      try { await helper('bin-empty'); result.freed += last.groups.recycle_bin.bytes; } catch { result.failed.push({ name: 'Recycle Bin', reason: 'Windows could not empty it' }); }
    }
    for (const kind of Object.keys(junk)) if (kinds.includes(kind) && last.groups[kind]) {
      const folders = new Set();
      for (const file of last.groups[kind].files) {
        try { const info = await fs.lstat(file); if (!info.isFile()) continue; await fs.unlink(file); result.freed += info.size; folders.add(path.dirname(file)); } catch { result.skipped++; }
      }
      if (kind === 'temp') for (const folder of [...folders].sort((a, b) => b.length - a.length)) if (path.resolve(folder) !== path.resolve(temp)) await fs.rmdir(folder).catch(() => {});
    }
    for (const itemId of items) {
      const item = last.items.get(itemId); if (!item) continue;
      const name = path.basename(item.path), same = async (file, size, time) => { const info = await fs.lstat(file); return info.isFile() && info.size === size && info.mtimeMs === time; };
      try {
        if (!await same(item.path, item.size, item.time)) throw new Error('it changed since the scan');
        if (item.original && !await same(item.original.path, item.original.size, item.original.time).catch(() => false)) throw new Error('the other copy is gone');
        await trash(item.path); last.items.delete(itemId); result.binned += item.size; result.binnedCount++;
      } catch (error) { result.failed.push({ name, reason: error.code === 'ENOENT' ? 'it is no longer there' : /since the scan|copy is gone/.test(error.message) ? error.message : 'it is open or protected' }); }
    }
    for (const kind of kinds) delete last.groups[kind];
    return result;
  }
  return { scan, remove, cancel: () => { run++; } };
}
module.exports = { createSpaceFinder, categories, junk, personal, junkRoots };
