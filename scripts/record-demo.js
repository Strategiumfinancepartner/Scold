'use strict';
// Records the README demo on a disposable Windows desktop. The app, the typing, the
// windows and the files are real. The model's answers are prepared here, so the
// recording needs no API key and is the same every time.
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { app, BrowserWindow, ipcMain, screen } = require('electron');
if (process.platform !== 'win32' || !process.env.CI) { console.error('This writes files to the desktop, so it only runs on a Windows build machine.'); app.exit(1); process.exit(1); }
const root = path.resolve(__dirname, '..'), out = path.join(root, 'work', 'demo');
fs.mkdirSync(out, { recursive: true });
app.setPath('userData', fs.mkdtempSync(path.join(out, 'profile-')));
const delay = ms => new Promise(resolve => setTimeout(resolve, ms)), log = (...parts) => console.log('[demo]', ...parts);

const groups = { 'Turkey trip': /turkey|istanbul/i, Acme: /acme/i, 'Job search': /cv|cover letter|interview/i, Screenshots: /screenshot/i };
const list = 'Shopping list\n\n- Milk\n- Eggs\n- Bread\n- Tomatoes\n- Coffee';
let desktopRounds = 0, notepadPlans = 0;
function answer(messages, options) {
  const text = messages.map(item => item.content).join('\n');
  if (options.task === 'setup-test') return 'ready';
  if (options.task === 'tidy-files') {
    const items = JSON.parse(text).items.map(line => ({ id: Number(line.split(' ')[0]), name: line }));
    return { groups: Object.entries(groups).map(([folder, match]) => ({ folder, items: items.filter(item => match.test(item.name)).map(item => item.id) })) };
  }
  if (options.task === 'desktop-planning') {
    const elements = JSON.parse(text.match(/Visible accessibility labels and bounds: (\[.*\])/)[1]);
    const page = elements.find(item => /^(?:edit|document)$/i.test(item.role));
    return ++desktopRounds === 1
      ? { summary: 'Writing the list in Notepad.', status: 'continue', confidence: 'high', expect: 'Milk', actions: [{ type: 'uia_type', elementId: page.id, expectedName: page.name, text: list, x: Math.round(page.x + page.width / 2), y: Math.round(page.y + page.height / 2) }] }
      : { summary: 'Your shopping list is in Notepad.', status: 'done', confidence: 'high', actions: [], evidence: 'Notepad shows the shopping list with five items.' };
  }
  if (options.task === 'planning' && /tidy up my desktop/i.test(text) && !/notepad/i.test(text))
    return { route: 'tools', reply: 'I’ll sort your desktop.', steps: [{ tool: 'tidy_files', args: { folder: 'desktop' } }], continue: false };
  if (options.task === 'planning') return ++notepadPlans === 1
    ? { route: 'tools', reply: 'Opening Notepad for your list.', steps: [{ tool: 'open_app', args: { name: 'Notepad' } }], continue: true }
    : { route: 'desktop', reply: 'I’ll write the list now.', targetApp: 'Notepad', steps: [], continue: false };
  if (options.task === 'desktop-verification') return { complete: true, checks: [
    { criterion: 'Notepad is open', goalQuote: 'Open Notepad', satisfied: true, evidence: 'The Notepad window is open' },
    { criterion: 'The list is written', goalQuote: 'write a shopping list', satisfied: true, evidence: 'It shows a shopping list with five items' }] };
  throw new Error('No prepared answer for ' + options.task);
}
const model = require('../model-client');
model.requestModel = async (_settings, _key, _instructions, messages, _image, _signal, options = {}) => {
  log('model', options.task || 'check'); await delay(900);
  const value = answer(messages, options); return typeof value === 'string' ? value : JSON.stringify(value);
};

const desktop = app.getPath('desktop');
log('on the desktop before', fs.readdirSync(desktop).join(', '));
for (const name of ['Turkey flight ticket.pdf', 'Istanbul hotel booking.pdf', 'Turkey packing list.txt', 'Acme invoice October.pdf', 'Acme invoice November.pdf', 'Acme contract.docx',
  'CV 2026.docx', 'Cover letter.docx', 'Interview notes.txt', 'Screenshot 1.png', 'Screenshot 2.png', 'Screenshot 3.png']) fs.writeFileSync(path.join(desktop, name), 'Demo file');
require('../main');

async function until(what, check, timeout = 30000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) { const value = await check(); if (value) return value; await delay(150); }
  throw new Error('Timed out: ' + what);
}
app.whenReady().then(async () => {
  let recorder;
  try {
    ipcMain.emit('fluffy:agent:show');
    const win = await until('Scold window', () => BrowserWindow.getAllWindows().find(item => item.getTitle() === 'Scold' && !item.webContents.isLoading()));
    const area = screen.getPrimaryDisplay().workArea; log('screen', JSON.stringify(area));
    win.setBounds({ x: area.x + area.width - 580, y: area.y + 12, width: 560, height: area.height - 24 });
    const dom = code => win.webContents.executeJavaScript(code, true);
    const type = async (selector, text) => {
      for (let end = 1; end <= text.length; end++) {
        await dom(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); e.focus(); e.value = ${JSON.stringify(text.slice(0, end))}; e.dispatchEvent(new Event('input', { bubbles: true })); })()`); await delay(45);
      }
    };
    const press = async (label, inside = 'body') => until('button ' + label, () => dom(`(() => { const b = [...document.querySelectorAll(${JSON.stringify(inside + ' button')})].find(x => x.textContent.trim().startsWith(${JSON.stringify(label)}) && !x.disabled && x.offsetParent); b?.click(); return !!b; })()`));
    const idle = () => until('the task to finish', () => dom('!isSubmittingTask && !activeAgentRun && !activeScreenTask'), 60000);
    const save = async name => fs.writeFileSync(path.join(out, name + '.png'), (await win.webContents.capturePage()).toPNG());
    await dom('new Promise(done => { const timer = setInterval(() => { if (document.querySelector("#welcome-dialog").open) { clearInterval(timer); done(); } }, 100); })'); await delay(1200);

    recorder = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'gdigrab', '-framerate', '15', '-draw_mouse', '1', '-i', 'desktop', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p', path.join(out, 'demo.mp4')], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    recorder.on('error', error => log('ffmpeg', error.message)); await delay(2200);
    await save('name'); await type('#welcome-name', 'Sara'); await delay(500); await press('Continue', '#welcome-name-step');
    await delay(900); await save('key'); await type('#welcome-key', 'AIza-demo-only'); await delay(500); await press('Continue', '#welcome-key-step');
    await until('the app to open', () => dom('!document.querySelector("#welcome-dialog").open')); await delay(1800); await save('home');

    await type('#agent-input', 'Tidy up my desktop'); await delay(400); await dom('document.querySelector("#send-button").click()');
    await until('the tidy plan', () => dom('!!document.querySelector(".care-panel")')); await delay(2600); await save('tidy');
    await dom('document.querySelector(".care-panel .artifact-controls").scrollIntoView({ behavior: "smooth", block: "end" })'); await delay(1500);
    await press('Tidy ', '.care-panel'); await idle(); await delay(2600);
    log('on the desktop after', fs.readdirSync(desktop).join(', '));

    await type('#agent-input', 'Open Notepad and write a shopping list'); await delay(400); await dom('document.querySelector("#send-button").click()');
    await delay(1500); await idle(); await delay(3000); await save('notepad');
    log('last answer', await dom('[...document.querySelectorAll("#agent-thread > [data-role=assistant]")].at(-1).innerText'));
  } catch (error) { log('FAILED', error.stack); process.exitCode = 1; }
  if (recorder) { recorder.stdin.write('q'); await Promise.race([new Promise(resolve => recorder.on('close', resolve)), delay(15000)]); }
  // Notepad would otherwise keep the build step's output open.
  try { require('node:child_process').execFileSync('taskkill', ['/f', '/im', 'notepad.exe'], { stdio: 'ignore' }); } catch {}
  app.exit(process.exitCode || 0);
});
