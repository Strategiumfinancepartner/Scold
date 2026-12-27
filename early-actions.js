'use strict';
// Opens what an unfinished sentence already asked for, hands it to the task that follows,
// and closes it again when the person changes their mind. It only ever closes a window that
// appeared because of it.
const { matchWindows } = require('./pc-control');
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
function createEarlyActions({ find, open, settings, windows, control, now = Date.now, wait = delay, keepMs = 45000, lookMs = 5000 }) {
  const steps = new Map(); let count = 0;
  const forget = () => { for (const [id, step] of steps) if (!step.closing && now() - step.at > keepMs) steps.delete(id); };
  async function start({ kind, name, sure } = {}) {
    forget();
    name = String(name || '').trim().slice(0, 60);
    if (!name || steps.size >= 6) return null;
    const [target, before] = await Promise.all([kind === 'settings' ? { key: 'settings', name: 'Settings' } : find(name, sure === true), windows()]);
    if (!target) return null;
    const step = { id: ++count, key: target.key, name: target.name, before: new Set(before.map(item => item.handle)), front: before.find(item => item.front)?.handle, at: now() };
    steps.set(step.id, step);
    step.opened = Promise.resolve(kind === 'settings' ? settings(name) : open(name));
    try { await step.opened; } catch (error) { steps.delete(step.id); throw error; }
    return { id: step.id, name: step.name };
  }
  async function close(step) {
    try { await step.opened; } catch { return { closed: false, name: step.name }; }
    const end = now() + lookMs;
    while (now() < end) {
      const fresh = matchWindows((await windows()).filter(item => !step.before.has(item.handle)), step.name)[0];
      // A star means that something was already typed there, so it stays.
      if (fresh && /^\*/.test(fresh.title)) return { closed: false, name: step.name };
      if (fresh) {
        const done = await control(fresh.handle, 'close');
        // The right app may be in front already, so only go back when this one was.
        if (step.front && fresh.front) await control(step.front, 'focus').catch(() => {});
        return { closed: done?.open !== true, name: step.name };
      }
      await wait(200);
    }
    return { closed: false, name: step.name };
  }
  function takeBack(id) {
    const step = steps.get(Number(id));
    if (!step) return Promise.resolve({ closed: false });
    return step.closing ||= close(step).finally(() => steps.delete(step.id));
  }
  // The task asks for the same app a moment later: use the one that is already open.
  async function reuse(key) {
    forget();
    const same = [...steps.values()].filter(step => step.key === key);
    // An app that is being closed again must be gone before it is opened anew.
    await Promise.all(same.map(step => step.closing).filter(Boolean)).catch(() => {});
    const step = same.find(item => !item.closing);
    if (!step) return null;
    steps.delete(step.id);
    try { return { ...await step.opened, startedEarly: true }; } catch { return null; }
  }
  return { start, takeBack, reuse };
}
module.exports = { createEarlyActions };
