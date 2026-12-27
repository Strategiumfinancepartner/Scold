'use strict';
// Shared by the demo recordings: a stand-in user voice, sound for the video, and local practice pages.
const fs = require('node:fs'), http = require('node:http'), path = require('node:path');
const { execFileSync } = require('node:child_process');
const root = path.resolve(__dirname, '..', '..');
// A Windows voice other than the one Scold uses, when there is one.
function humanVoice(text, out) {
  const file = path.join(out, 'person-' + ++humanVoice.count + '.wav');
  execFileSync('powershell.exe', ['-NoProfile', '-Command', "Add-Type -AssemblyName System.Speech; $s = New-Object System.Speech.Synthesis.SpeechSynthesizer; try { $s.SelectVoiceByHints('Male') } catch {}; $s.SetOutputToWaveFile($env:DEMO_FILE); $s.Speak($env:DEMO_TEXT); $s.Dispose()"],
    { env: { ...process.env, DEMO_FILE: file, DEMO_TEXT: text } });
  return fs.readFileSync(file);
}
humanVoice.count = 0;
// Seconds of sound in a WAV file.
function wavSeconds(wav) { const at = wav.indexOf('data', 12, 'latin1'); return Math.max(0, wav.length - at - 8) / wav.readUInt32LE(28); }
function serve(files) {
  const server = http.createServer((request, response) => {
    const file = files[new URL(request.url, 'http://x').pathname];
    response.writeHead(file ? 200 : 404, { 'content-type': 'text/html; charset=utf-8' }); response.end(file ? file() : '');
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve('http://127.0.0.1:' + server.address().port)));
}
// The checked practice call, with a face on it.
function meetingPage() {
  const page = fs.readFileSync(path.join(root, 'test', 'fixtures', 'meeting.html'), 'utf8').replace(/<title>.*?<\/title>/, '<title>Practice call</title>');
  return page.replace('<main id="room">', `<style>*{box-sizing:border-box}body{margin:0;background:#231d3a;color:#fff;font:16px/1.5 "Segoe UI",sans-serif;height:100vh;display:grid;grid-template-rows:auto 1fr auto auto}header{padding:16px 24px;font-weight:600;font-size:18px}header small{display:block;font-weight:400;font-size:13px;opacity:.75}.tiles{display:grid;grid-template-columns:1fr 1fr;gap:14px;padding:0 24px}.tile{border-radius:16px;background:#3a3159;display:grid;place-items:center;position:relative;overflow:hidden}.tile b{position:absolute;left:14px;bottom:10px;font-size:14px}.face{width:96px;height:96px;border-radius:50%;background:#a48cf5;display:grid;place-items:center;font-size:38px;color:#231d3a}.tile video{width:100%;height:100%;object-fit:contain;background:#e9e4fd}#caption{min-height:74px;margin:14px 24px 0;padding:12px 18px;border-radius:12px;background:#160f2b;font-size:18px}#room{padding:14px 24px 18px;display:flex;gap:10px;align-items:center}button,input{font:600 14px "Segoe UI";border:0;border-radius:10px;padding:10px 16px}input{width:300px;font-weight:400}p{margin:0}</style>
<header>Practice call<small>A real two-way call on this PC, made for this recording</small></header><div class="tiles"><div class="tile"><span class="face">O</span><b>Omar</b></div><div class="tile" id="scold-tile"><b>Waiting…</b></div></div><p id="caption"></p><main id="room">`)
    .replace('window.inCall = true;', `window.inCall = true; const face = document.createElement('video'); face.muted = true; face.srcObject = await navigator.mediaDevices.getUserMedia({ video: true }); const tile = document.querySelector('#scold-tile'); tile.prepend(face); tile.querySelector('b').textContent = ''; void face.play();`);
}
module.exports = { humanVoice, wavSeconds, serve, meetingPage };
