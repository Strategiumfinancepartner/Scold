'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { findOtherCopies, closeCopies, offerToReplace, question } = require('../src/main/other-copies');
const executable = 'C:\\Users\\me\\AppData\\Local\\Programs\\fluffy-scold\\Fluffy Scold.exe';
const old = { pid: 40, file: 'C:\\Program Files\\Fluffy Scold\\Fluffy Scold.exe', version: '0.4.2.0' };

test('only a copy in another place counts as another copy', async () => {
  const seen = [];
  const run = async (_script, env) => { seen.push(env); return JSON.stringify([old, { pid: 41, file: executable.toUpperCase() }, { pid: 0, file: 'x' }]); };
  assert.deepEqual(await findOtherCopies({ userData: 'C:\\data', executable, run }), [old]);
  assert.deepEqual(seen, [{ SCOLD_FIND_DATA: 'C:\\data' }]);
  assert.deepEqual(await findOtherCopies({ userData: 'C:\\data', executable, run: async () => '' }), []);
});
test('the other copy is closed only when the person agrees', async () => {
  const closed = [], close = async copies => { closed.push(...copies); };
  const offer = (answer, copies = [old]) => offerToReplace({ userData: 'd', executable, version: '0.6.1', ask: async () => answer, find: async () => copies, close });
  assert.equal(await offer(1), false); assert.deepEqual(closed, []);
  assert.equal(await offer(0, []), false); assert.deepEqual(closed, []);
  assert.equal(await offer(0), true); assert.deepEqual(closed, [old]);
});
test('the question names the version and place, and closing checks the program first', async () => {
  const asked = question([old], '0.6.1');
  assert.match(asked.message, /version 0\.4\.2/); assert.ok(asked.detail.includes(old.file)); assert.equal(asked.cancelId, 1);
  assert.match(question([{ pid: 9, file: 'D:\\scold-test\\node_modules\\electron\\dist\\electron.exe' }], '0.6.1').message, /source code/);
  const runs = []; await closeCopies([old], { run: async (script, env) => { runs.push([script, env]); } });
  assert.match(runs[0][0], /-Id 40 .*\$p\.Path -eq \$env:SCOLD_CLOSE_FILE/); assert.equal(runs[0][1].SCOLD_CLOSE_FILE, old.file);
});
test('the installer keeps personal data when it removes an older copy', () => {
  const script = fs.readFileSync(path.join(__dirname, '..', 'build', 'installer.nsh'), 'utf8');
  assert.match(script, /\/KEEP_APP_DATA \/allusers --updated _\?=\$R8/); assert.doesNotMatch(script, /--delete-app-data/);
});
