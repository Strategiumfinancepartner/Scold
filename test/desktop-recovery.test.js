'use strict';
// Failures that used to stop a desktop task, or keep it going for ever.
const test = require('node:test'), assert = require('node:assert/strict'), vm = require('node:vm'), fs = require('node:fs'), path = require('node:path');
const DesktopActions = require('../src/desktop/desktop-actions'), { requestCheckedDecision } = require('../src/desktop/desktop-decision'), { steadyAround, safeWhileMoving, meaningfulFrameChange } = require('../src/desktop/frame-observer');
const { desktopInstructions, desktopMessage } = require('../src/desktop/desktop-instructions'), { sameAgain, wayIsClear, keepGoing, refusedPlan } = require('../src/tasks/task-handoff');
const capture = { width: 1000, height: 800, elements: [{ id: 0, name: 'Save', role: 'Button', x: 10, y: 10, width: 100, height: 20, state: 'focused', automationId: 'x' }, { id: 1, name: 'Name', role: 'Edit', x: 10, y: 60, width: 200, height: 20, value: 'Ali', help: '' }, { id: 2, name: 'OK', role: 'Button', x: 0, y: 0, width: 10, height: 10 }, { id: 3, name: 'OK', role: 'Button', x: 50, y: 0, width: 10, height: 10 }] };
const plan = (...actions) => ({ status: 'continue', summary: 's', actions });
const resolve = (value, background = true, target = capture) => DesktopActions.resolvePlan(value, target, background).actions;

test('keys are understood however they are written, and unknown ones are refused', () => {
  const press = key => resolve(plan({ type: 'key', key }))[0].key;
  for (const [key, name] of [['Delete', 'DELETE'], ['control+enter', 'CTRL+ENTER'], ['Shift + Enter', 'SHIFT+ENTER'], ['Escape', 'ESC'], ['down', 'ARROWDOWN'], ['ctrl++', 'CTRL+PLUS'], ['shift+ctrl+s', 'CTRL+SHIFT+S'], ['Ctrl+Backspace', 'CTRL+BACKSPACE'], ['space', 'SPACE'], ['win+left', 'WIN+ARROWLEFT']]) assert.equal(press(key), name, key);
  for (const key of ['CTRL+ALT+DELETE', 'WIN+R', 'WIN+L', 'PRINT', '']) assert.throws(() => press(key), /unsupported|Windows key/, key);
  assert.throws(() => press('WIN'), /whole display/); assert.equal(resolve(plan({ type: 'key', key: 'WIN' }), false, { ...capture, scope: 'screen' })[0].key, 'WIN');
});
test('every key Scold may send exists in the Windows helper', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'native', 'FluffyDesktop.cs'), 'utf8'), table = source.slice(source.indexOf('Dictionary<string, ushort> Keys'), source.indexOf('};', source.indexOf('Dictionary<string, ushort> Keys')));
  const known = new Set([...table.matchAll(/\{ "(\w+)", \d+ \}/g)].map(match => match[1]));
  for (const key of DesktopActions.keys) { const name = key.split('+').at(-1); assert.ok(known.has(name) || /^[A-Z0-9]$|^F\d{1,2}$/.test(name), key); }
});
test('a slip in a control number is put right by its name, and a real mistake is not guessed', () => {
  assert.equal(resolve(plan({ type: 'uia_click', elementId: 7, expectedName: 'Save' }))[0].elementId, 0);
  assert.throws(() => resolve(plan({ type: 'uia_click', elementId: 7, expectedName: 'OK' })), /no control 7 named “OK”/, 'two controls have this name');
  assert.throws(() => resolve(plan({ type: 'click', elementId: 44 })), /no control 44/); assert.throws(() => resolve(plan()), /names no action/);
  assert.deepEqual(resolve(plan({ type: 'uia_click', elementId: 0 }), false), [{ type: 'click', x: 60, y: 20 }]);
});
test('a plan that cannot run is corrected once instead of stopping the task', async () => {
  const asked = [], replies = [plan({ type: 'uia_click', elementId: 44, expectedName: 'Send' }), plan({ type: 'uia_click', elementId: 0, expectedName: 'Save' })];
  const request = async (_settings, _key, _instructions, messages) => { asked.push(messages[0].content); return JSON.stringify(replies[asked.length - 1]); };
  const check = value => DesktopActions.resolvePlan(value, capture, true), ask = () => requestCheckedDecision(check, request, { provider: 'x', model: 'm' }, 'k', 'I', [{ role: 'user', content: 'Task' }], 'img', null);
  assert.equal(JSON.parse(await ask()).actions[0].elementId, 0); assert.equal(asked.length, 2); assert.match(asked[1], /was not run\. There is no control 44 named “Send”/);
  replies[1] = replies[0]; asked.length = 0; await assert.rejects(ask(), /no control 44/); assert.equal(asked.length, 2);
});
test('the model sees what is switched on and filled in, without empty details', () => {
  const seen = desktopMessage({ capture: { ...capture, name: 'App' }, prompt: 'Save it' });
  assert.match(seen, /"state":"focused"/); assert.match(seen, /"value":"Ali"/); assert.doesNotMatch(seen, /automationId|"help":""|strictBackground/);
  assert.match(desktopMessage({ capture: { ...capture, name: 'App' }, prompt: 'x', strict: true }), /strictBackgroundSupported/);
  assert.doesNotMatch(desktopInstructions({ strict: true }), /double_click|Keys:/); assert.match(desktopInstructions({ scope: 'screen' }), /WIN opens Start/); assert.doesNotMatch(desktopInstructions({}), /WIN opens Start|uia_type",/);
});
test('a click beside a playing video is safe, and one on it is not', () => {
  const before = Array(640).fill(100), after = before.map((value, i) => i % 32 > 15 && Math.floor(i / 32) < 10 ? 200 : value);
  assert.equal(meaningfulFrameChange(before, after), true); assert.equal(steadyAround(before, after, .1, .9), true); assert.equal(steadyAround(before, after, .8, .2), false); assert.equal(steadyAround(null, after, 0, 0), false);
  const view = { frame: before, width: 1000, height: 500 }, on = (scope, ...actions) => safeWhileMoving({ ...view, scope }, after, actions), key = { type: 'key', key: 'SPACE' };
  assert.equal(on('window', key), true); assert.equal(on('window', { type: 'click', x: 100, y: 450 }, key), true); assert.equal(on('window', { type: 'click', x: 900, y: 50 }), false); assert.equal(on('window', { type: 'uia_click', elementId: 1, x: 900, y: 50 }), true);
  assert.equal(on('screen', key), false); assert.equal(on('screen', { type: 'click', x: 100, y: 450 }, { type: 'type', text: 'a' }), true);
});
test('looking at the same page again points to the step that is still open', () => {
  const read = 'Read the current browser page', click = 'Click browser control Opening hours', seen = [read + ': {"text":"Welcome"}', click + ' failed: covered. No action was run.. Nothing was changed. Correct the target'];
  assert.equal(sameAgain(read, '{"text":"Other"}', seen), ''); assert.match(sameAgain(read, '{"text":"Welcome"}', seen), /still not been done: Click browser control Opening hours/);
  assert.doesNotMatch(sameAgain(read, '{"text":"Welcome"}', [...seen, click + ': {}']), /still not been done/);
  const note = wayIsClear([...seen, 'Click Accept all: {}']); assert.match(note, /Click browser control Opening hours/); assert.equal(wayIsClear([...seen, note]), ''); assert.equal(wayIsClear([...seen, click + ': {}']), '');
  const says = reply => keepGoing({ route: 'chat', reply, steps: [] }, ['a', 'b', 'c']);
  assert.match(says('Checking the page content to confirm.'), /no step in the plan/); assert.match(says('I’ll open the page now.'), /no step/); assert.equal(says('They close at 9:30 pm.'), ''); assert.equal(says('Opened the file and saved it.'), '');
});
test('the same page is not read a third time in a row', () => {
  const policy = require('../src/ai/decision-policy'), look = { tool: 'browser_read_page', args: {} }, entry = (step, status) => policy.ledgerEntry(step, status), once = [entry(look, 'uncertain'), entry(look, 'completed')];
  assert.equal(policy.assessPlan({ steps: [look] }, once).accepted, true); assert.match(policy.assessPlan({ steps: [look] }, [...once, ...once]).problems[0], /twice in a row/);
  assert.equal(policy.assessPlan({ steps: [look] }, [...once, ...once, entry({ tool: 'browser_click', args: { text: 'Next' } }, 'completed')]).accepted, true);
});
test('a refused plan leads to another way, twice at most', () => {
  const error = Error('The proposed action repeats a failed or uncertain step. No new action was run. Already completed open_app. Use its recorded result.');
  const first = refusedPlan(error, []); assert.match(first, /Already completed open_app/); assert.ok(refusedPlan(error, [first])); assert.equal(refusedPlan(error, [first, first]), ''); assert.equal(refusedPlan(Error('Add an API key.'), []), '');
  assert.match(refusedPlan(Error('Invalid task plan: step 1: each step needs a supported tool name.'), []), /supported tool name/);
});

async function runLoop({ analyze, execute, elements = [] }) {
  const makeNode = tag => ({ tag, children: [], style: {}, dataset: {}, append(...c) { this.children.push(...c); }, replaceChildren() {}, setAttribute() {}, before() {}, click() { return this.onclick?.(); }, remove() {} });
  const task = { answer: makeNode('div'), body: {}, sessionSteps: 0, sourceId: 'window:3', text: 'Mute the video', mode: 'act', progress: [], pendingDirections: [] }, analyses = [];
  let captures = 0, paused = '', stop;
  const finished = new Promise((done, fail) => { stop = done; setTimeout(() => fail(new Error('still going after ' + analyses.length + ' requests')), 4000).unref(); });
  const context = vm.createContext({ console, performance, setTimeout, activeSpaceId: 'personal', task, localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, $: () => null,
    document: { createElement: makeNode, createTextNode: text => ({ text }) }, DesktopActions, DesktopSafety: require('../src/desktop/desktop-safety'),
    // Every picture differs from the last one, as with a video.
    ScoldFrames: { previewSignature: async () => Array(100).fill(captures * 50 % 250), frameDifference: require('../src/desktop/frame-observer').frameDifference },
    parseLocalScreenCommand: () => null, setAgentMood() {}, persistAgentThread() {},
    window: { fluffy: { captureDesktopWindow: async () => ({ captureId: 'c', image: 'image-' + ++captures, name: 'Player', provider: 'test', sourceId: 'window:3', width: 640, height: 480, elements, timings: {} }),
      analyzeDesktopWindow: async payload => { analyses.push(payload); if (analyses.length > 60) throw new Error('endless'); return { output: JSON.stringify(await analyze(payload, analyses.length)), sourceId: 'window:3', width: 640, height: 480, timings: {} }; },
      executeDesktopActions: async payload => execute(payload, analyses.length), discardDesktopPreview() {}, showAgentWindow() {}, agentState: async () => {} } } });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src/desktop/screen-agent.js'), 'utf8'), context);
  context.pauseForManualControl = (_task, reason) => { paused = reason; stop(); };
  context.finishScreenTask = (_task, message) => { paused = 'finished: ' + message; stop(); };
  vm.runInContext('activeScreenTask = task; void previewScreenRound(task)', context);
  await finished;
  return { task, analyses, paused };
}
const click = { status: 'continue', summary: 'Mute', actions: [{ type: 'click', x: 20, y: 20 }] }, done = { status: 'done', summary: 'Muted', actions: [] };
test('a window that never stands still is worked in after two tries', async () => {
  let ran = 0;
  const { analyses, paused } = await runLoop({ analyze: payload => { if (!payload.moving) throw new Error('Selected window changed during analysis. Capture a fresh preview.'); return ran ? done : click; }, execute: () => { ran++; } });
  assert.equal(ran, 1); assert.match(paused, /finished: Muted/); assert.equal(analyses.length, 4);
});
test('repeated failures on a changing window end instead of asking the model for ever', async () => {
  const changing = await runLoop({ analyze: () => { throw new Error('Selected window changed during analysis. Capture a fresh preview.'); }, execute: () => {} });
  assert.ok(changing.analyses.length <= 6, String(changing.analyses.length)); assert.match(changing.paused, /changed during analysis/);
  const failing = await runLoop({ analyze: () => click, execute: () => { throw new Error('The accessible control is no longer available.'); } });
  assert.equal(failing.analyses.length, 3); assert.match(failing.paused, /no longer available/);
});
