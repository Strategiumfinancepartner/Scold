'use strict';
// Installs the packaged NSIS build into a unique temporary folder and checks
// clean first launch, local onboarding/key persistence, and restart persistence.
const fs = require('node:fs');
const path = require('node:path');
const { spawn, execFileSync } = require('node:child_process');
const { createWindowsLink, menuKey, types } = require('../src/main/windows-link');

const root = path.resolve(__dirname, '..');
const work = path.join(root, 'work');
const installerArg = process.argv.find(arg => arg.startsWith('--installer='))?.slice('--installer='.length);
const installer = path.resolve(root, installerArg || 'dist/Scold-Setup.exe');
const timeoutMs = 180000;

function run(file, args, timeout = timeoutMs) {
  return new Promise((resolve, reject) => {
    const child = spawn(file, args, { cwd: root, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '', stderr = '', expired = false;
    const timer = setTimeout(() => { expired = true; child.kill(); }, timeout);
    child.stdout.setEncoding('utf8'); child.stderr.setEncoding('utf8');
    child.stdout.on('data', chunk => { stdout = (stdout + chunk).slice(-12000); });
    child.stderr.on('data', chunk => { stderr = (stderr + chunk).slice(-4000); });
    child.once('error', error => { clearTimeout(timer); reject(error); });
    child.once('close', code => {
      clearTimeout(timer);
      if (expired) return reject(new Error(path.basename(file) + ' exceeded its time limit.'));
      if (code !== 0) return reject(new Error(path.basename(file) + ' exited with code ' + code + '. ' + (stderr || stdout).slice(-1500)));
      resolve({ stdout, stderr });
    });
  });
}

async function waitForRemoval(file, timeout = 15000) {
  const deadline = Date.now() + timeout;
  while (fs.existsSync(file) && Date.now() < deadline)
    await new Promise(resolve => setTimeout(resolve, 250));
  return !fs.existsSync(file);
}

// The reason people kept seeing an old Scold: a copy for all users stayed, and stayed open, when a new one was installed for one user.
async function checkOldCopyLeaves(target) {
  const { findOtherCopies } = require('../src/main/other-copies');
  const oldDir = path.join(target, 'old copy'), newDir = path.join(target, 'new copy'), userData = path.join(target, 'shared-data');
  const oldExe = path.join(oldDir, 'Fluffy Scold.exe'), newExe = path.join(newDir, 'Fluffy Scold.exe');
  const keep = path.join(userData, 'keep.txt');
  await run(installer, ['/S', '/allusers', '/D=' + oldDir]);
  if (!fs.existsSync(oldExe)) throw new Error('The copy for all users was not installed.');
  fs.mkdirSync(userData, { recursive: true }); fs.writeFileSync(keep, 'mine');
  const env = { ...process.env, SCOLD_APP_USER_DATA: userData };
  const old = spawn(oldExe, [], { env, stdio: 'ignore' });
  let closed = false; old.once('exit', () => { closed = true; });
  let found = [];
  for (const end = Date.now() + 40000; !found.length && Date.now() < end;) found = await findOtherCopies({ userData, executable: newExe });
  if (found.length !== 1 || found[0].pid !== old.pid || !found[0].version) throw new Error('The open old copy was not recognised: ' + JSON.stringify(found));
  if ((await findOtherCopies({ userData, executable: oldExe })).length) throw new Error('A copy was mistaken for another one.');
  await run(installer, ['/S', '/currentuser', '/D=' + newDir]);
  if (!fs.existsSync(newExe)) throw new Error('The new copy was not installed.');
  for (const end = Date.now() + 10000; !closed && Date.now() < end;) await new Promise(resolve => setTimeout(resolve, 200));
  if (!closed) throw new Error('The old copy was still open after installing the new one.');
  if (!await waitForRemoval(oldExe)) throw new Error('The old copy for all users was still installed.');
  if (!fs.existsSync(keep)) throw new Error('Replacing the old copy touched personal data.');
  await run(path.join(newDir, fs.readdirSync(newDir).find(name => /^uninstall .*\.exe$/i.test(name))), ['/S', '/currentuser']);
  if (!await waitForRemoval(newExe)) throw new Error('The new copy could not be removed.');
}

async function main() {
  if (process.platform !== 'win32') throw new Error('The installed package smoke test requires Windows.');
  if (!fs.existsSync(installer) || !fs.statSync(installer).isFile()) throw new Error('Windows installer not found: ' + installer);
  fs.mkdirSync(work, { recursive: true });
  const scratch = fs.mkdtempSync(path.join(work, 'scold-installed-smoke-'));
  const target = path.resolve(scratch);
  try {
    const installDir = path.join(target, 'app');
    const profile = path.join(target, 'scold-installed-smoke-profile');
    await run(installer, ['/S', '/D=' + installDir]);
    const executable = path.join(installDir, 'Fluffy Scold.exe');
    if (!fs.existsSync(executable)) throw new Error('The installer did not create the Fluffy Scold app.');

    const phases = [];
    for (const phase of ['first', 'restart']) {
      await run(executable, [
        '--scold-smoke-profile=' + profile,
        '--scold-smoke-phase=' + phase
      ], 60000);
      const resultFile = path.join(profile, 'packaged-smoke-result-' + phase + '.json');
      if (!fs.existsSync(resultFile)) throw new Error('The installed app did not report its ' + phase + ' launch result.');
      const row = JSON.parse(fs.readFileSync(resultFile, 'utf8'));
      if (row.phase !== phase || row.passed !== true || row.provider !== 'groq' ||
          row.keyPersisted !== true || row.conversationPersisted !== true)
        throw new Error('The installed app failed its ' + phase + ' launch checks.');
      phases.push(row);
    }
    // The switches in Settings: the right-click entry is written, and the uninstaller takes it away.
    const registered = key => { try { return execFileSync('reg.exe', ['query', key, '/ve'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); } catch { return ''; } };
    const link = createWindowsLink({ app: { getLoginItemSettings: () => ({ openAtLogin: false }) }, available: true, executable });
    if ((await link.set('menu', true)).menu !== true) throw new Error('Windows did not keep the right-click entry.');
    if (!registered(menuKey('pdf') + '\\command').includes('"' + executable + '" "--ask-file=%1"')) throw new Error('The right-click entry has the wrong command.');
    const uninstaller = fs.readdirSync(installDir).find(name => /^uninstall .*\.exe$/i.test(name));
    if (!uninstaller) throw new Error('The installed package did not include its uninstaller.');
    await run(path.join(installDir, uninstaller), ['/S']);
    if (!await waitForRemoval(executable)) throw new Error('The uninstaller left the packaged app executable behind.');
    if (types.some(type => registered(menuKey(type)))) throw new Error('The uninstaller left the right-click entry behind.');
    await checkOldCopyLeaves(target);
    let cleanup = 'removed';
    try {
      fs.rmSync(target, { recursive: true, force: true, maxRetries: 12, retryDelay: 250 });
    } catch (error) {
      // Windows can briefly retain an empty install directory after NSIS exits.
      // Installation, launch, persistence and uninstall have already been checked.
      cleanup = 'temporary directory could not be removed: ' + String(error.code || error.message || error);
    }
    console.log(JSON.stringify({ scope: 'Silent NSIS install, clean first launch, offline key save, restart, right-click entry, uninstall, and replacing an open older copy for all users',
      passed: true, phases, cleanup }, null, 2));
  } catch (error) {
    console.error('Installed package smoke failed. Temporary files are at ' + target);
    throw error;
  }
}

main().catch(error => { console.error(String(error.message || error).slice(0, 2000)); process.exitCode = 1; });
