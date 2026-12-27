'use strict';
// Records a demo on a disposable Windows desktop. The app, the typing, the windows and the
// files are real. The model's answers are prepared in demo/scenes.js, so a recording needs
// no API key and is the same every time.
const fs = require('node:fs'), path = require('node:path');
const { spawn, execFileSync } = require('node:child_process');
const { app, BrowserWindow, ipcMain, screen } = require('electron');
if (process.platform !== 'win32' || !process.env.CI) { console.error('This writes files to the desktop, so it only runs on a Windows build machine.'); app.exit(1); process.exit(1); }
const root = path.resolve(__dirname, '..'), out = path.join(root, 'work', 'demo'), name = process.env.DEMO_SCENE || 'main';
fs.mkdirSync(out, { recursive: true });
app.setPath('userData', fs.mkdtempSync(path.join(out, 'profile-')));
const delay = ms => new Promise(resolve => setTimeout(resolve, ms)), log = (...parts) => console.log('[demo]', ...parts);
const { wavSeconds } = require('./demo/toolkit'), sounds = []; let words = '';
const sound = wav => { const file = path.join(out, 'sound-' + sounds.length + '.wav'); fs.writeFileSync(file, wav); const item = { file, at: Date.now(), until: Date.now() + wavSeconds(wav) * 1000 }; sounds.push(item); return item; };
const scene = require('./demo/scenes').scenes[name]({ out, sound, heard: text => { words = text; } });

const model = require('../src/ai/model-client');
model.requestModel = async (_settings, _key, _instructions, messages, _image, _signal, options = {}) => {
  log('model', options.task || 'check'); if (options.task === 'setup-test') return 'ready';
  await delay(900);
  const value = scene.answer(messages, options); if (!value) throw new Error('No prepared answer for ' + options.task);
  return typeof value === 'string' ? value : JSON.stringify(value);
};
// Speech recognition is an online service too, so its answer is the sentence that was played.
const network = globalThis.fetch;
const speech = async (url, ...rest) => {
  if (!/generateContent|audio\/transcriptions/.test(String(url))) return network(url, ...rest);
  const text = words; words = ''; log('speech', text); await delay(500);
  return Response.json({ candidates: [{ content: { parts: [{ text: /transcribe/.test(url) ? text : JSON.stringify({ speech: !!text, text, clear: true }) }] } }] });
};
globalThis.fetch = speech; model.modelFetch = speech;
if (scene.files) for (const file of scene.files) fs.writeFileSync(path.join(app.getPath('desktop'), file), 'Demo file');

async function until(what, check, timeout = 30000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) { const value = await check(); if (value) return value; await delay(150); }
  throw new Error('Timed out: ' + what);
}
(async () => {
  let recorder, win; const video = path.join(out, 'raw.mp4');
  try {
    await scene.prepare?.(); require('../src/main/main'); await app.whenReady(); await delay(500);
    // Build machines have no speakers. The same Windows voice goes into the video instead.
    let speaking = null;
    ipcMain.removeHandler('fluffy:voice:speak'); ipcMain.removeHandler('fluffy:voice:stop-speech');
    ipcMain.handle('fluffy:voice:speak', async (_event, text) => { log('says', text); const wav = await require('../src/voice/voice').renderSpeech(text), item = speaking = sound(wav); while (Date.now() < item.until) await delay(50); return true; });
    ipcMain.handle('fluffy:voice:stop-speech', () => { if (speaking) speaking.until = Math.min(speaking.until, Date.now()); return true; });
    ipcMain.emit('fluffy:agent:show');
    win = await until('Scold window', () => BrowserWindow.getAllWindows().find(item => item.getTitle() === 'Scold' && !item.webContents.isLoading()));
    const area = screen.getPrimaryDisplay().workArea; log('screen', JSON.stringify(area));
    const width = scene.width || 560;
    win.setBounds({ x: area.x + area.width - width - (scene.width ? 4 : 20), y: area.y + 12, width, height: area.height - 24 });
    const dom = code => win.webContents.executeJavaScript(code, true);
    const type = async (selector, text) => {
      for (let end = 1; end <= text.length; end++) {
        await dom(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); e.focus(); e.value = ${JSON.stringify(text.slice(0, end))}; e.dispatchEvent(new Event('input', { bubbles: true })); })()`); await delay(40);
      }
    };
    const press = async (label, inside = 'body') => until('button ' + label, () => dom(`(() => { const b = [...document.querySelectorAll(${JSON.stringify(inside + ' button')})].find(x => x.textContent.trim().startsWith(${JSON.stringify(label)}) && !x.disabled && x.offsetParent); b?.click(); return !!b; })()`));
    const idle = (timeout = 60000) => until('the task to finish', () => dom('!isSubmittingTask && !activeAgentRun && !activeScreenTask'), timeout);
    const save = async file => fs.writeFileSync(path.join(out, file + '.png'), (await win.webContents.capturePage()).toPNG());
    const ask = async text => { await type('#agent-input', text); await delay(400); await dom('document.querySelector("#send-button").click()'); };
    const record = async () => {
      recorder = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'gdigrab', '-framerate', '15', '-draw_mouse', '1', '-i', 'desktop', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-pix_fmt', 'yuv420p', video], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
      recorder.on('error', error => log('ffmpeg', error.message)); await delay(2200);
    };
    await dom('new Promise(done => { const timer = setInterval(() => { if (document.querySelector("#welcome-dialog").open) { clearInterval(timer); done(); } }, 100); })'); await delay(1200);
    const show = scene.showWelcome; if (show) await record();
    if (show) await save('name'); await type('#welcome-name', 'Sara'); await delay(500); await press('Continue', '#welcome-name-step');
    await delay(900); if (show) await save('key'); await type('#welcome-key', 'AIza-demo-only'); await delay(500); await press('Continue', '#welcome-key-step');
    await until('the app to open', () => dom('!document.querySelector("#welcome-dialog").open')); await delay(1800); if (show) await save('home'); else await record();
    await scene.run({ dom, type, press, idle, until, save, ask });
    log('last answer', await dom('[...document.querySelectorAll("#agent-thread > [data-role=assistant]")].at(-1)?.innerText || ""'));
  } catch (error) {
    log('FAILED', error.stack); process.exitCode = 1;
    try { log('screen says', await win.webContents.executeJavaScript('document.body.innerText.slice(-1500)')); fs.writeFileSync(path.join(out, 'failed.png'), (await win.webContents.capturePage()).toPNG()); } catch {}
  }
  if (recorder) {
    const stopped = Date.now(); recorder.stdin.write('q'); await Promise.race([new Promise(resolve => recorder.on('close', resolve)), delay(15000)]);
    try {
      const length = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', video])), began = stopped - length * 1000, skip = 1.9;
      const heard = sounds.map(item => ({ ...item, start: Math.max(0, Math.round(item.at - began - skip * 1000)) }));
      const mix = heard.map((item, index) => `[${index + 1}:a]atrim=0:${Math.max(0.05, (item.until - item.at) / 1000)},aresample=44100,adelay=${item.start}:all=1[s${index}]`).join(';') + ';' + heard.map((_item, index) => `[s${index}]`).join('') + `amix=inputs=${heard.length}:normalize=0[sound]`;
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', String(skip), '-i', video, ...heard.flatMap(item => ['-i', item.file]), ...(heard.length ? ['-filter_complex', mix, '-map', '0:v', '-map', '[sound]', '-c:a', 'aac', '-b:a', '96k'] : []),
        '-c:v', 'libx264', '-preset', 'slow', '-crf', '24', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', path.join(out, name + '.mp4')]);
      log('video', length, 'sounds', heard.length);
    } catch (error) { log('FAILED to finish the video', error.message); process.exitCode = 1; }
  }
  for (const file of fs.readdirSync(out)) if (/\.wav$|^raw/.test(file)) fs.rmSync(path.join(out, file), { force: true });
  // Windows opened by the demo would otherwise keep the build step's output open.
  for (const program of ['notepad.exe', 'chrome.exe', 'msedge.exe', 'VirtualBoxVM.exe']) try { execFileSync('taskkill', ['/f', '/im', program], { stdio: 'ignore' }); } catch {}
  app.exit(process.exitCode || 0);
})();
