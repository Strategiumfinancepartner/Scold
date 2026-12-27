'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { completeShape, refinePlan } = require('../src/ai/plan-quality');
const { buildInstructions, localTime } = require('../src/ai/planner-instructions');
const { ledgerEntry } = require('../src/ai/decision-policy');
const { canFinishDirect } = require('../src/tasks/outcome-evidence');
const { cases } = require('../benchmarks/judgment-cases');
const plan = (...steps) => ({ route: 'tools', reply: 'ok', continue: false, steps: steps.map(([tool, args]) => ({ tool, args })) });
const read = ['connector_read', { name: 'gmail', query: 'from:sara' }], write = to => ['connector_write', { name: 'gmail', to, subject: 'Re', text: 'Thursday works' }];

test('writing waits for the read it depends on, and invented targets never run', () => {
  const split = refinePlan(plan(read, write('sara@example.com'))); assert.deepEqual(split.steps.map(step => step.tool), ['connector_read']); assert.equal(split.continue, true);
  assert.equal(refinePlan(plan(read, write('sara@example.com')), { planOnly: true }).steps.length, 2);
  assert.throws(() => refinePlan(plan(write('[sender_email_from_previous_step]'))), /placeholder/);
  assert.throws(() => refinePlan(plan(['browser_navigate', { url: '{{link}}' }])), /placeholder/);
  for (const kept of [plan(write('sara@example.com')), plan(['create_artifact', { kind: 'document', title: 'Letter', body: 'Dear [Name], regards [Your name]' }]),
    plan(['browser_type', { text: 'boots', label: 'Search' }], ['browser_press_key', { key: 'Enter' }]), plan(['open_app', { name: 'Notepad' }], ['browser_search', { query: 'bikes [used]' }])])
    assert.deepEqual(refinePlan(kept), kept);
});
test('a service that is not connected is explained instead of failing', () => {
  const slack = ['connector_write', { name: 'slack', channelId: 'C1', text: 'hi' }];
  const result = refinePlan(plan(slack), { connected: ['gmail'] }); assert.equal(result.route, 'chat'); assert.match(result.reply, /Slack is not connected/); assert.equal(result.steps.length, 0);
  assert.equal(refinePlan(plan(['open_app', { name: 'Notepad' }], slack), { connected: [] }).steps.length, 1);
  assert.equal(refinePlan(plan(slack), { connected: null }).steps.length, 1);
});
test('a finished step is not repeated when the task is being checked', () => {
  const again = plan(['browser_navigate', { url: 'https://example.org/' }]), ledger = [ledgerEntry(again.steps[0], 'completed')];
  assert.equal(refinePlan(again, { ledger, verifying: true }).route, 'chat'); assert.equal(refinePlan(again, { ledger }).route, 'tools');
  assert.equal(refinePlan(again, { ledger: [ledgerEntry(again.steps[0], 'failed')], verifying: true }).route, 'tools');
  assert.equal(refinePlan(again, { ledger: [...ledger, ledgerEntry({ tool: 'browser_click', args: { text: 'Accept all' } }, 'completed')], verifying: true }).route, 'tools', 'the page may have changed since');
});
test('harmless omissions are filled in locally, unusable plans are not', () => {
  assert.deepEqual(JSON.parse(completeShape('{"route":"chat","reply":"43.2"}')).steps, []);
  assert.deepEqual(JSON.parse(completeShape('{"route":"desktop","reply":"ok","steps":[{"tool":"open_app","args":{"name":"Spotify"}}]}')), { route: 'desktop', reply: 'ok', steps: [], targetApp: 'Spotify' });
  assert.deepEqual(JSON.parse(completeShape('{"route":"chat","reply":"Saved to Downloads. outcome: done","steps":[]}')), { route: 'chat', reply: 'Saved to Downloads.', steps: [], outcome: 'done' });
  assert.equal(JSON.parse(completeShape('{"route":"chat","reply":"The outcome: done deals only.","steps":[]}')).reply, 'The outcome: done deals only.');
  const web = '{"route":"desktop","reply":"ok","targetApp":"Billing","steps":[{"tool":"browser_click","args":{"text":"Get PDF"}}]}';
  assert.deepEqual(JSON.parse(completeShape(web, { browsing: true })), { route: 'tools', reply: 'ok', steps: [{ tool: 'browser_click', args: { text: 'Get PDF' } }] }); assert.equal(JSON.parse(completeShape(web)).route, 'desktop');
  assert.deepEqual(JSON.parse(completeShape('{"route":"desktop","reply":"ok","targetApp":"Spotify","steps":[{"tool":"desktop_click","args":{}},{"tool":"browser_click","args":{"text":"Shuffle"}}]}')).steps, []);
  for (const raw of ['{"route":"desktop","reply":"x","steps":[{"tool":"connector_read","args":{"name":"gmail"}}]}', '{"route":"tools","reply":"Opening."}', 'no json', '{"route":"chat","reply":"x","steps":[]}']) assert.equal(completeShape(raw), raw);
});
test('opening one app or page finishes without another model request', () => {
  for (const goal of ['Open Notepad', 'please launch Visual Studio Code', 'start the calculator on my pc.']) assert.equal(canFinishDirect(goal, 'open_app'), true, goal);
  for (const goal of ['Open Notepad and type hello', 'open my last report', 'Open Word with a new letter', 'Open Spotify to play jazz']) assert.equal(canFinishDirect(goal, 'open_app'), false, goal);
  assert.equal(canFinishDirect('Go to example.org', 'browser_navigate'), true); assert.equal(canFinishDirect('Open example.org and tell me the price', 'browser_navigate'), false);
});
test('the planner knows the date and hears only about connected services', () => {
  assert.match(localTime(new Date(2026, 11, 26, 9, 5)), /^Saturday, 2026-12-26T09:05[+-]\d\d:\d\d$/);
  const none = buildInstructions({ windows: true }), all = buildInstructions({ connectors: ['gmail', 'gmeet', 'teams', 'slack'], windows: true });
  assert.match(none, /Connected services: none/); assert.doesNotMatch(none, /conferenceRecords|channelId/); assert.match(all, /conferenceRecords/); assert.match(all, /name:"slack",channelId,text/);
  assert.doesNotMatch(buildInstructions({ windows: false }), /edit_office_document with/);
  assert.equal(new Set(cases.map(item => item.id)).size, cases.length);
});
test('every tool a plan may use is described with its arguments', () => {
  const { tools } = require('../src/ai/plan-validation'), prompt = buildInstructions({ connectors: ['gmail'], windows: true, pluginTools: [{ name: 'sample' }] });
  assert.deepEqual([...tools].filter(name => !['read_clipboard', 'edit_office_document'].includes(name) && !prompt.includes(name + '({')), []);
});
