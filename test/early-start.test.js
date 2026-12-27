'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const early = require('../early-start'), { createEarlyActions } = require('../early-actions'), { createSegmenter, RATE, FRAME } = require('../voice-segments'), { AppCatalog } = require('../windows-apps');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const flush = () => new Promise(resolve => setImmediate(resolve));

test('only a complete, harmless first step may start before the sentence ends', () => {
  const start = (text, paused = false) => { const step = early.readEarly(text, { paused }); return step && step.kind + ':' + step.name.toLowerCase(); };
  assert.equal(start('open Notepad and write a list'), 'app:notepad'); assert.equal(start('please open Calculator, then type 5'), 'app:calculator');
  assert.equal(start('open bluetooth settings and turn it on'), 'settings:bluetooth'); assert.equal(start('open Notepad', true), 'app:notepad');
  // Half a name, half a sentence, and words that belong to the name.
  for (const text of ['open', 'open Note', 'open Notepad', 'open Notepad and', 'open command and conquer', 'open paint and brushes']) assert.equal(start(text), null, text);
  // Later, never, on a condition, or something that is not just opening.
  for (const text of ['open Notepad and write a note when the meeting ends', "don't open Notepad", 'remind me to open Notepad', 'open Notepad tomorrow', 'open Zoom in ten minutes', 'how do I open Notepad', 'if it rains open Weather',
    'open Notepad never mind', 'delete the file and open Notepad', 'send Ali a message', 'open the file', 'open Chrome', 'close Word', 'volume up', 'shut down my computer', 'open Notepad after lunch']) assert.equal(start(text, true), null, text);
});
test('a change of mind counts only when it is clear', () => {
  const same = ['open the wait list', 'open notepad and write sorry, open the door', 'open customer no show report', 'open notepad and write no smoking', 'open Do Not Disturb settings', 'write: never mind', 'open word no excel and write', 'send Ali a message saying never mind'];
  for (const text of same) { assert.equal(early.corrected(text), text); assert.equal(early.cancelled(text), false, text); }
  for (const [said, meant] of [['open Word, no, Excel and make a table', 'open Excel and make a table'], ['Open Word. No, wait, Excel.', 'Open Excel.'], ['open Word actually open Excel', 'open Excel'], ['open Word I mean Excel', 'open Excel'],
    ['open Word, no, Excel, no, PowerPoint', 'open PowerPoint'], ['please open Word, sorry, Notepad', 'open Notepad'], ['open Notepad actually', 'open Notepad']]) assert.equal(early.corrected(said).replace(/^please /, ''), meant, said);
  assert.equal(early.cancelled('open Word, never mind'), true); assert.equal(early.cancelled('open Word and make a table, forget it.'), true);
  const step = early.readEarly('open Word and make a table');
  for (const text of ['open Word and make a table for the week', 'open Word to page five', 'open Word and write call mum tomorrow']) assert.equal(early.stillWanted(step, text), true, text);
  for (const text of ['', 'open Word, no, Excel', 'open word no excel', 'open Word never mind', 'open Word tomorrow', 'open Wordpad and make a table']) assert.equal(early.stillWanted(step, text), false, text);
});

function pc({ seenAfter = 1, title = 'Untitled - Notepad', front = true, existing = [] } = {}) {
  let now = 0, looks = 0, opened = 0; const calls = [], list = [{ handle: '1', title: 'Mail', program: 'mail', front: true, state: 'normal' }, ...existing];
  const actions = createEarlyActions({ now: () => now, wait: async ms => { now += ms; }, find: async name => name === 'nothing' ? null : { key: name.toLowerCase(), name },
    open: async name => { opened++; looks = 0; return { opened: name, launchRequested: true }; }, settings: async () => { opened++; },
    windows: async () => { if (opened && ++looks === seenAfter) { list.forEach(item => { item.front = false; }); list.push({ handle: '9', title, program: 'notepad', state: 'normal', front }); }; return [...list]; },
    control: async (handle, action) => { calls.push(action + ' ' + handle); if (action === 'close') list.splice(list.findIndex(item => item.handle === handle), 1); return { open: false }; } });
  return { actions, calls, list, get opened() { return opened; } };
}
test('a started app is handed to the task, so it does not open twice', async () => {
  const windows = pc(), step = await windows.actions.start({ kind: 'app', name: 'Notepad', sure: true });
  assert.equal(step.name, 'Notepad'); assert.deepEqual(await windows.actions.reuse('notepad'), { opened: 'Notepad', launchRequested: true, startedEarly: true });
  assert.equal(await windows.actions.reuse('notepad'), null, 'only once'); assert.equal((await windows.actions.takeBack(step.id)).closed, false); assert.deepEqual(windows.calls, []);
});
test('taking a step back closes only the window it opened and returns to the one before', async () => {
  const windows = pc({ seenAfter: 3, existing: [{ handle: '5', title: 'letter - Notepad', program: 'notepad', state: 'normal' }] });
  const step = await windows.actions.start({ kind: 'app', name: 'Notepad' });
  assert.deepEqual(await windows.actions.takeBack(step.id), { closed: true, name: 'Notepad' });
  assert.deepEqual(windows.calls, ['close 9', 'focus 1']); assert.ok(windows.list.some(item => item.handle === '5'), 'the letter that was open stays');
  const behind = pc({ front: false }), wrong = await behind.actions.start({ kind: 'app', name: 'Notepad' });
  await behind.actions.takeBack(wrong.id); assert.deepEqual(behind.calls, ['close 9'], 'the right app keeps the front');
  const typed = pc({ title: '*hello - Notepad' }), other = await typed.actions.start({ kind: 'app', name: 'Notepad' });
  assert.equal((await typed.actions.takeBack(other.id)).closed, false); assert.deepEqual(typed.calls, []);
  const never = pc({ seenAfter: 9999 }), lost = await never.actions.start({ kind: 'app', name: 'Notepad' });
  assert.equal((await never.actions.takeBack(lost.id)).closed, false); assert.equal(await never.actions.start({ kind: 'app', name: 'nothing' }), null);
  // The same app is wanted after all: it is opened again only once the first one is gone.
  const again = pc({ seenAfter: 2 }), first = await again.actions.start({ kind: 'app', name: 'Notepad' }); void again.actions.takeBack(first.id);
  assert.equal(await again.actions.reuse('notepad'), null); assert.deepEqual(again.calls, ['close 9', 'focus 1']);
});

function talk({ mode = 'act', enabled = true, busy = false } = {}) {
  const calls = [], timers = [], status = { textContent: '' };
  const context = vm.createContext({ Date, Math, Promise, String, Number, setTimeout: fn => timers.push(fn), clearTimeout: id => { if (id) timers[id - 1] = null; }, navigator: { language: 'en' },
    document: { querySelector: name => name === '#voice-early' ? { checked: enabled } : name === '#voice-wake' ? { checked: false } : status },
    window: { speechSynthesis: { speaking: false, cancel() {} }, fluffy: { cancelAgentTask() {}, stopVoice: async () => true, planTask: async () => ({}), warmModel() {},
      earlyStart: async step => { calls.push('start ' + step.name); return { id: calls.length, name: step.name }; }, earlyBack: async () => { calls.push('back'); return { closed: true, name: 'it' }; } } },
    isSubmittingTask: busy, activeAgentRun: null, activeScreenTask: null, submissionCancelled: false, submittingPrompt: '', nativeSpeaking: false, stopNativeSpeech() {}, speakAgentReply() {}, toast() {},
    sendTask: text => calls.push('task ' + text), $$: () => [], $: name => name === '#voice-conversation-status' ? status : { value: name === '#task-mode' ? mode : '' }, messageText: () => '', getActiveSpaceContext: () => '' });
  for (const file of ['local-commands.js', 'early-start.js', 'voice-turns.js', 'voice-conversation.js']) vm.runInContext(file.startsWith('voice-c') ? read(file) : '(function(module){' + read(file) + '\n})()', context);
  vm.runInContext("conversationVoice = { id: 'v', parts: [], previewId: '', preview: null }", context);
  const hear = (type, text, more = {}) => { context.event = { id: 'v', type, text, ...more }; vm.runInContext('receiveConversationVoice(event)', context); };
  const finish = async () => { for (let i = 0; i < timers.length; i++) { const fn = timers[i]; timers[i] = null; if (fn && /finishTurn|parts/.test(String(fn))) fn(); } await flush(); await flush(); };
  return { calls, hear, finish, status };
}
test('the app opens during the sentence and the task still gets the full request', async () => {
  const voice = talk();
  voice.hear('partial', 'open notepad and write'); assert.deepEqual(voice.calls, [], 'one guess is not enough');
  voice.hear('partial', 'open notepad and write a'); assert.deepEqual(voice.calls, ['start notepad']);
  assert.equal(voice.status.textContent, 'Listening · open notepad and write a'); voice.hear('partial', 'open not pad and right a'); voice.hear('partial', 'open notepad and write a list'); await flush(); assert.deepEqual(voice.calls, ['start notepad'], 'one odd guess changes nothing');
  voice.hear('final', 'open Notepad and write a list'); await voice.finish(); assert.deepEqual(voice.calls, ['start notepad', 'task open Notepad and write a list']);
});
test('a corrected word is taken back and the right app starts', async () => {
  const voice = talk();
  voice.hear('partial', 'Open Word and make', { paused: true }); voice.hear('partial', 'Open Word, no, Excel and make a table', { paused: true }); await flush(); await flush();
  assert.deepEqual(voice.calls, ['start Word', 'start Excel', 'back']);
  voice.hear('final', 'Open Word, no, Excel and make a table.'); await voice.finish(); assert.equal(voice.calls.at(-1), 'task Open Excel and make a table.'); assert.equal(voice.calls.length, 4);
  const dropped = talk(); dropped.hear('final', 'Open Word, never mind.'); await dropped.finish(); assert.deepEqual(dropped.calls, []); assert.match(dropped.status.textContent, /never mind/);
  const late = talk(); late.hear('partial', 'open Word and make', { paused: true }); late.hear('final', 'open Word and make a table, forget it.'); await late.finish(); assert.deepEqual(late.calls, ['start Word', 'back']);
});
test('nothing starts early in Ask first, when switched off, during a task or on unclear words', async () => {
  for (const options of [{ mode: 'ask' }, { mode: 'plan' }, { enabled: false }, { busy: true }]) { const voice = talk(options); voice.hear('partial', 'open Notepad and write a list', { paused: true }); assert.deepEqual(voice.calls.filter(call => call.startsWith('start')), [], JSON.stringify(options)); }
  const once = talk(); once.hear('partial', 'open Notepad and write a', { steady: true, confidence: 0.95 }); assert.deepEqual(once.calls, ['start Notepad']);
  const unclear = talk(); unclear.hear('partial', 'open Notepad and write a list', { paused: true, confidence: 0.5 }); assert.deepEqual(unclear.calls, []);
});

test('the first pause is listened to at once and reused when nothing follows', () => {
  const voice = (from, to) => t => t > from && t < to && (t * 5) % 1 < 0.75;
  const run = on => { const segments = createSegmenter(), found = []; for (let i = 0; i + FRAME <= RATE * 6; i += FRAME) { const frame = Float32Array.from({ length: FRAME }, (_, n) => { const t = (i + n) / RATE; return on(t) ? [1, 2, 3].reduce((sum, h) => sum + Math.sin(2 * Math.PI * 140 * h * t) / h, 0) * 0.15 : 0.0002 * Math.sin(n); });
    const result = segments.feed(frame); if (result.pause) found.push(['pause', i / RATE, result.pause]); if (result.phrase) found.push(['phrase', i / RATE, result.phrase]); } return found; };
  const once = run(voice(1, 2.4)); assert.deepEqual(once.map(item => item[0]), ['pause', 'phrase']); assert.equal(once[1][2].same, true); assert.ok(once[1][1] - once[0][1] > 0.25, 'a quarter of a second sooner');
  // Four seconds without a stop: one look on the way, at a gap between words.
  const segments = createSegmenter(), peeks = []; for (let i = 0; i + FRAME <= RATE * 6; i += FRAME) { const frame = Float32Array.from({ length: FRAME }, (_, n) => { const t = (i + n) / RATE; return t > 1 && t < 5 && (t * 5) % 1 < 0.5 ? [1, 2, 3].reduce((sum, h) => sum + Math.sin(2 * Math.PI * 140 * h * t) / h, 0) * 0.15 : 0.0002 * Math.sin(n); }); if (segments.feed(frame).peek) peeks.push(i / RATE); }
  assert.equal(peeks.length, 1); assert.ok(peeks[0] > 2.2 && peeks[0] < 3.2, String(peeks[0]));
  const a = voice(1, 2.4), b = voice(2.75, 4), twice = run(t => a(t) || b(t)); assert.deepEqual(twice.map(item => item[0]), ['pause', 'pause', 'phrase']); assert.equal(twice[2][2].same, true);
});
test('an old app list answers at once and is renewed behind the scenes', async () => {
  let now = 0, asked = 0, names = ['Notes']; const catalog = new AppCatalog({ now: () => now, ttl: 10, discoverShortcuts: async () => [], discoverStart: async () => { asked++; return names.map(name => ({ id: name, name, kind: 'start', target: name })); } });
  await catalog.list(); now = 20; names = ['Notes', 'Paint']; assert.equal((await catalog.resolve('Notes')).item.name, 'Notes'); await flush(); assert.equal(asked, 2);
  now = 40; names = ['Notes', 'Paint', 'Maps']; assert.equal((await catalog.resolve('Maps')).item.name, 'Maps', 'a new app is still found');
});
