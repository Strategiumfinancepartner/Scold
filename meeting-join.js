'use strict';
// Decides the next press on a meeting page from what is visible. Pages are opened in
// English where the service allows it. Each service is a small table, easy to correct.
const { meetingProvider } = require('./meeting-candidates');
const services = {
  'google-meet': {
    inCall: item => /^leave call\b/i.test(item.name),
    waiting: /asking to (?:be let in|join)|you['’]ll join (?:the call )?when someone lets you in|please wait until a meeting host/i,
    denied: /you can['’]t join this (?:video )?call|denied your request|no one responded to your request|check your meeting code/i,
    ended: /you(?:['’]ve)? left the meeting|the (?:video )?call (?:has )?ended|you(?:['’]ve| have) been removed from the meeting/i,
    press: [/^got it$/i, /^turn off camera\b/i, /^(?:join now|ask to join|join anyway)$/i],
    signIn: url => /(?:^|\.)accounts\.google\.com$/.test(url.hostname)
  },
  teams: {
    inCall: item => item.id === 'hangup-button' || /^(?:leave|hang up)(?: \(|$)/i.test(item.name),
    waiting: /(?:someone|we)[^.]{0,60}let you in|let people know you['’]re waiting|waiting for[^.]{0,60}to let you in|in the lobby/i,
    denied: /(?:you were|you['’]ve been) denied|no one let you in|sorry, but you/i,
    ended: /you left the meeting|the meeting has ended|you(?:['’]ve| have) been removed|you were removed/i,
    press: [/^(?:continue on this browser|join on the web instead|continue without the app|use the web app instead)$/i, /^turn (?:off camera|camera off)\b/i, /^join now$/i],
    ids: ['joinOnWeb', 'prejoin-join-button'],
    signIn: url => /^login\.(?:microsoftonline|live)\.com$/.test(url.hostname)
  },
  zoom: {
    inCall: item => /^leave$/i.test(item.name),
    waiting: /host (?:will let you in|has another meeting|hasn['’]t started)|waiting for the host|please wait|let you in soon/i,
    denied: /invalid meeting id|this meeting link is invalid|passcode wrong|incorrect passcode|not authorized to join/i,
    ended: /this meeting has (?:been )?ended|meeting has been ended by host|you have been removed/i,
    press: [/^(?:join from (?:your )?browser|accept cookies|got it)$/i, /^(?:stop video)$/i, /^join$/i],
    during: [/^join audio by computer$/i],
    signIn: url => /(?:^|\.)zoom\.us$/.test(url.hostname) && /^\/(?:signin|web\/sso)/.test(url.pathname)
  }
};
const UNMUTE = /^(?:turn on microphone|unmute(?: mic| microphone| my microphone)?)\b/i;
const NAME_FIELD = /\b(?:your name|type your name|enter name|display name)\b/i;
const PASSCODE_FIELD = /pass(?:code|word)/i;
// The browser address of a meeting link. Zoom links otherwise try to start its app.
function browserAddress(link) {
  const provider = meetingProvider(link);
  if (!provider) throw new Error('Paste a full Google Meet, Teams or Zoom meeting link.');
  const url = new URL(String(link).trim());
  if (provider === 'google-meet') url.searchParams.set('hl', 'en');
  let passcode = '';
  if (provider === 'zoom') {
    const id = url.pathname.match(/\/(?:j|wc)\/(\d{6,})/)?.[1];
    if (!id) throw new Error('This Zoom link has no meeting number. Use the invitation link that contains /j/ and digits.');
    passcode = url.searchParams.get('pwd') || '';
    return { provider, passcode: '', url: 'https://app.zoom.us/wc/' + id + '/join' + (passcode ? '?pwd=' + encodeURIComponent(passcode) : '') };
  }
  return { provider, passcode, url: url.href };
}
// done: what was already pressed or filled, so nothing is pressed for ever.
function nextMove(page, { provider, name, passcode = '', done = new Map() }) {
  const rules = services[provider]; let url;
  try { url = new URL(page.url); } catch { return { state: 'opening' }; }
  const controls = page.controls || [], count = key => done.get(key) || 0;
  const press = (item, index, limit = 2) => { const key = 'press:' + (item.tid || item.name); if (item.disabled || count(key) >= limit) return null; return { index, key }; };
  const find = test => controls.findIndex(item => !item.field && test(item));
  const inCall = find(rules.inCall) >= 0 && !controls.some(item => item.field && NAME_FIELD.test(item.name));
  if (inCall) {
    for (const pattern of rules.during || []) { const at = find(item => pattern.test(item.name)), move = at >= 0 && press(controls[at], at); if (move) return { state: 'in-call', move }; }
    return { state: 'in-call' };
  }
  if (rules.ended.test(page.text)) return { state: 'ended' };
  if (rules.denied.test(page.text)) return { state: 'denied' };
  if (rules.signIn(url)) return { state: 'sign-in' };
  for (const [index, item] of controls.entries()) {
    if (!item.field || item.value || item.password) continue;
    if (NAME_FIELD.test(item.name) || /^input-for-name$/.test(item.id) || item.tid === 'prejoin-display-name-input') { if (count('name') < 3) return { state: 'joining', move: { index, value: name, key: 'name' } }; }
    else if (PASSCODE_FIELD.test(item.name + item.id)) {
      if (!passcode) return { state: 'passcode' };
      if (count('passcode') < 2) return { state: 'joining', move: { index, value: passcode, key: 'passcode' } };
    }
  }
  if (rules.waiting.test(page.text)) return { state: 'waiting' };
  for (const id of rules.ids || []) { const at = find(item => item.tid === id), move = at >= 0 && press(controls[at], at); if (move) return { state: 'joining', move }; }
  for (const pattern of rules.press) { const at = find(item => pattern.test(item.name)), move = at >= 0 && press(controls[at], at); if (move) return { state: 'joining', move }; }
  return { state: 'opening' };
}
const unmuteControl = page => (page.controls || []).findIndex(item => !item.field && UNMUTE.test(item.name));
const leaveControl = (page, provider) => (page.controls || []).findIndex(item => !item.field && services[provider].inCall(item));
module.exports = { services, browserAddress, nextMove, unmuteControl, leaveControl };
