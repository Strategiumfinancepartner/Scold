'use strict';
// Only one Scold runs at a time, and Windows brings the one already open to the front. When that is
// a different, often older, copy, the person would keep seeing it however often they install a new one.
// This finds that copy, says which one it is, and closes it only when the person agrees.
const path = require('node:path');
const { execFile } = require('node:child_process');

// Electron tells its helper processes which data folder they serve, so the copy that holds ours is their parent.
const FIND = "$ErrorActionPreference='Stop'; $all=@(Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId,ExecutablePath,CommandLine); " +
  "$mark='--user-data-dir='; $parents=@($all | ? { $c=[string]$_.CommandLine; $c.Contains('--type=') -and $c.Replace([string][char]34,'').IndexOf($mark+$env:SCOLD_FIND_DATA+' --',[StringComparison]::OrdinalIgnoreCase) -ge 0 } | % { $_.ParentProcessId } | Select-Object -Unique); " +
  "$rows=@($all | ? { $parents -contains $_.ProcessId -and $_.ExecutablePath } | % { @{ pid=$_.ProcessId; file=$_.ExecutablePath; version=[string](Get-Item -LiteralPath $_.ExecutablePath).VersionInfo.ProductVersion } }); " +
  "[Console]::OutputEncoding=[Text.Encoding]::UTF8; ConvertTo-Json -Compress -InputObject $rows";
const powershell = () => path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
const runScript = (script, env) => new Promise((resolve, reject) => execFile(powershell(), ['-NoProfile', '-NonInteractive', '-Command', script],
  { windowsHide: true, timeout: 15000, env: { ...process.env, ...env } }, (error, stdout) => error ? reject(error) : resolve(String(stdout))));
const same = (a, b) => path.win32.normalize(String(a)).toLowerCase() === path.win32.normalize(String(b)).toLowerCase();

async function findOtherCopies({ userData, executable, run = runScript }) {
  const rows = JSON.parse((await run(FIND, { SCOLD_FIND_DATA: userData })).trim() || '[]');
  return (Array.isArray(rows) ? rows : [rows]).filter(row => row && Number.isInteger(row.pid) && row.pid > 4 && row.file && !same(row.file, executable));
}
// Closes the exact processes found above, and only while they are still the same program.
async function closeCopies(copies, { run = runScript } = {}) {
  for (const copy of copies) await run("$p=Get-Process -Id " + Number(copy.pid) + " -ErrorAction SilentlyContinue; if ($p -and $p.Path -eq $env:SCOLD_CLOSE_FILE) { Stop-Process -Id $p.Id -Force; $null=$p.WaitForExit(8000) }", { SCOLD_CLOSE_FILE: copy.file });
}
function question(copies, version) {
  const copy = copies[0], fromSource = /[\\/]electron\.exe$/i.test(copy.file);
  const which = fromSource ? 'one started from its source code' : copy.version ? 'version ' + copy.version : 'another version';
  return { type: 'question', title: 'Fluffy Scold ' + version, noLink: true, defaultId: 0, cancelId: 1,
    buttons: ['Close it and open ' + version, 'Keep the other one'],
    message: 'Another copy of Scold is already open: ' + which + '.',
    detail: 'You opened version ' + version + ', but only one Scold can run at a time.\n\nThe other copy is here:\n' + copy.file +
      '\n\nYour chats, keys and settings are shared and stay. A task running in the other copy will stop.' +
      (fromSource ? '' : '\n\nTo stop seeing it, remove the old Fluffy Scold in Windows Settings under Installed apps, and unpin its old taskbar icon.') };
}
// Returns true when the other copy was closed and this one should start again.
async function offerToReplace({ userData, executable, version, ask, find = findOtherCopies, close = closeCopies }) {
  const copies = await find({ userData, executable });
  if (!copies.length || await ask(question(copies, version)) !== 0) return false;
  await close(copies);
  return true;
}
module.exports = { findOtherCopies, closeCopies, offerToReplace, question };
