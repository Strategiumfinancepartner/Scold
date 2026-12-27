'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { EventEmitter } = require('node:events');
const { describeChanges, readAhead } = require('../src/desktop/screen-awareness');
const { diagnose, missed } = require('../src/desktop/desktop-diagnosis');
const { create } = require('../src/tasks/task-context');
const { readOrder } = require('../src/tasks/steering');
const { createWindowWatcher } = require('../src/desktop/window-watcher');
const { contradictions } = require('../src/desktop/window-state-check');
const { streamActions } = require('../src/desktop/desktop-decision');
const { describeApp } = require('../src/desktop/app-frameworks');

const el = (id, role, name, extra = {}) => ({ id, role, name, enabled: true, x: id * 30, y: 20, width: 24, height: 20, ...extra });
const editor = [el(1, 'Button', 'File'), el(2, 'Button', 'Edit'), el(3, 'Edit', 'Name', { value: '' }), el(4, 'CheckBox', 'Bold', { state: 'off' })];

test('changes between two looks are named, not just counted', () => {
  assert.equal(describeChanges(editor, editor).any, false);
  const typed = describeChanges(editor, editor.map(item => item.id === 3 ? { ...item, value: 'Ana' } : item.id === 4 ? { ...item, state: 'on' } : item));
  assert.match(typed.summary, /“Name” now holds “Ana”; “Bold” is now on/);
  const asked = describeChanges(editor, [...editor, el(5, 'Text', 'Save changes to notes?'), el(6, 'Button', 'Save'), el(7, 'Button', "Don't save"), el(8, 'Button', 'Cancel')]);
  assert.equal(asked.dialog, 'Save changes to notes?');
  const failed = describeChanges(editor, [...editor, el(5, 'Text', 'Could not save: disk is full')]);
  assert.match(failed.problem, /disk is full/);
  assert.equal(describeChanges([], editor).any, false, 'a first look is not a change');
  // The keyboard focus moves with every step and says nothing by itself.
  assert.equal(describeChanges([el(1, 'Edit', 'A', { state: 'focused' })], [el(1, 'Edit', 'A')]).any, false);
});

test('a follow-up runs without a new look only when exactly the announced thing appears', () => {
  const next = { when: 'Save as', actions: [{ type: 'uia_click', expectedName: 'Desktop' }] };
  const after = [...editor, el(5, 'Window', 'Save as'), el(6, 'ListItem', 'Desktop')], changes = describeChanges(editor, after);
  assert.deepEqual(readAhead(next, after, changes).actions, [{ type: 'uia_click', elementId: 6, expectedName: 'Desktop' }]);
  assert.ok(readAhead({ ...next, when: 'The Save as dialog opens' }, after, changes));
  assert.equal(readAhead(next, editor, describeChanges(editor, editor)), null);
  assert.equal(readAhead(next, [...after, el(7, 'Button', 'Desktop')], changes), null, 'two controls with that name');
  assert.equal(readAhead(next, after, changes, { risky: () => true }), null);
  const broken = [...after, el(8, 'Text', 'Access denied')];
  assert.equal(readAhead(next, broken, describeChanges(editor, broken)), null, 'an error needs a look');
  assert.equal(readAhead({ ...next, actions: [{ type: 'key', key: 'ENTER' }] }, after, changes), null, 'only named controls');
});

test('failures are named, and steps that never ran are said to be safe to repeat', () => {
  assert.equal(diagnose(Error('Windows is asking for permission or is locked right now.')).next, 'user');
  assert.deepEqual([diagnose(Error('The control is switched off right now, so nothing was pressed.')).ran, diagnose(Error('Another window covers that position.')).ran], [false, false]);
  assert.equal(diagnose(Error('A window opened: "Save changes?". The remaining steps were not run.')).kind, 'dialog');
  assert.equal(diagnose(Error('something new')).ran, true, 'an unknown failure may have run');
  assert.match(missed([{ type: 'uia_click' }], []), /no visible screen change.*ENTER/);
  assert.equal(missed([{ type: 'uia_type' }], [{ outcome: 'confirmed' }]), '');
});

test('a task remembers windows, files and facts, survives a restart and never keeps a secret', () => {
  const context = create();
  context.visit('Budget.xlsx - Excel', 'window:1:0'); context.did('Read the total');
  context.learn({ remember: ['Total is 4,210', 'password: hunter2', 'key AIzaSyA1234567890abcdefghijk'], pending: ['Write the mail'] });
  context.visit('Inbox - Outlook', 'window:2:0');
  const again = create(JSON.parse(JSON.stringify(context.save())));
  assert.match(again.describe(), /Budget\.xlsx - Excel \(Read the total\)[\s\S]*Total is 4,210[\s\S]*Still to do: Write the mail/);
  assert.ok(!/hunter2|AIza/.test(again.describe()));
  assert.equal(again.windowFor('Excel'), 'window:1:0');
  assert.equal(again.windowFor('Word'), '');
  assert.deepEqual(create('junk').data.apps, []);
});

test('short orders act at once and other words stay a direction', () => {
  for (const [said, kind] of [['Stop.', 'stop'], ['hold on', 'pause'], ['Let me do it', 'takeover'], ['please continue', 'resume'], ['no, undo that', 'undo'], ['Skip this step', 'skip'],
    ['stop the music in Spotify', 'direction'], ['continue with the second file', 'direction'], ['use the other tab', 'direction']]) assert.equal(readOrder(said).kind, kind, said);
  assert.equal(readOrder('use the other tab').direction, 'use the other tab');
});

test('done is refused when the window itself says otherwise', () => {
  assert.equal(contradictions({ goal: 'Save the note', name: '*notes - Notepad', elements: editor }).against.length, 1);
  assert.equal(contradictions({ goal: 'Save the note', name: 'notes - Notepad', elements: editor }).against.length, 0);
  assert.match(contradictions({ goal: 'Fill in the name', elements: editor, unconfirmed: [{ name: 'Name', text: 'Ana' }] }).against[0], /still empty/);
  // A page may contain the word error. That alone must not refuse a finished task.
  const page = contradictions({ goal: 'Read the page', elements: [...editor, el(9, 'Text', 'Error handling in Go')], before: editor });
  assert.equal(page.against.length, 0); assert.equal(page.notes.length, 1);
});

test('steps are handed over while the plan is written, but never a sensitive or doubtful one', () => {
  const elements = [el(1, 'Edit', 'Title'), el(2, 'Button', 'Bold'), el(3, 'Button', 'Send')], capture = { width: 800, height: 600, elements };
  const play = raw => { const seen = []; const feed = streamActions({ capture, background: true, onAction: item => seen.push(item.action.expectedName) }); for (let i = 5; i <= raw.length + 4; i += 5) feed('', raw.slice(0, i)); return seen; };
  const plan = (actions, extra = {}) => JSON.stringify({ summary: 'Go', status: 'continue', confidence: 'high', ...extra, actions });
  const type = { type: 'uia_type', elementId: 1, expectedName: 'Title', text: 'Plan "A"' }, bold = { type: 'uia_click', elementId: 2, expectedName: 'Bold' }, send = { type: 'uia_click', elementId: 3, expectedName: 'Send' };
  assert.deepEqual(play(plan([type, bold])), ['Title', 'Bold']);
  assert.deepEqual(play(plan([type, send, bold])), ['Title'], 'sending waits for the whole plan and its review');
  assert.deepEqual(play(plan([bold], { confidence: 'low' })), []);
  assert.deepEqual(play(plan([{ ...bold, elementId: 9, expectedName: 'Gone' }])), []);
  assert.deepEqual(play(plan([], { status: 'done' })), []);
});

test('the window watcher reports changes, dialogs and rest, and stops when the helper ends', async () => {
  const children = [];
  const watcher = createWindowWatcher({ executable: 'helper', spawn: () => { const child = new EventEmitter(); child.stdout = new EventEmitter(); child.stdin = { end() {}, on() {} }; child.kill = () => {}; children.push(child); return child; } });
  assert.equal(await watcher.settle(), 'unknown');
  watcher.follow('42'); const say = value => children[0].stdout.emit('data', JSON.stringify(value) + '\r\n');
  say({ ready: true }); const mark = watcher.mark();
  assert.equal(watcher.since(mark).changed, false);
  const resting = watcher.settle({ quietMs: 60, maxMs: 1000, fresh: true }); const started = Date.now();
  setTimeout(() => say({ changed: 3 }), 40);
  assert.equal(await resting, 'still'); assert.ok(Date.now() - started >= 95, 'a change starts the quiet time again');
  children[0].stdout.emit('data', '{"opened":"Save'); children[0].stdout.emit('data', ' as"}\n');
  assert.deepEqual(watcher.since(mark).opened, ['Save as']);
  const busy = setInterval(() => say({ changed: 1 }), 10);
  assert.equal(await watcher.settle({ quietMs: 60, maxMs: 200 }), 'moving'); clearInterval(busy);
  children[0].emit('close'); assert.equal(watcher.mark(), null); assert.equal(watcher.since(mark).known, false);
  watcher.stop();
});

test('a switched-off control is refused with the reason before anything runs', () => {
  const { resolvePlan } = require('../src/desktop/desktop-actions'), capture = { width: 800, height: 600, elements: [el(1, 'Button', 'Next', { enabled: false })] };
  for (const type of ['click', 'uia_click']) assert.throws(() => resolvePlan({ status: 'continue', actions: [{ type, elementId: 1, expectedName: 'Next' }] }, capture, true), /“Next” is switched off right now/);
});

test('the kind of app shapes the advice', () => {
  assert.match(describeApp({ framework: 'Win32', program: 'EXCEL' }, []), /Office Excel/);
  assert.match(describeApp({ framework: 'Chrome' }, []), /very few controls/);
  assert.equal(describeApp({}, []), '');
});

// The real task loop with a pretend Windows and a pretend model.
function loop({ looks, analyze, execute = async payload => ({ count: payload.actions.length }) }) {
  const calls = { analyses: [], executed: [], cancelled: [], captures: [], paused: '', finished: '' }, ready = new Set(), saved = new Map();
  const makeNode = tag => ({ tag, children: [], style: {}, dataset: {}, append(...c) { this.children.push(...c); }, replaceChildren() {}, setAttribute() {}, before() {}, remove() {}, click() { return this.onclick?.(); } });
  const task = { taskId: 't', answer: makeNode('div'), body: {}, sessionSteps: 0, sourceId: 'window:3:0', text: 'Do it', mode: 'act', progress: [], pendingDirections: [], backgroundControl: true };
  let look = 0;
  const context = vm.createContext({ console, performance, setTimeout, crypto, activeSpaceId: 'personal', task, toast() {}, $: () => null,
    localStorage: { getItem: key => saved.get(key) || null, setItem: (key, value) => saved.set(key, value), removeItem: key => saved.delete(key) },
    document: { createElement: makeNode, createTextNode: text => ({ text }) },
    DesktopActions: require('../src/desktop/desktop-actions'), DesktopSafety: require('../src/desktop/desktop-safety'), ScoldAwareness: require('../src/desktop/screen-awareness'), ScoldDiagnosis: require('../src/desktop/desktop-diagnosis'), ScoldTaskContext: require('../src/tasks/task-context'), ScoldSteering: require('../src/tasks/steering'),
    ScoldFrames: { previewSignature: async image => Array(256 * 160).fill(Number(image.split('-')[1]) * 20), frameDifference: require('../src/desktop/frame-observer').frameDifference },
    setAgentMood() {}, persistAgentThread() {},
    window: { fluffy: {
      captureDesktopWindow: async (id, options) => { calls.captures.push(options); const elements = looks[Math.min(look++, looks.length - 1)]; return { captureId: 'c' + look, image: 'image-' + look, name: 'App', provider: 'test', sourceId: id, width: 800, height: 600, elements, opened: [], timings: {} }; },
      onDesktopActionReady: callback => { ready.add(callback); return () => ready.delete(callback); },
      analyzeDesktopWindow: async payload => { calls.analyses.push(payload); const plan = await analyze(payload, calls.analyses.length, item => { for (const callback of ready) callback({ captureId: payload.captureId, summary: 'Go', ...item }); }); return { output: JSON.stringify(plan), sourceId: 'window:3:0', width: 800, height: 600, timings: {} }; },
      executeDesktopActions: async payload => { calls.executed.push(Array.from(payload.actions, action => action.expectedName || action.type)); return execute(payload, calls.executed.length); },
      cancelDesktopAnalysis: id => calls.cancelled.push(id), cancelDesktopExecution() {}, discardDesktopPreview() {}, showAgentWindow() {}, hideAgentForTakeover() {}, agentState: async () => {} } } });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src/desktop/screen-agent.js'), 'utf8'), context);
  const finish = context.finishScreenTask, pause = context.pauseForManualControl;
  const ended = new Promise(resolve => {
    context.finishScreenTask = (...args) => { calls.finished = args[1]; finish(...args); resolve(); };
    context.pauseForManualControl = (...args) => { calls.paused = args[1]; pause(...args); resolve(); };
  });
  vm.runInContext('activeScreenTask = task; void previewScreenRound(task)', context);
  return { calls, task, ended, context, saved };
}
const bold = { type: 'uia_click', elementId: 2, expectedName: 'Edit', x: 72, y: 30 }, named = { type: 'uia_type', elementId: 3, expectedName: 'Name', text: 'Ana', x: 102, y: 30 };
const done = { status: 'done', summary: 'Finished', actions: [], evidence: 'seen' };
const filled = editor.map(item => item.id === 3 ? { ...item, value: 'Ana' } : item);

test('a step starts while the plan is written and is not run twice', async () => {
  let runningEarly = false;
  const h = loop({ looks: [editor, filled], analyze: async (payload, round, ready) => {
    if (round > 1) return done;
    assert.equal(payload.stream, true); ready({ action: bold });
    await new Promise(resolve => setTimeout(resolve, 20)); runningEarly = h.calls.executed.length === 1;
    return { status: 'continue', summary: 'Go', confidence: 'high', actions: [bold, named] };
  } });
  await h.ended;
  assert.equal(runningEarly, true); assert.deepEqual(h.calls.executed, [['Edit'], ['Name']]); assert.equal(h.calls.finished, 'Finished');
  assert.match(h.calls.analyses[1].changes, /“Name” now holds “Ana”/); assert.equal(h.calls.captures[1].afterAction, true);
});

test('when the finished plan differs from what already ran, Scold looks again and runs nothing more', async () => {
  const h = loop({ looks: [editor, filled], analyze: async (_payload, round, ready) => {
    if (round > 1) return done;
    ready({ action: bold }); await new Promise(resolve => setTimeout(resolve, 10));
    return { status: 'continue', summary: 'Other', confidence: 'high', actions: [named] };
  } });
  await h.ended;
  assert.deepEqual(h.calls.executed, [['Edit']]); assert.ok(h.task.progress.some(item => /dropped after 1 step/.test(item)));
});

test('an announced follow-up saves a model call', async () => {
  const dialog = [...editor, el(5, 'Window', 'Save as'), el(6, 'ListItem', 'Desktop')];
  const h = loop({ looks: [editor, dialog, editor], analyze: async (_payload, round) => round > 1 ? done :
    { status: 'continue', summary: 'Open it', confidence: 'high', actions: [bold], next: { when: 'Save as', actions: [{ type: 'uia_click', expectedName: 'Desktop' }] } } });
  await h.ended;
  assert.deepEqual(h.calls.executed, [['Edit'], ['Desktop']]); assert.equal(h.calls.analyses.length, 2); assert.equal(h.calls.finished, 'Finished');
});

test('a dialog in the middle of the steps leads to a new look with the reason', async () => {
  const h = loop({ looks: [editor, filled], analyze: async (_payload, round) => round > 1 ? done : { status: 'continue', summary: 'Go', actions: [bold, named] },
    execute: async (_payload, count) => { if (count === 1) throw Error('A window opened: "Sign in". The remaining steps were not run.'); } });
  await h.ended;
  assert.ok(h.calls.analyses[1].progress.some(item => /Sign in[\s\S]*Answer it first/.test(item))); assert.equal(h.calls.finished, 'Finished');
});

test('a Windows permission prompt goes to the person and is not retried', async () => {
  const h = loop({ looks: [editor], analyze: async () => ({ status: 'continue', summary: 'Go', actions: [bold] }), execute: async () => { throw Error('Windows is asking for permission or is locked right now. Answer it yourself.'); } });
  await h.ended;
  assert.match(h.calls.paused, /asking for permission/); assert.equal(h.calls.executed.length, 1);
});

test('pause, take-back and continue keep the task and tell what the person changed', async () => {
  let release;
  const h = loop({ looks: [editor, filled], analyze: (_payload, round) => round > 1 ? done : new Promise(resolve => { release = resolve; }) });
  await new Promise(resolve => setTimeout(resolve, 20));
  h.context.steerScreenTask(h.task, readOrder('hold on'));
  assert.equal(h.task.paused, true); assert.ok(h.calls.cancelled.length);
  release({ status: 'continue', summary: 'Late', actions: [bold] });
  const finished = new Promise(resolve => { const old = h.context.finishScreenTask; h.context.finishScreenTask = (...args) => { old(...args); resolve(); }; });
  h.context.steerScreenTask(h.task, readOrder('continue')); await finished;
  assert.deepEqual(h.calls.executed, [], 'the plan from before the pause never runs');
  assert.ok(h.calls.analyses[1].progress.some(item => /While the person had control: “Name” now holds “Ana”/.test(item)));
});

test('a restart keeps the objective, what was done, the app, facts and the open step, and does not repeat it', async () => {
  const h = loop({ looks: [editor], analyze: async () => ({ status: 'continue', summary: 'Go', actions: [bold, named], remember: ['Total is 12'], pending: ['Send the mail'] }), execute: () => new Promise(() => {}) });
  await new Promise(resolve => setTimeout(resolve, 30));
  const checkpoint = JSON.parse([...h.saved.values()][0]);
  assert.equal(checkpoint.state, 'executing'); assert.equal(checkpoint.text, 'Do it'); assert.match(checkpoint.currentAction, /Edit/);
  assert.deepEqual([checkpoint.context.facts, checkpoint.context.pending, checkpoint.context.apps[0].name], [['Total is 12'], ['Send the mail'], 'App']);
  const next = loop({ looks: [filled], analyze: async () => done });
  await next.ended; next.context.activeScreenTask = null;
  let card; next.context.$ = () => ({ querySelector: () => null, append: node => { card = node; }, classList: { add() {} } });
  const finished = new Promise(resolve => { const old = next.context.finishScreenTask; next.context.finishScreenTask = (...args) => { old(...args); resolve(); }; });
  next.context.restoreScreenTaskCheckpoint(checkpoint); await card.children[0].onclick(); await finished;
  const resumed = next.calls.analyses.at(-1);
  assert.ok(resumed.progress.some(item => /RECOVERY/.test(item)) && /Total is 12/.test(resumed.memory) && /Send the mail/.test(resumed.memory));
  assert.ok(resumed.progress.some(item => /While Scold was closed: “Name” now holds/.test(item))); assert.deepEqual(next.calls.executed, []);
});
