'use strict';
// Says what is ready for a meeting and, for each service, what has really worked in a call on this PC.
// A practice page or a test never counts: only sessions that Scold itself joined are recorded.
const services = { 'google-meet': 'Google Meet', teams: 'Microsoft Teams', zoom: 'Zoom' };
const steps = ['joined', 'heard', 'answered', 'notes'];
function noteSession(trials, session, now = Date.now()) {
  if (!services[session?.provider]) return null;
  const inCall = session.state === 'in-call', lines = session.lines || [];
  const seen = { joined: inCall, heard: inCall && lines.some(line => line.who === 'meeting'), answered: inCall && lines.some((line, index) => line.who === 'scold' && lines.slice(0, index).some(item => item.who === 'meeting')), notes: !!session.notes || !!session.noteId };
  const old = trials?.[session.provider] || {}, fresh = steps.filter(step => seen[step] && !old[step]);
  return fresh.length ? { ...trials, [session.provider]: { ...old, ...Object.fromEntries(fresh.map(step => [step, now])) } } : null;
}
function describeTrials(trials = {}) {
  const words = { joined: 'joined', heard: 'heard people', answered: 'answered', notes: 'wrote the notes' };
  return Object.entries(services).map(([id, name]) => {
    const worked = steps.filter(step => Number(trials?.[id]?.[step]));
    return { id, name, worked, text: worked.length ? name + ': Scold has ' + worked.map(step => words[step]).join(', ') + ' in a real call on this PC.' + (worked.length < steps.length ? ' The rest is not proven yet.' : '')
      : name + ': not tried in a real call on this PC yet. Hold a short test meeting first.' };
  });
}
async function checkMeeting({ findBrowser, destination, hasVoice, trials }) {
  const checks = [];
  const add = (label, ok, detail) => checks.push({ label, state: ok ? 'ok' : 'fix', detail });
  try { await findBrowser(); add('Browser', true, 'Chrome or Edge was found.'); } catch { add('Browser', false, 'Install Chrome or Edge.'); }
  add('Hearing', !!destination.hears, destination.hears ? 'Speech goes to ' + destination.hears + '.' : 'Add a Gemini or Groq key in Settings.');
  const voice = await Promise.resolve().then(hasVoice).catch(() => false);
  add('Speaking', !!voice, voice ? 'A voice is available.' : 'Add a Windows voice, or a Gemini key.');
  return { checks, ready: checks.every(item => item.state === 'ok'), trials: describeTrials(trials) };
}
module.exports = { noteSession, describeTrials, checkMeeting };
