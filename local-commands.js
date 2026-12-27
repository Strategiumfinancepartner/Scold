'use strict';
function clock(type, now) {
  return { type: 'reply', text: type === 'time'
    ? new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }).format(now)
    : new Intl.DateTimeFormat(undefined, { dateStyle: 'full' }).format(now) };
}
function parseLocalCommand(input, now = new Date()) {
  const text = String(input || '').trim();
  if (/^\/local\s+time$/i.test(text)) return clock('time', now);
  if (/^\/local\s+date$/i.test(text)) return clock('date', now);
  if (/^\/local\s+clipboard$/i.test(text)) return { type: 'clipboard' };
  const open = text.match(/^\/local\s+open\s+(.{1,100})$/i);
  if (open) return { type: 'open', name: open[1].trim() };
  if (/^\/local\s+help$/i.test(text)) return { type: 'reply', text: 'Local commands: /local time, /local date, /local clipboard, /local open APP. ' +
    'These also run without a model: “open Calculator”, “go to example.com”, “scroll down”, “press Escape”, “pause the video”, “what time is it”, “volume up”, “next song”, “show the desktop”, “lock my computer”, “set a timer for 10 minutes”, “remind me in an hour to call Ali”. ' +
    'While Scold is in a meeting: “catch me up”, “any questions for me”, “tell them …”, “my answer is …”, “only listen”, “leave the meeting”.' };
  return null;
}
// Plain requests with one obvious meaning. Anything else, and anything that
// fails here, goes to the planner. Nothing on this list sends, deletes or buys.
const bareDomain = /^(?:https?:\/\/)?((?:[a-z0-9-]+\.)+(?:com|org|net|io|dev|app|ai|edu|gov|co|pk|uk|in|us|ca|de|fr|info|tv|me)(?:\/[^\s]*)?)$/i;
const notAnApp = /\b(?:files?|folders?|documents?|emails?|inbox|messages?|tabs?|meetings?|links?|page|website|site|latest|last|first|my|this|that|it|them|settings? for|and|then|with|in|on|to|for|from|new|up|a|an)\b/i;
const units = { second: 1000, sec: 1000, minute: 60000, min: 60000, hour: 3600000, hr: 3600000 };
const small = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
const tens = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
function numberFrom(text) {
  if (/^\d+(?:\.\d+)?$/.test(text)) return Number(text);
  if (/^(?:a|an)$/.test(text)) return 1;
  const [first, second, extra] = text.split(/[\s-]+/);
  if (extra) return NaN;
  if (tens[first]) { const rest = second ? small.indexOf(second) : 0; return rest >= 0 && rest < 10 ? tens[first] + rest : NaN; }
  return !second && small.includes(first) ? small.indexOf(first) : NaN;
}
// "10 minutes", "an hour", "half an hour", "one hour and thirty minutes".
function durationFrom(text) {
  const value = text.toLowerCase().trim();
  if (/^half an? hour$/.test(value)) return 1800000;
  if (/^(?:an|one|1) hour and a half$/.test(value)) return 5400000;
  let total = 0;
  for (const part of value.split(/\s+and\s+|,\s*/)) {
    const match = part.match(/^(.+?)[\s-]*(second|sec|minute|min|hour|hr)s?$/), amount = match ? numberFrom(match[1].trim()) : NaN;
    if (!(amount > 0)) return 0;
    total += amount * units[match[2]];
  }
  return total <= 86400000 ? total : 0;
}
function parseTimer(value) {
  if (/^(?:cancel|stop|clear|delete)(?: (?:the|my|all|all my|all the))? (?:timers?|reminders?)$/i.test(value)) return { type: 'timer', action: 'cancel' };
  if (/^(?:how (?:long|much time)(?: is| are)?(?: left)?(?: (?:on|for))?(?: (?:the|my))? timers?(?: left)?|how much time is left)$/i.test(value)) return { type: 'timer', action: 'left' };
  let match = value.match(/^(?:(?:set|start)(?: me)? )?(?:a |an |the )?timer (?:for|of) (.+)$/i) || value.match(/^(?:set|start) an? (.+?)[ -]timer$/i);
  let text = '';
  if (!match) {
    match = value.match(/^remind me in (.+?) (?:to|that|about) (.+)$/i);
    if (match) text = match[2];
    else { match = value.match(/^remind me (?:to|about) (.+) in ([^,]+)$/i); if (match) { text = match[1]; match = [match[0], match[2]]; } }
  }
  const ms = match ? durationFrom(match[1]) : 0;
  return ms ? { type: 'timer', action: 'start', ms, text } : null;
}
function parsePcCommand(lower) {
  const pc = (name, label, value) => ({ type: 'pc', name, label, ...(value === undefined ? {} : { value }) });
  if (/^(?:(?:turn|put) (?:the |it |my )?(?:volume |sound )?up(?: the (?:volume|sound))?|volume up|louder|(?:raise|increase) the volume|make it louder)$/.test(lower)) return pc('volume-up', 'Volume up.');
  if (/^(?:(?:turn|put) (?:the |it |my )?(?:volume |sound )?down(?: the (?:volume|sound))?|volume down|quieter|(?:lower|reduce|decrease) the volume|make it quieter)$/.test(lower)) return pc('volume-down', 'Volume down.');
  const level = lower.match(/^(?:set |turn |put )?(?:the )?volume (?:to |at )?(.+?)(?: ?%| percent)?$/), amount = level ? /^(?:max|maximum|full|a hundred|one hundred)$/.test(level[1]) ? 100 : numberFrom(level[1]) : NaN;
  if (amount >= 0 && amount <= 100) return pc('volume-set', 'Volume at about ' + amount + ' percent.', amount);
  if (/^(?:mute|unmute)(?: (?:the |my )?(?:sound|volume|computer|pc|speakers?))$/.test(lower)) return pc('volume-mute', 'Sound switched on or off.');
  if (/^(?:play )?(?:the )?next (?:song|track)$|^skip (?:this|the) (?:song|track)$/.test(lower)) return pc('next', 'Next track.');
  if (/^(?:play )?(?:the )?(?:previous|last) (?:song|track)$/.test(lower)) return pc('previous', 'Previous track.');
  if (/^(?:show (?:me )?(?:the |my )?desktop|minimi[sz]e (?:everything|all(?: (?:the |my )?windows)?))$/.test(lower)) return pc('desktop', 'Here is your desktop.');
  if (/^lock (?:the |my |this )?(?:computer|pc|screen|laptop)$/.test(lower)) return pc('lock', 'Locked.');
  return null;
}
// Only while Scold attends a meeting for the user.
function parseMeetingCommand(value) {
  const lower = value.toLowerCase(), meeting = (action, more = {}) => ({ type: 'meeting', action, ...more });
  if (/^(?:catch me up|what did i miss|what have i missed|(?:what(?:'s| is) happening|what are they (?:saying|talking about))(?: (?:in|on) the (?:meeting|call))?|(?:sum up|summari[sz]e) the (?:meeting|call)(?: so far)?)$/.test(lower)) return meeting('catch-up');
  if (/^(?:leave|exit|end|hang up)(?: (?:the|this|my))? (?:meeting|call)$|^hang up$/.test(lower)) return meeting('leave');
  if (/^(?:(?:only|just) listen|(?:stop|don'?t|do not) (?:answer|answering|talk|talking|speak|speaking) in the (?:meeting|call)|(?:mute yourself|be quiet) in the (?:meeting|call))$/.test(lower)) return meeting('mute', { on: true });
  if (/^(?:(?:you can|start) (?:answer|answering|talk|talking|speak|speaking)(?: again)?(?: in the (?:meeting|call))?|unmute yourself(?: in the (?:meeting|call))?)$/.test(lower)) return meeting('mute', { on: false });
  if (/^(?:any questions(?: for me)?|(?:are there|do they have) any questions for me|what(?:'s| is) waiting(?: for me)?|what do they (?:need|want) from me|read (?:me )?the questions?)$/.test(lower)) return meeting('questions');
  let match = value.match(/^(?:tell|let) (?:them|everyone|everybody|the meeting|the call)(?: know)?(?: that)? (.{2,})$/i) || value.match(/^say (?:in|to) the (?:meeting|call)(?: that)? (.{2,})$/i);
  if (match) return meeting('say', { text: match[1] });
  match = value.match(/^(?:my answer is|answer (?:them|the question|that question)(?: with)?|answer:)[:,]? (.{1,})$/i);
  if (match) return meeting('answer', { text: match[1] });
  match = value.match(/^(?:add|put|write) (?:to|in) the (?:meeting )?notes(?: that)?[:,]? (.{2,})$/i) || value.match(/^(?:note|write down)(?: for the meeting)?(?: that|:) (.{2,})$/i);
  return match ? meeting('mark', { text: match[1] }) : null;
}
function parseInstantCommand(input, { previous = null, now = new Date(), inMeeting = globalThis.scoldInMeeting === true } = {}) {
  const text = String(input || '').trim().replace(/[.!?]+$/, '').replace(/\s+/g, ' ');
  if (!text || text.length > 160 || text.startsWith('/')) return null;
  const value = text.replace(/^(?:(?:hey |ok |okay )?(?:scold|fluffy),? )?(?:please |can you |could you |now )*/i, '').replace(/ (?:please|now|for me)$/i, '');
  const lower = value.toLowerCase();
  if (/^(?:what time is it|what's the time|what is the time|tell me the time)$/.test(lower)) return clock('time', now);
  if (/^(?:what(?:'s| is) (?:the date|today's date|the date today)|what day is it(?: today)?)$/.test(lower)) return clock('date', now);
  if (previous?.type === 'browser' && previous.repeatable && /^(?:again|more|a (?:little|bit) more|keep going|once more|do (?:it|that) again)$/.test(lower)) return previous;
  const quick = inMeeting && parseMeetingCommand(value) || parseTimer(value) || parsePcCommand(lower);
  if (quick) return quick;
  const browser = (payload, label, repeatable = false) => ({ type: 'browser', payload, label, ...(repeatable ? { repeatable } : {}) });
  let match = lower.match(/^(?:scroll|page)(?: the page)? (up|down)(?: (?:a (?:little|bit)|the page))?$/);
  if (match) return browser({ type: 'scroll', direction: match[1] }, 'Scrolled ' + match[1] + '.', true);
  match = lower.match(/^(?:scroll|go|jump) (?:all the way )?(?:to )?(?:the )?(top|bottom)(?: of the page)?$/);
  if (match) return browser({ type: 'scroll', direction: match[1] }, 'Moved to the ' + match[1] + '.');
  if (/^(?:pause|stop)(?: the)? (?:video|music|song|media|playback)$/.test(lower)) return browser({ type: 'media', action: 'pause' }, 'Paused.');
  if (/^(?:resume|continue|unpause|play)(?: the)? (?:video|music|song|media|playback)$/.test(lower)) return browser({ type: 'media', action: 'play' }, 'Playing.');
  if (/^press (?:the )?esc(?:ape)?(?: key)?$/.test(lower)) return browser({ type: 'key', key: 'Escape' }, 'Pressed Escape.');
  match = value.match(/^(?:open|go to|visit|navigate to|take me to) (\S+)$/i);
  const domain = match && match[1].match(bareDomain);
  if (domain) return browser({ type: 'navigate', url: 'https://' + domain[1] }, 'Opened ' + domain[1] + '.');
  match = value.match(/^(?:open|launch|start) (?:the )?([\p{L}\p{N}][\p{L}\p{N} .+&-]{1,38}?)(?: app)?$/iu);
  if (match && match[1].split(' ').length <= 3 && !notAnApp.test(match[1])) return { type: 'open', name: match[1].trim() };
  return null;
}
const commands = { parseLocalCommand, parseInstantCommand };
if (typeof module === 'object' && module.exports) module.exports = commands;
else globalThis.ScoldLocalCommands = commands;
