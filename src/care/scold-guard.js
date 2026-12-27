'use strict';
// Watches for three costly mistakes while a person works by themselves. The
// helper is asked for as little as possible, and nothing seen is stored or sent.
const { hostOf, imitates, isMoneySite, isWebMail, promisesAttachment } = require('./guard-rules');

const KINDS = ['signin', 'remote', 'attachment'];
const warnings = {
  signin: ({ host, brand }) => ({ title: 'Wait! This may not be ' + brand + '.', text: 'The address is ' + host + ', which does not look like ' + brand + '’s own site. Don’t type your password here. Open ' + brand + ' yourself instead.' }),
  remote: ({ host, tool }) => ({ title: 'Someone else may be able to see this.', text: tool + ' is open and can let another person control this PC, and ' + host + ' is about your money. If someone called and asked you to install it, close it and hang up. A real bank never asks for this.' }),
  attachment: () => ({ title: 'Wait! You forgot the file.', text: 'Your message mentions an attachment, but I can’t see one.' })
};

function createScoldGuard({ spawnHelper, show, hide, enabled, muted = () => ({}), schedule = setTimeout, cancel = clearTimeout,
  now = Date.now, slowMs = 1500, fastMs = 200, timeoutMs = 6000, isMail = isWebMail }) {
  let child = null, pending = null, sequence = 0, timer = null, running = false, run = 0, failures = 0, shown = null, watchingSend = 0;
  const paused = new Set(), warned = new Map();

  function closeHelper() {
    const old = child, waiting = pending;
    child = null; pending = null;
    if (waiting) { cancel(waiting.timer); waiting.resolve(null); }
    old?.kill();
  }
  function openHelper() {
    const helper = spawnHelper();
    if (!helper) return false;
    child = helper;
    let output = '';
    helper.stdout.setEncoding('utf8');
    helper.stdout.on('data', chunk => {
      const lines = (output + chunk).split(/\r?\n/); output = lines.pop().slice(-60000);
      for (const line of lines) {
        let answer; try { answer = JSON.parse(line); } catch { continue; }
        if (child !== helper || !pending || answer.id !== pending.id) continue;
        const { resolve, timer: limit } = pending;
        pending = null; cancel(limit); resolve(answer);
      }
    });
    const ended = () => { if (child === helper) closeHelper(); };
    helper.stdin.on('error', () => {}); helper.once('error', ended); helper.once('exit', ended);
    return true;
  }
  // Resolves to null when the helper did not answer; it is then started again.
  function ask(question) {
    if (!child && !openHelper()) return Promise.resolve(null);
    return new Promise(resolve => {
      const id = ++sequence;
      pending = { id, resolve, timer: schedule(closeHelper, timeoutMs) };
      child.stdin.write(id + ' ' + question + '\n');
    });
  }
  // Leaving the page or message takes the warning away, and coming back shows it
  // again. After "Got it" the same warning stays quiet for half an hour.
  function clear(kinds = KINDS, answered = false) {
    if (!shown || !kinds.includes(shown.kind)) return;
    if (!answered) warned.delete(shown.kind + ':' + shown.key);
    shown = null; hide();
  }
  function warn(kind, key, details) {
    const id = kind + ':' + key;
    if (muted()[kind] || now() - (warned.get(id) ?? -Infinity) < 30 * 60000) return;
    warned.set(id, now()); if (warned.size > 100) warned.delete(warned.keys().next().value);
    shown = { kind, key, host: details?.host };
    show({ kind, ...warnings[kind](details) });
  }
  async function checkMail(window, active) {
    const mail = await ask('mail');
    if (!active() || !mail) return false;
    const key = String(window), risky = mail.compose === true && !mail.attached && promisesAttachment(mail.text);
    if (!risky) { warned.delete('attachment:' + key); clear(['attachment']); return false; }
    if (mail.near) warn('attachment', key);
    if (warned.has('attachment:' + key) || muted().attachment) return false;
    watchingSend = Math.max(1, Math.round(3000 / fastMs));
    return true;
  }
  // Returns true when the pointer should be followed closely for a while.
  async function look(active) {
    if (watchingSend > 0) {
      const { near } = await ask('pointer') || {};
      watchingSend = near ? 0 : watchingSend - 1;
      // At the button, check everything again in case the file was just added.
      if (!near) return true;
    }
    const front = await ask('front');
    if (!active()) return false;
    if (!front) { failures++; return false; }
    failures = 0;
    if (front.kind === 'mail') { clear(['signin', 'remote']); return checkMail(front.window, active); }
    // An address being typed is not a page the person is on.
    const host = front.kind === 'browser' && !front.editing ? hostOf(front.address) : '';
    if (!host) { if (front.kind !== 'browser') clear(); return false; }
    if (shown?.host && shown.host !== host) clear();
    const tool = front.remote?.[0];
    if (tool && isMoneySite(host)) { warn('remote', host + ' ' + tool, { host, tool }); return false; }
    clear(['remote']);
    const brand = imitates(host);
    if (brand) {
      if (muted().signin || !(await ask('signin'))?.password || !active()) return false;
      warn('signin', host, { host, brand: brand.name });
      return false;
    }
    if (!isMail(host)) { clear(['attachment']); return false; }
    return muted().attachment ? false : checkMail(front.window, active);
  }
  async function loop(id) {
    const active = () => running && id === run;
    let close = false;
    try { close = await look(active); } catch { failures++; }
    if (!active()) return;
    if (failures >= 5) { stop(); failures = 5; return; }
    if (!close) watchingSend = 0;
    timer = schedule(() => loop(id), close ? fastMs : slowMs);
  }
  function stop() { running = false; run++; cancel(timer); watchingSend = 0; closeHelper(); clear(); }
  function refresh() {
    const wanted = enabled() && !paused.size;
    if (wanted && !running) { running = true; failures = 0; void loop(++run); }
    else if (!wanted && running) stop();
    if (shown && muted()[shown.kind]) clear();
  }
  return { refresh, stop,
    // Scold's own tasks have their own checks, and a warning would cover the screen.
    pause(id, on) { if (on) paused.add(id); else paused.delete(id); refresh(); },
    dismiss() { clear(undefined, true); },
    preview() { shown = null; show({ kind: 'preview', ...warnings.attachment(), text: 'This is only an example. Scold Guard shows a note like this just before you press Send.' }); },
    status: () => !enabled() ? 'off' : failures >= 5 ? 'failed' : paused.size ? 'paused' : running ? 'on' : 'off' };
}
module.exports = { createScoldGuard, KINDS };
