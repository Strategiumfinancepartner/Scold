'use strict';
// Finds and starts the virtual machines already on this PC. Scold works in their window like any other app.
const path = require('node:path');
const { spawn } = require('node:child_process');
function runProgram(file, args, { timeoutMs = 20000, encoding = 'utf8' } = {}) {
  return new Promise((resolve, reject) => {
    const chunks = [], problems = [];
    const child = spawn(file, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    const timer = setTimeout(() => { child.kill(); reject(new Error('It took too long to answer.')); }, timeoutMs);
    child.stdout.on('data', chunk => chunks.push(chunk)); child.stderr.on('data', chunk => problems.push(chunk));
    child.once('error', error => { clearTimeout(timer); reject(error); });
    // The window a machine opens may keep these pipes, so do not wait for them to close.
    child.once('exit', code => setTimeout(() => {
      clearTimeout(timer);
      if (code === 0) resolve(Buffer.concat(chunks).toString(encoding));
      else reject(new Error(Buffer.concat(problems).toString().trim().split(/\r?\n/)[0].slice(0, 300) || 'It stopped with code ' + code + '.'));
    }, 100));
  });
}
const quoted = output => [...String(output).matchAll(/^"(.*)" \{([0-9a-f-]{36})\}\s*$/gim)].map(match => ({ name: match[1], id: match[2] }));
const powershell = script => ['-NoProfile', '-NonInteractive', '-Command', script];
const hyperScript = "$ErrorActionPreference='Stop'; if (Get-Command Get-VM -ErrorAction SilentlyContinue) { ConvertTo-Json -Compress @(Get-VM | ForEach-Object { @{ name=$_.Name; id=[string]$_.Id; running=($_.State -eq 'Running') } }) } else { '[]' }";
function createVirtualMachines({ platform = process.platform, run = runProgram, env = process.env, open } = {}) {
  const vbox = path.win32.join(env.ProgramFiles || 'C:\\Program Files', 'Oracle', 'VirtualBox', 'VBoxManage.exe');
  const openWindow = open || ((file, args) => { const child = spawn(file, args, { detached: true, stdio: 'ignore' }); child.on('error', () => {}); child.unref(); });
  const finders = {
    async virtualbox() {
      const running = new Set(quoted(await run(vbox, ['list', 'runningvms'])).map(item => item.id));
      return quoted(await run(vbox, ['list', 'vms'])).filter(item => item.name !== '<inaccessible>').map(item => ({ ...item, running: running.has(item.id) }));
    },
    async hyperv() {
      return [].concat(JSON.parse(String(await run('powershell.exe', powershell(hyperScript))).trim() || '[]'))
        .map(item => ({ name: String(item.name), id: String(item.id), running: item.running === true }));
    },
    // Linux inside Windows has no machine window. It opens as an app.
    async wsl() {
      return String(await run('wsl.exe', ['--list', '--quiet'], { encoding: 'utf16le' })).split(/\r?\n/).map(name => name.replace(/[\0\ufeff]/g, '').trim())
        .filter(name => /^[\w.-]{1,80}$/.test(name) && !/^docker-desktop/i.test(name)).map(name => ({ name, id: name, running: true }));
    }
  };
  const windowOf = item => item.kind === 'virtualbox' ? item.name + ' [Running]' : item.name + ' Virtual Machine Connection';
  async function list() {
    if (platform !== 'win32') throw new Error('Virtual machines can only be controlled on Windows.');
    const kinds = Object.keys(finders), found = await Promise.allSettled(kinds.map(kind => finders[kind]()));
    const machines = found.flatMap((result, index) => result.status === 'fulfilled' ? result.value.map(item => ({ ...item, kind: kinds[index] })) : []);
    // Hyper-V only answers people Windows lets manage it.
    const refused = found[1].status === 'rejected' && /permission|authoriz/i.test(found[1].reason?.message || '');
    return { machines: machines.map(item => ({ name: item.name, kind: item.kind, running: item.running, id: item.id })), ...(refused ? { note: 'Windows does not let this account list Hyper-V machines. Open the machine yourself first.' } : {}) };
  }
  async function start(name) {
    const { machines, note } = await list(), wanted = String(name || '').trim().toLowerCase();
    const exact = machines.filter(item => item.name.toLowerCase() === wanted);
    const matches = exact.length ? exact : machines.filter(item => wanted && item.name.toLowerCase().includes(wanted));
    if (matches.length !== 1) throw new Error((matches.length ? 'Several virtual machines match: ' + matches.map(item => item.name).join(', ')
      : machines.length ? 'No virtual machine has that name. Available: ' + machines.map(item => item.name).join(', ') : 'No virtual machine was found on this PC.') + '.' + (note ? ' ' + note : ''));
    const machine = matches[0];
    if (machine.kind === 'wsl') return { name: machine.name, kind: 'wsl', openWith: 'open_app' };
    if (machine.kind === 'virtualbox' && !machine.running) await run(vbox, ['startvm', machine.id, '--type', 'gui'], { timeoutMs: 60000 });
    if (machine.kind === 'hyperv') {
      if (!/^[0-9a-f-]{36}$/i.test(machine.id)) throw new Error('Windows gave an unexpected answer about this machine.');
      if (!machine.running) await run('powershell.exe', powershell("$ErrorActionPreference='Stop'; Get-VM -Id '" + machine.id + "' | Start-VM"), { timeoutMs: 60000 });
      openWindow('vmconnect.exe', ['localhost', '-G', machine.id]);
    }
    return { name: machine.name, kind: machine.kind, window: windowOf(machine), alreadyRunning: machine.running };
  }
  return { list, start };
}
module.exports = { createVirtualMachines };
