'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

function conversation() {
  const sent = [], spoken = [], timers = [], status = { textContent: '' };
  const context = vm.createContext({ Date, Math, Number, String, Map, Set, Promise, ScoldVoiceTurns: require('../src/voice/voice-turns'), ScoldActionRisk: require('../src/tasks/action-risk'),
    setTimeout: fn => timers.push(fn), clearTimeout() {}, document: { querySelector: () => null }, $: () => status, $$: () => [],
    window: { fluffy: { warmModel() {}, cancelAgentTask() {}, planTask: async () => ({}) } }, activeAgentRun: null, activeScreenTask: null, isSubmittingTask: false,
    nativeSpeaking: false, stopNativeSpeech() {}, getActiveSpaceContext: () => '', sendTask: text => sent.push(text), toast() {}, speakAgentReply: text => spoken.push(text) });
  vm.runInContext(read('src/voice/voice-conversation.js') + "\nconversationVoice={id:'c',parts:[],previewId:'',preview:null};", context);
  const say = async (text, confidence) => { context.receiveConversationVoice({ id: 'c', type: 'final', text, confidence, quietMs: 900 }); for (const fn of timers.splice(0)) { fn(); await 0; } };
  return { say, sent, spoken, status };
}
test('ordinary speech with a middling score runs with no button or question', async () => {
  const voice = conversation();
  await voice.say('Open the calendar for tomorrow.', 0.6);
  assert.deepEqual(voice.sent, ['Open the calendar for tomorrow.']); assert.deepEqual(voice.spoken, []);
});
test('a doubtful request that could send or delete is asked aloud and answered by voice', async () => {
  const voice = conversation();
  await voice.say('Delete the holiday photos.', 0.5);
  assert.deepEqual(voice.sent, []); assert.match(voice.spoken[0], /Did you say: Delete the holiday photos/);
  await voice.say('Yes', 0.6); assert.deepEqual(voice.sent, ['Delete the holiday photos.']);
  await voice.say('Send it to Sam now.', 0.5); await voice.say('No', 0.9); assert.equal(voice.sent.length, 1);
  await voice.say('Send it to Sam now.', 0.5); await voice.say('Open my notes for today.', 0.9);
  assert.equal(voice.sent.at(-1), 'Open my notes for today.', 'a new request replaces the question');
});
test('unintelligible speech is not acted on', async () => {
  const voice = conversation(); await voice.say('Mum bull the green.', 0.2);
  assert.deepEqual(voice.sent, []); assert.match(voice.status.textContent, /did not catch/);
});
test('a desktop task finds its own window, and the whole screen only once allowed', async () => {
  const app = read('src/ui/app.js'), source = app.match(/async function findDesktopTarget\([\s\S]*?\n\}/)[0] + app.match(/function wholeScreenAllowed.*/)[0];
  const find = async ({ open = [], displays = 1, allowed, appears }) => {
    const items = [...Array.from({ length: displays }, (_, i) => ['screen:' + i, 'Display']), ...open.map((name, i) => ['window:' + i, name])], launched = [];
    const context = vm.createContext({ ScoldWindowTargets: require('../src/desktop/window-targets'), isSubmittingTask: true, submissionCancelled: false, setTimeout: fn => fn(), Promise,
      localStorage: { getItem: () => allowed ? 'on' : null }, refreshWindows: async () => { if (appears && launched.length) items.push(['window:9', appears]); },
      $: () => ({ options: items.map(([value, textContent]) => ({ value, textContent })) }), window: { fluffy: { openApp: async name => { launched.push(name); } } } });
    vm.runInContext(source, context);
    return [await context.findDesktopTarget('Notepad'), launched.length];
  };
  assert.deepEqual(await find({ open: ['Untitled - Notepad'] }), ['window:0', 0]);
  assert.deepEqual(await find({ appears: 'Untitled - Notepad' }), ['window:9', 1]);
  assert.deepEqual(await find({ open: ['a - Notepad', 'b - Notepad'] }), ['', 0], 'two matches are not guessed or reopened');
  assert.deepEqual(await find({ open: ['a - Notepad', 'b - Notepad'], allowed: true }), ['screen:0', 0]);
  assert.deepEqual(await find({ open: ['a - Notepad', 'b - Notepad'], allowed: true, displays: 2 }), ['', 0]);
});
