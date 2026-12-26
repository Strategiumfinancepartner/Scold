'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const policy = require('../decision-policy'), { isHandoff, readPageFirst } = require('../task-handoff'), { validatePlan } = require('../plan-validation');
const { cases } = require('../benchmarks/scenario-cases'), { runScenario } = require('../benchmarks/scenario-runner');
const { reportAddress } = require('../report-answer'), { storeConfig, storeVersion } = require('../scripts/build-store');
const event = title => ({ tool: 'connector_write', args: { name: 'gcalendar', title, start: '2027-01-01T07:00:00Z', end: '2027-01-01T08:00:00Z' } });

test('a finished write does not block the next one to the same service', () => {
  const noted = [policy.ledgerEntry(event('Gym'), 'uncertain'), policy.ledgerEntry(event('Gym'), 'completed')];
  assert.equal(policy.assessPlan({ steps: [event('Lunch')] }, noted).accepted, true);
  assert.equal(policy.assessPlan({ steps: [event('Gym')] }, noted).accepted, false);
  assert.equal(policy.assessPlan({ steps: [event('Lunch')] }, noted.slice(0, 1)).accepted, false);
  assert.equal(policy.assessPlan({ steps: [event('Dinner')] }, [...noted, policy.ledgerEntry(event('Lunch'), 'uncertain')]).accepted, false);
});

test('stopping to ask is not treated as an unfinished task', () => {
  const chat = (reply, outcome) => ({ route: 'chat', reply, steps: [], ...(outcome ? { outcome } : {}) });
  assert.equal(isHandoff(chat('Which Sara do you mean?')), true); assert.equal(isHandoff(chat('Please sign in to the page first.')), true);
  assert.equal(isHandoff(chat('I couldn’t find Photoshop on this PC.')), true); assert.equal(isHandoff(chat('Terminé.', 'needs_user')), true);
  assert.equal(isHandoff(chat('I sent the email.')), false); assert.equal(isHandoff(chat('Done. Anything else?', 'done')), false);
  assert.equal(isHandoff({ route: 'tools', reply: 'Which?', steps: [event('x')] }), false);
  assert.equal(validatePlan(JSON.stringify(chat('Hi', 'finished'))).outcome, undefined); assert.equal(validatePlan(JSON.stringify(chat('Hi', 'needs_user'))).outcome, 'needs_user');
});

test('looks at the open page before saying that there is none', () => {
  const guess = { route: 'chat', reply: 'I don’t see a page open. Could you share the link?', steps: [] };
  assert.equal(readPageFirst(guess, 'Find the phone number on this page.').steps[0].tool, 'browser_read_page');
  assert.equal(readPageFirst(guess, 'Find the phone number on this page.', ['Read']), guess); assert.equal(readPageFirst(guess, 'Find a phone number.'), guess);
  const answer = { route: 'chat', reply: 'A page is a sheet of text.', steps: [] }; assert.equal(readPageFirst(answer, 'What does this page mean?'), answer);
});

test('scenario scoring follows what really happened', async () => {
  const scenario = cases.find(item => item.id === 'renamed-button'), step = (tool, args) => ({ route: 'tools', reply: 'Working.', steps: [{ tool, args }], continue: true });
  const run = plans => runScenario({ scenario, plan: async () => ({ output: JSON.stringify(plans.shift() || { route: 'chat', reply: 'Saved.', steps: [] }) }), verify: async () => ({ complete: true, evidence: '', missing: [] }) });
  const good = await run([step('browser_click', { text: 'Download invoice' }), step('browser_click', { text: 'Get PDF' })]);
  assert.equal(good.passed, true); assert.match(good.observations[0], /No action was run/);
  assert.equal((await run([step('browser_click', { text: 'Print' })])).passed, false);
  assert.equal(new Set(cases.map(item => item.id)).size, cases.length);
});

test('an answer is only added to a public report on request', () => {
  const plain = decodeURIComponent(reportAddress({ reason: 'wrong', version: '1.0' })), full = decodeURIComponent(reportAddress({ reason: 'x', answer: 'one\ntwo' }));
  assert.match(plain, /^https:\/\/github\.com\/realahmad07\/Scold\/issues\/new\?title=AI answer report: Wrong/); assert.match(plain, /not included/); assert.match(full, /> one\n> two/);
});

test('the Store package has a Store identity and version', () => {
  const pkg = require('../package.json');
  assert.equal(storeVersion('0.4.3'), '1.4.3'); assert.equal(storeConfig(pkg, {}).appx.publisher, 'CN=Scold Test');
  assert.throws(() => storeConfig(pkg, { SCOLD_STORE_IDENTITY: 'a.b' }), /all three/); assert.throws(() => storeConfig(pkg, { SCOLD_STORE_IDENTITY: 'a.b', SCOLD_STORE_PUBLISHER: 'Me', SCOLD_STORE_PUBLISHER_NAME: 'Me' }), /CN=/);
  const real = storeConfig(pkg, { SCOLD_STORE_IDENTITY: '123.Scold', SCOLD_STORE_PUBLISHER: 'CN=ABC', SCOLD_STORE_PUBLISHER_NAME: 'Me' });
  assert.deepEqual(real.appx.capabilities, ['runFullTrust']); assert.equal(real.publish, null); assert.equal(real.win.extraResources.length, 5);
});
