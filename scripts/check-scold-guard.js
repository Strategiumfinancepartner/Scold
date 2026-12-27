'use strict';
// Runs Scold Guard with real Microsoft Edge on harmless pages served by this
// script, and checks that each warning appears only when it should.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { spawn, execFileSync } = require('node:child_process');
const { createScoldGuard } = require('../src/care/scold-guard');
const native = path.join(__dirname, '..', 'native');
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

const letter = extra => `<div><div role="textbox" aria-label="Message body" contenteditable="true" style="height:200px;border:1px solid">Hi Sara,<br>Please find attached the report.</div>
  ${extra}<div role="button" tabindex="0" id="send" aria-label="Send" style="width:160px;height:50px;margin-top:80px;background:#59f">Send</div></div>
  <script>const report=()=>{const r=send.getBoundingClientRect();fetch('/at?x='+Math.round((screenX+(outerWidth-innerWidth)/2+r.x+r.width/2)*devicePixelRatio)+'&y='+Math.round((screenY+outerHeight-innerHeight+r.y+r.height/2)*devicePixelRatio))};setInterval(report,300)</script>`;
const pages = {
  '/plain': '<h1>Plain page</h1><input type="password" aria-label="Password">', '/reading': '<h1>How PayPal works</h1>',
  '/signin': '<h1>Log in</h1><input aria-label="Email"><input type="password" aria-label="Password">',
  '/letter': letter(''), '/letter-with-file': letter('<div role="link" tabindex="0" aria-label="report.pdf">report.pdf</div>')
};

async function main() {
  if (process.platform !== 'win32') throw new Error('This check needs an interactive Windows desktop.');
  const edge = [process.env['ProgramFiles(x86)'], process.env.ProgramFiles].filter(Boolean)
    .map(root => path.join(root, 'Microsoft', 'Edge', 'Application', 'msedge.exe')).find(fs.existsSync);
  assert.ok(edge, 'Microsoft Edge is required');
  let sendAt = null;
  const server = http.createServer((request, response) => {
    const url = new URL(request.url, 'http://x');
    if (url.pathname === '/at') { sendAt = [Number(url.searchParams.get('x')), Number(url.searchParams.get('y'))]; return response.end(); }
    response.setHeader('content-type', 'text/html; charset=utf-8');
    response.end('<!doctype html><title>Check</title>' + (pages[url.pathname] || ''));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address(), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scold-guard-')), running = [];
  const visit = (host, page) => { running.push(spawn(edge, ['--user-data-dir=' + path.join(dir, 'profile'), '--no-first-run', '--no-default-browser-check', '--disable-sync',
    '--host-resolver-rules=MAP *.test 127.0.0.1', '--window-position=0,0', '--window-size=1000,700', 'http://' + host + ':' + port + page], { stdio: 'ignore' })); };
  const point = ([x, y]) => execFileSync('powershell', ['-NoProfile', '-Command',
    'Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.Cursor]::Position = New-Object System.Drawing.Point(' + x + ',' + y + ')']);
  let last = {}, warning = null;
  const guard = createScoldGuard({
    spawnHelper: () => {
      const child = spawn(path.join(native, 'FluffyWatch.exe'), [], { stdio: ['pipe', 'pipe', 'inherit'] });
      let output = '';
      child.stdout.on('data', chunk => { const lines = (output + chunk).split('\n'); output = lines.pop(); for (const line of lines) try { last = { ...last, ...JSON.parse(line) }; } catch {} });
      return child;
    },
    show: value => { warning = value; }, hide: () => { warning = null; }, enabled: () => true, slowMs: 400, isMail: host => host === 'mail.test' });
  async function until(work, what, ms = 25000) {
    const end = Date.now() + ms;
    while (Date.now() < end) { if (work()) return; await delay(100); }
    throw new Error('Timed out waiting for ' + what + '. Last answer: ' + JSON.stringify(last) + ' Warning: ' + JSON.stringify(warning));
  }
  const at = (host, page) => until(() => String(last.address).includes(host + ':' + port + page), host + page + ' in the address box');
  const front = () => execFileSync(path.join(native, 'FluffyDesktop.exe'), { input: JSON.stringify({ windowHandle: last.window, width: 1000, height: 700,
    actions: [{ type: 'scroll', direction: 'down', amount: 1, x: 500, y: 600 }] }) + '\n', timeout: 20000 });
  const passed = async (name, work) => { await work(); console.log('ok - ' + name); };
  try {
    guard.refresh();
    await passed('an ordinary page gives no warning', async () => { visit('shop.test', '/plain'); await at('shop.test', '/plain'); await delay(1500); assert.equal(warning, null); });
    await passed('a fake name without a password box gives no warning', async () => {
      visit('paypal-login.test', '/reading'); await at('paypal-login.test', '/reading'); await delay(2000);
      assert.equal(warning, null); assert.equal(last.password, false);
    });
    await passed('a fake sign-in page warns, and leaving it clears the warning', async () => {
      visit('paypal-login.test', '/signin'); await until(() => warning?.kind === 'signin', 'the sign-in warning'); assert.match(warning.text, /paypal-login\.test/);
      visit('shop.test', '/plain'); await until(() => !warning, 'the warning to clear');
    });
    await passed('a forgotten file warns only at Send', async () => {
      visit('mail.test', '/letter'); await at('mail.test', '/letter'); await until(() => last.compose && sendAt, 'the message');
      assert.match(last.text, /Please find attached/); assert.equal(last.attached, false);
      point([sendAt[0] + 500, sendAt[1] - 150]); await delay(1500); assert.equal(warning, null);
      point(sendAt); await until(() => warning?.kind === 'attachment', 'the attachment warning');
    });
    await passed('an attached file gives no warning', async () => {
      visit('mail.test', '/letter-with-file'); await at('mail.test', '/letter-with-file'); await until(() => last.attached === true, 'the attached file');
      sendAt = null; await until(() => sendAt, 'the Send button'); point(sendAt); await delay(2500); assert.equal(warning, null);
    });
    await passed('a remote-control app warns on a money site only', async () => {
      const exe = path.join(dir, 'AnyDesk.exe'), compiler = path.join(process.env.WINDIR, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe'), handle = last.window;
      execFileSync(compiler, ['/nologo', '/target:winexe', '/reference:System.Windows.Forms.dll', '/reference:System.Drawing.dll', '/reference:System.Web.Extensions.dll',
        '/out:' + exe, path.join(__dirname, '..', 'benchmarks', 'windows-control-fixture.cs')]);
      visit('shop.test', '/plain'); await at('shop.test', '/plain');
      running.push(spawn(exe, [path.join(dir, 'state.json'), 'Remote fixture', '1020'], { stdio: 'ignore' }));
      await until(() => fs.existsSync(path.join(dir, 'state.json')), 'the fixture'); last.window = handle; front();
      await until(() => last.remote?.includes('AnyDesk'), 'the remote app'); assert.equal(warning, null);
      visit('mybank.test', '/plain'); await until(() => warning?.kind === 'remote', 'the remote-control warning'); assert.match(warning.text, /AnyDesk/);
    });
    assert.equal(guard.status(), 'on');
  } finally {
    guard.stop(); server.closeAllConnections?.(); server.close();
    for (const child of running) try { execFileSync('taskkill', ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore' }); } catch {}
  }
}
main().then(() => process.exit(0), error => { console.error(error); process.exit(1); });
