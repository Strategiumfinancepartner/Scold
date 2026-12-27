'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const { createPcControl, matchWindows, settingsPage } = require('../src/main/pc-control');
const { parseInstantCommand } = require('../src/tasks/local-commands'), { validStep, planIssue } = require('../src/ai/plan-validation');
const { buildInstructions } = require('../src/ai/planner-instructions'), { mustAsk } = require('../src/tasks/action-risk');
const { recoveryAdvice } = require('../src/ai/recovery-policy'), { canFinishDirect } = require('../src/tasks/outcome-evidence'), policy = require('../src/ai/decision-policy');

const open = [{ handle: '1', title: 'Inbox - Gmail - Google Chrome', program: 'chrome', state: 'normal' }, { handle: '2', title: '*notes.txt - Notepad', program: 'Notepad', state: 'minimized' },
  { handle: '3', title: 'Report.docx - Word', program: 'WINWORD', state: 'maximized' }, { handle: '4', title: 'Downloads', program: 'explorer', state: 'normal' }, { handle: '5', title: 'How to use Word well - Google Chrome', program: 'chrome', state: 'normal' }];
function pretend({ windows = open, answers = {}, ...options } = {}) {
  const calls = [];
  const run = async (file, args) => {
    const name = file === 'helper' ? args.join(' ') : file; calls.push(file === 'helper' ? name : [file, ...args].join(' '));
    if (name === '--windows') return JSON.stringify([{ handle: '9', title: 'Fluffy Scold', program: 'Fluffy Scold', state: 'normal', front: true }, ...windows]);
    const found = Object.keys(answers).find(key => name.startsWith(key)), answer = found && answers[found];
    if (answer instanceof Error) throw answer;
    if (answer !== undefined) return typeof answer === 'string' ? answer : JSON.stringify(answer);
    if (args[0] === '--window') return JSON.stringify({ title: windows.find(item => item.handle === args[1]).title, open: args[2] !== 'close', state: 'normal' });
    return '';
  };
  return { calls, pc: createPcControl({ platform: 'win32', helperPath: () => 'helper', run, own: 'Fluffy Scold', ...options }) };
}

test('a window is found by its app, its title or as the current one, and never Scold itself', async () => {
  const titles = text => matchWindows(open, text).map(item => item.handle).join('');
  for (const [text, handles] of [['chrome', '15'], ['all chrome windows', '15'], ['the word window', '3'], ['notepad', '2'], ['current', '1'], ['this window', '1'], ['the window', '1'], ['file explorer', '4'], ['downloads', '4'], ['Gmail', '1'], ['calculator', '']]) assert.equal(titles(text), handles, text);
  const { pc, calls } = pretend();
  assert.match((await pc.run({ action: 'maximize', target: 'current' })).message, /Gmail.*fills the screen/); assert.equal(calls.at(-1), '--window 1 maximize');
  assert.match((await pc.run({ action: 'snap_left', target: 'Word' })).message, /left half/); assert.equal(calls.at(-1), '--window 3 left');
  const listed = await pc.run({ action: 'windows' }); assert.equal(listed.windows.length, 5); assert.ok(!JSON.stringify(listed).includes('handle'));
});
test('closing asks which window when several fit, and says when an app holds on', async () => {
  const { pc, calls } = pretend();
  await assert.rejects(pc.run({ action: 'close', target: 'chrome' }), /Several windows match.*No action was run\.$/); assert.ok(!calls.some(call => call.includes('close')));
  assert.match((await pc.run({ action: 'close', target: 'all chrome' })).message, /2 windows changed/);
  const unsaved = pretend({ answers: { '--window 2 close': { title: '*notes.txt - Notepad', open: true, state: 'normal' } } });
  const held = await unsaved.pc.run({ action: 'close', target: 'notepad' }); assert.match(held.message, /did not close yet/); assert.equal(held.complete, false);
  const missing = await pc.run({ action: 'focus', target: 'Photoshop' }).catch(error => error);
  assert.match(missing.message, /No open window matches.*Gmail/); assert.equal(recoveryAdvice({ tool: 'pc_control', args: { action: 'focus' } }, missing).notRun, true);
});
test('sound, brightness, colours and settings report what Windows says', async () => {
  const pressed = [], quick = { pc: async (...args) => pressed.push(args) }, urls = [];
  const { pc, calls } = pretend({ quick, openExternal: async url => urls.push(url), answers: { '--sound': { volume: 40, muted: false }, '--theme': { dark: true }, 'powershell.exe': '55' } });
  assert.match((await pc.run({ action: 'volume', value: '40%' })).message, /40 percent/); assert.equal(calls.at(-1), '--sound 40');
  assert.match((await pc.run({ action: 'dark_mode' })).message, /dark/); assert.equal(calls.at(-1), '--theme dark');
  assert.match((await pc.run({ action: 'brightness', value: '+20' })).message, /percent/); assert.match(calls.at(-1), /\[byte\]75/);
  await assert.rejects(pc.run({ action: 'brightness', value: '5; calc' }), /No action was run/); await assert.rejects(pc.run({ action: 'volume', value: 'loud' }), /No action was run/);
  await pc.run({ action: 'settings', target: 'Wi-Fi settings' }); assert.deepEqual(urls, ['ms-settings:network-wifi']);
  await assert.rejects(pc.run({ action: 'settings', target: 'the moon' }), /does not know/);
  const old = pretend({ quick, answers: { '--sound': Error('Unable to cast COM object'), 'powershell.exe': Error('Not supported') } });
  await old.pc.run({ action: 'volume', value: '-10' }); assert.deepEqual(pressed.at(-1), ['volume-down', 10], 'the volume keys are the fallback');
  await assert.rejects(old.pc.run({ action: 'brightness', value: 50 }), /buttons on the monitor/);
  assert.equal(settingsPage('printers & scanners'), 'printers'); assert.equal(settingsPage(undefined), ''); assert.equal(settingsPage('qwerty'), null);
});
test('status leaves out what this PC does not have', async () => {
  const { pc } = pretend({ online: () => true, answers: { '--power': { battery: null, plugged: true, minutes: null, dark: false }, '--sound': Error('No speakers or headphones are connected.') } });
  const now = await pc.run({ action: 'status' }); assert.equal(now.battery, 'none'); assert.equal(now.internet, 'connected'); assert.ok(!('volume' in now)); assert.match(now.message, /Free memory/);
});
test('shutting down always needs a person, never forces apps, and can be called off', async () => {
  const timers = [], { pc, calls } = pretend({ schedule: (work, ms) => timers.push({ work, ms }), cancel: id => { timers[id - 1].off = true; } });
  assert.match((await pc.run({ action: 'shut_down', value: 30 })).message, /in 30 minutes/); assert.equal(timers[0].ms, 1800000); assert.ok(!calls.length);
  assert.match((await pc.run({ action: 'cancel_shutdown' })).message, /cancelled/); assert.ok(timers[0].off);
  await pc.run({ action: 'restart' }); assert.equal(calls.at(-1), 'shutdown.exe /r /t 0');
  await assert.rejects(pc.run({ action: 'shut_down', value: 'soon' }), /minutes/);
  assert.equal(mustAsk('power', { askIrreversible: false }), true); assert.equal(parseInstantCommand('shut down my computer'), null, 'one spoken line never shuts a PC down');
  await assert.rejects(createPcControl({ platform: 'linux' }).run({ action: 'lock' }), /Windows only/); await assert.rejects(pc.run({ action: 'constructor' }), /Unknown/);
});
test('the planner knows the tool and its plans are checked', () => {
  assert.match(buildInstructions({ windows: true }), /pc_control\(\{action/); assert.doesNotMatch(buildInstructions({ windows: false }), /pc_control/);
  const step = args => ({ tool: 'pc_control', args });
  for (const args of [{ action: 'minimize', target: 'Chrome' }, { action: 'volume', value: 30 }, { action: 'brightness', value: '+10' }, { action: 'settings', target: 'bluetooth' }, { action: 'settings' }]) assert.ok(validStep(step(args)), JSON.stringify(args));
  for (const args of [{ action: 'format' }, { action: 'volume' }, { action: 'settings', target: 'the moon' }, { action: 'close', target: { a: 1 } }]) assert.ok(!validStep(step(args)), JSON.stringify(args));
  assert.match(planIssue({ route: 'tools', reply: 'x', steps: [step({ action: 'format' })] }), /pc_control needs an action from/);
  assert.equal(policy.isReadOnly(step({ action: 'status' })), true); assert.equal(policy.isReadOnly(step({ action: 'close', target: 'x' })), false);
  assert.equal(canFinishDirect('Minimise Chrome', 'pc_control'), true); assert.equal(canFinishDirect('Mute the sound and maximise Word', 'pc_control'), false);
});
test('spoken window and settings requests run at once, and look-alikes do not', () => {
  for (const [text, action, target] of [['minimise chrome', 'minimize', 'chrome'], ['Maximize this window', 'maximize', 'current'], ['close notepad', 'close', 'notepad'], ['close this window', 'close', 'current'], ['switch to Word', 'focus', 'word'], ['put Spotify on the left', 'snap_left', 'spotify'],
    ['move this to the other screen', 'next_display', 'current'], ['switch to dark mode', 'dark_mode'], ['turn off dark mode', 'light_mode'], ['open wifi settings', 'settings', 'wifi'], ['open settings', 'settings', ''], ['how much battery do I have', 'status'], ['what windows are open', 'windows'], ['put my computer to sleep', 'sleep']])
    assert.deepEqual([parseInstantCommand(text)?.action, parseInstantCommand(text)?.target], [action, target], text);
  assert.equal(parseInstantCommand('set brightness to 50').value, 50); assert.equal(parseInstantCommand('brightness up').value, '+20');
  for (const text of ['close it', 'close the tab', 'close the deal', 'close my account', 'switch to the second tab', 'bring up the report', 'restart my computer', 'open the settings for chrome', 'close Word without saving', 'quit']) assert.notEqual(parseInstantCommand(text)?.type, 'control', text);
});
