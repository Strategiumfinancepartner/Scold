'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { hostOf, imitates, isMoneySite, isWebMail, promisesAttachment } = require('../src/care/guard-rules');
const { createScoldGuard } = require('../src/care/scold-guard');

test('fake sign-in addresses are recognised by the name they pretend to be', () => {
  const fake = { 'paypa1.com': 'PayPal', 'paypal-login.com': 'PayPal', 'securepaypal.net': 'PayPal', 'www.paypal.com.account-check.ru': 'PayPal', 'arnazon.com': 'Amazon',
    'faceboook.com': 'Facebook', 'microsoft-support.xyz': 'Microsoft', 'g00gle.com': 'Google', 'xn--pypal-4ve.com': 'PayPal', 'hdfcbank-verify.in': 'HDFC Bank', 'login-apple.com': 'Apple',
    'netflix-billing.web.app': 'Netflix', 'meezanbank-login.pk': 'Meezan Bank' };
  for (const [host, name] of Object.entries(fake)) assert.equal(imitates(host)?.name, name, host);
});
test('real sites and ordinary businesses are left alone', () => {
  for (const host of ['paypal.com', 'www.paypal.com', 'login.microsoftonline.com', 'login.live.com', 'accounts.google.com', 'google.com.pk', 'amazon.co.uk', 'signin.aws.amazon.com',
    'appleid.apple.com', 'signin.ebay.de', 'hdfcbank.bank.in', 'netbanking.hdfcbank.com', 'jazzcash.com.pk', 'steamcommunity.com', 'store.steampowered.com', 'amazon.okta.com', 'microsoft.example.net',
    'paypay.ne.jp', 'finance.com', 'chase-cabinets.com', 'applebees.com', 'pineapple.com', 'outlook.office.com', 'github.com', 'localhost', '192.168.1.1', 'auth.amazon.jobs', 'revolt.chat', 'discard.com'])
    assert.equal(imitates(host), null, host);
  assert.equal(hostOf('paypal.com/signin?x=1'), 'paypal.com'); assert.equal(hostOf('https://Example.com:8443/a'), 'example.com');
  assert.equal(hostOf('how to pay a bill'), ''); assert.equal(hostOf('chrome://settings'), ''); assert.equal(hostOf('javascript:alert(1)'), '');
  assert.ok(isMoneySite('www.chase.com')); assert.ok(isMoneySite('onlinebanking.meezanbank.com')); assert.equal(isMoneySite('example.com'), false);
  assert.ok(isWebMail('mail.google.com')); assert.equal(isWebMail('mail.google.com.evil.ru'), false);
});
test('only a real promise of a file counts, in the words being written now', () => {
  for (const text of ['Hi Sara,\nPlease find attached the report.', "I've attached my CV.", 'The invoice is attached.', 'See attached', 'Main ne file attach kar di hai', 'Anbei die Rechnung',
    'Vous trouverez ci-joint le devis', 'Segue anexo o contrato', 'فائل منسلک ہے'])
    assert.equal(promisesAttachment(text), true, text);
  for (const text of ['See you at six.', 'I am very attached to this idea', 'There is no attachment.', "I'll attach it later", 'Did you get the attachment I sent yesterday?',
    'Thanks!\n\nOn Mon, 4 May 2026 at 10:00, Ali wrote:\n> Please find attached the report', 'Ok\nFrom: Ali\nThe file is attached', ''])
    assert.equal(promisesAttachment(text), false, text);
});

function harness(answers, options = {}) {
  const asked = [], alerts = [], state = { answers, enabled: true, muted: {}, hidden: 0, starts: 0, time: 0 };
  const queue = [];
  const guard = createScoldGuard({
    spawnHelper: () => {
      state.starts++;
      const child = new EventEmitter(); child.stdout = new EventEmitter(); child.stdout.setEncoding = () => {}; child.kill = () => {}; child.stdin = new EventEmitter();
      child.stdin.write = line => {
        const [id, question] = line.trim().split(' '); asked.push(question);
        const answer = state.answers[question];
        if (answer !== undefined) queueMicrotask(() => child.stdout.emit('data', JSON.stringify({ ...(typeof answer === 'function' ? answer() : answer), id: Number(id) }) + '\n'));
      };
      return child;
    },
    show: warning => alerts.push(warning), hide: () => state.hidden++, enabled: () => state.enabled, muted: () => state.muted,
    schedule: (run, ms) => { const item = { run, ms }; queue.push(item); return item; }, cancel: item => { const index = queue.indexOf(item); if (index >= 0) queue.splice(index, 1); },
    now: () => state.time, ...options });
  const settle = async () => { for (let i = 0; i < 40; i++) await Promise.resolve(); };
  return { guard, asked, alerts, state, settle, async tick() { const next = queue.shift(); next?.run(); await settle(); return next?.ms; } };
}
const page = address => ({ window: '1', kind: 'browser', address, editing: false, remote: [] });
test('the page is read only when the address needs it', async () => {
  const run = harness({ front: page('news.example.com'), signin: { password: true }, mail: { compose: false } });
  run.guard.refresh(); await run.settle();
  assert.deepEqual(run.asked, ['front']);
  run.state.answers.front = { ...page('paypa1.com'), editing: true }; await run.tick();
  assert.deepEqual(run.asked, ['front', 'front'], 'an address being typed is ignored');
  run.state.answers.front = page('paypa1.com'); run.state.answers.signin = { password: false }; await run.tick();
  assert.equal(run.alerts.length, 0);
  run.state.answers.signin = { password: true }; await run.tick();
  assert.match(run.alerts[0].title, /may not be PayPal/); assert.match(run.alerts[0].text, /paypa1\.com/);
  await run.tick(); assert.equal(run.alerts.length, 1, 'one warning, not one per check');
  run.state.answers.front = page('example.com'); await run.tick(); assert.equal(run.state.hidden, 1);
  run.state.answers.front = page('paypa1.com'); await run.tick(); assert.equal(run.alerts.length, 2, 'coming back warns again');
  run.guard.dismiss(); await run.tick(); assert.equal(run.alerts.length, 2, 'Got it keeps it quiet');
  run.guard.stop();
});
test('an open remote-control app matters only on a money site', async () => {
  const run = harness({ front: { ...page('example.com'), remote: ['AnyDesk'] } });
  run.guard.refresh(); await run.settle(); assert.equal(run.alerts.length, 0);
  run.state.answers.front = { ...page('www.chase.com'), remote: ['AnyDesk'] }; await run.tick();
  assert.match(run.alerts[0].text, /AnyDesk is open/);
  run.state.answers.front = page('www.chase.com'); await run.tick(); assert.equal(run.state.hidden, 1);
  run.guard.stop();
});
test('a forgotten file is mentioned as the pointer reaches Send, after a fresh check', async () => {
  const letter = { compose: true, text: 'Please find attached the report', attached: false, near: false };
  const run = harness({ front: page('mail.google.com/mail'), mail: letter, pointer: { near: false } });
  run.guard.refresh(); await run.settle(); assert.equal(run.alerts.length, 0);
  assert.equal(await run.tick(), 200); assert.equal(run.asked.at(-1), 'pointer');
  for (let i = 0; i < 20; i++) await run.tick();
  assert.ok(run.asked.filter(item => item === 'mail').length >= 2, 'the message is read again from time to time');
  run.state.answers.pointer = { near: true }; run.state.answers.mail = { ...letter, near: true, attached: true };
  for (let i = 0; i < 3; i++) await run.tick();
  assert.equal(run.alerts.length, 0, 'the file was added in time');
  run.state.answers.mail = { ...letter, near: true }; await run.tick();
  assert.match(run.alerts[0].title, /forgot the file/);
  run.state.muted = { attachment: true }; run.guard.refresh(); assert.equal(run.state.hidden, 1);
  run.guard.stop();
});
test('it stays off by default, pauses for tasks and gives up on a broken helper', async () => {
  const run = harness({ front: page('example.com') });
  run.state.enabled = false; run.guard.refresh(); await run.settle();
  assert.equal(run.state.starts, 0); assert.equal(run.guard.status(), 'off');
  run.state.enabled = true; run.guard.pause('task', true); assert.equal(run.state.starts, 0); assert.equal(run.guard.status(), 'paused');
  run.guard.pause('task', false); await run.settle(); assert.equal(run.guard.status(), 'on');
  run.state.answers = {};
  for (let i = 0; i < 12 && run.guard.status() === 'on'; i++) await run.tick();
  assert.equal(run.guard.status(), 'failed'); assert.equal(await run.tick(), undefined, 'nothing is left running');
});
