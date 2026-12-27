'use strict';
// Follows one app window through Windows' own change events, so Scold knows the moment something
// happens and when the window has come to rest. Without it, Scold compares pictures as before.
const { spawn: startProcess } = require('node:child_process');

function createWindowWatcher({ executable, spawn = startProcess, now = Date.now, idleMs = 60000 }) {
  let session = null, idle = null;
  const listeners = new Set();
  function stop() {
    clearTimeout(idle);
    const old = session; session = null;
    if (!old) return;
    old.over = true;
    try { old.child.stdin.end('stop\n'); } catch {}
    setTimeout(() => { try { old.child.kill(); } catch {} }, 1000).unref?.();
  }
  const keepAlive = () => { clearTimeout(idle); idle = setTimeout(stop, idleMs); idle.unref?.(); };
  function tell(own, event) {
    if (session !== own) return;
    own.lastAt = now();
    if (event.ready) { own.ready = true; own.start(); }
    if (typeof event.opened === 'string') own.opened.push({ title: event.opened.slice(0, 160), at: own.lastAt });
    if (event.changed || event.opened !== undefined || event.closed) own.changes++;
    if (typeof event.front === 'boolean') own.front = event.front;
    if (event.closed) own.closed = true;
    for (const listener of [...listeners]) listener(event);
  }
  function follow(handle) {
    keepAlive();
    if (session?.handle === String(handle) && !session.closed) return;
    stop(); keepAlive();
    const own = { handle: String(handle), ready: false, over: false, changes: 0, opened: [], front: null, closed: false, lastAt: now(), start: () => {} };
    own.starting = new Promise(resolve => { own.start = resolve; setTimeout(resolve, 1500).unref?.(); });
    session = own;
    try { own.child = spawn(executable, ['--watch-window', own.handle], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] }); }
    catch { session = null; return; }
    let pending = '';
    own.child.stdin?.on?.('error', () => {});
    own.child.stdout.setEncoding?.('utf8');
    own.child.stdout.on('data', chunk => {
      pending = (pending + chunk).slice(-20000);
      const lines = pending.split(/\r?\n/); pending = lines.pop() || '';
      for (const line of lines) { try { tell(own, JSON.parse(line)); } catch {} }
    });
    const ended = () => { own.start(); if (session === own) session = null; };
    own.child.once('error', ended); own.child.once('close', ended);
  }
  return {
    follow, stop,
    active: handle => !!session?.ready && session.handle === String(handle),
    mark: () => session ? { session, changes: session.changes, opened: session.opened.length } : null,
    since(mark) {
      if (!mark || mark.session !== session) return { known: false, changed: false, opened: [] };
      return { known: true, changed: session.changes > mark.changes, opened: session.opened.slice(mark.opened).map(item => item.title) };
    },
    onEvent(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    // Waits until nothing has changed for quietMs. A window that never rests is looked at after maxMs.
    async settle({ quietMs = 140, maxMs = 1200, fresh = false, signal } = {}) {
      const own = session; if (!own) return 'unknown';
      keepAlive(); await own.starting;
      const started = now();
      while (session === own && own.ready && !signal?.aborted) {
        const quiet = now() - Math.max(own.lastAt, fresh ? started : 0), spent = now() - started;
        if (quiet >= quietMs) return 'still';
        if (spent >= maxMs) return 'moving';
        await new Promise(resolve => setTimeout(resolve, Math.max(10, Math.min(quietMs - quiet, maxMs - spent))));
      }
      return 'unknown';
    }
  };
}
module.exports = { createWindowWatcher };
