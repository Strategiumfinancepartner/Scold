'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const { parseInstantCommand } = require('../src/tasks/local-commands'), { createQuickActions } = require('../src/main/quick-actions'), { commandFor } = require('../src/meetings/meeting-brain');
const { goalRisk } = require('../src/tasks/action-risk'), { speechDoubt } = require('../src/voice/voice-turns');
const parse = (text, inMeeting = false) => parseInstantCommand(text, { inMeeting });

test('timers and reminders are understood from speech', () => {
  for (const [text, ms, about = ''] of [['Set a timer for 10 minutes.', 600000], ['hey scold, start a five minute timer', 300000], ['timer for half an hour', 1800000], ['set a timer for one hour and thirty minutes', 5400000],
    ['set a timer for twenty five minutes', 1500000], ['Remind me in an hour to call Ali', 3600000, 'call Ali'], ['remind me to check the oven in 20 minutes', 1200000, 'check the oven']])
    assert.deepEqual(parse(text), { type: 'timer', action: 'start', ms, text: about }, text);
  assert.equal(parse('cancel the timer').action, 'cancel'); assert.equal(parse('how long is left on the timer').action, 'left');
  for (const text of ['remind me tomorrow to call Ali', 'remind me in the morning to call', 'set a timer for 3 days', 'what is a timer for']) assert.notEqual(parse(text)?.type, 'timer', text);
});
test('sound, media, desktop and lock run without a model, and other requests do not', () => {
  for (const [text, name] of [['next song', 'next'], ['show me the desktop', 'desktop'], ['Scold, lock my computer', 'lock']]) assert.equal(parse(text)?.name, name, text);
  for (const [text, action, value] of [['volume up', 'volume', '+10'], ['turn it down', 'volume', '-10'], ['turn up the volume', 'volume', '+10'], ['mute the sound', 'mute'], ['unmute the sound', 'unmute'], ['turn the sound off', 'mute']])
    assert.deepEqual([parse(text)?.action, parse(text)?.value], [action, value], text);
  assert.equal(parse('set the volume to 40 percent').value, 40); assert.equal(parse('volume thirty').value, 30);
  for (const text of ['turn down the invitation', 'what is the next song by Adele', 'mute', 'tidy the desktop', 'lock the front door', 'volume of a sphere', 'volume 400']) assert.notEqual(parse(text)?.type, 'pc', text);
});
test('meeting commands work only while Scold is in a meeting', () => {
  for (const [text, want] of [['Catch me up', { action: 'catch-up' }], ['leave the meeting', { action: 'leave' }], ['only listen', { action: 'mute', on: true }], ['any questions for me?', { action: 'questions' }], ['what is waiting for me', { action: 'questions' }],
    ['tell them that I will be five minutes late', { action: 'say', text: 'I will be five minutes late' }], ['my answer is yes, on Friday', { action: 'answer', text: 'yes, on Friday' }], ['note that Sara owns the budget', { action: 'mark', text: 'Sara owns the budget' }]]) {
    assert.deepEqual(parse(text, true), { type: 'meeting', ...want }, text); assert.notEqual(parse(text)?.type, 'meeting', text);
  }
  assert.equal(speechDoubt('tell them that we accept', 0.5, goalRisk('tell them that we accept')), 'confirm', 'badly heard words are checked before a meeting hears them');
});
test('anyone in the call can ask Scold to note something', () => {
  assert.equal(commandFor('Scold, please write down that Sara sends the budget.'), 'note'); assert.equal(commandFor('Scold, add an action item for the launch plan'), 'note');
  assert.equal(commandFor('Scold, stop taking notes'), 'leave'); assert.equal(commandFor('Please note that the office is closed'), '');
});
test('timers fire once, can be listed and cancelled, and Windows actions are a fixed list', async () => {
  const fired = [], ran = [], quick = createQuickActions({ platform: 'win32', run: async script => ran.push(script), onTimer: item => fired.push(item.text) });
  quick.startTimer({ ms: 1000, text: 'tea' }); quick.startTimer({ ms: 60000 });
  assert.deepEqual(quick.timers().map(item => item.text), ['tea', '']);
  await new Promise(resolve => setTimeout(resolve, 1100)); assert.deepEqual(fired, ['tea']); assert.equal(quick.cancelTimers(), 1); assert.equal(quick.timers().length, 0);
  assert.throws(() => quick.startTimer({ ms: 9e9 }), /24 hours/);
  await quick.pc('volume-set', '40; calc'); assert.doesNotMatch(ran[0], /calc/); await assert.rejects(quick.pc('constructor'), /Unknown/);
  await assert.rejects(createQuickActions({ platform: 'linux' }).pc('lock'), /Windows only/);
});
