(function (root, factory) {
  const api = factory(typeof module === 'object' && module.exports ? require('../tasks/local-commands').parseInstantCommand : (...args) => root.ScoldLocalCommands?.parseInstantCommand(...args),
    typeof module === 'object' && module.exports ? require('../tasks/local-commands').siteFor : name => root.ScoldLocalCommands?.siteFor?.(name));
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ScoldEarly = api;
})(globalThis, function (parse, siteFor) {
'use strict';
// Decides, without a model, whether the first step of an unfinished sentence may already start.
// Only opening an app, a Settings page, a known site or Scold's empty browser window qualifies: it changes nothing and can be closed again.
const tidy = text => String(text || '').replace(/[’]/g, "'").replace(/\s+/g, ' ').trim();
const plain = text => tidy(text).toLowerCase().replace(/[^\p{L}\p{N}+ ]+/gu, ' ').replace(/\s+/g, ' ').trim();
const polite = /^(?:(?:hey |ok |okay )?(?:scold|fluffy)[, ]+)?(?:(?:please|can you|could you|would you|now|so|um+|uh+)[, ]+)*/i;
// The next step has to be heard too, so "open Command and Conquer" never opens Command Prompt.
const nextStep = /^(.{4,60}?)(?:[,.;]? and then|[,.;]? then|[,.;]? and|[,;])\s+(?:(?:then|also|please|just)\s+)*(?:write|type|make|create|start|search|find|look|play|go|turn|draw|add|show|set|check|read|put|paste|calculate|work|send|save|scroll|click|open|tell|give|copy|insert|change|switch|help|enter|fill|use|download|list|compare|move)\b/i;
const later = /\b(?:don't|do not|never|if|when|whenever|unless|after|before|until|once|as soon as|tomorrow|tonight|later|remind|schedule|every|how (?:do|to|can|does)|why|at (?:\d|noon|midnight)|in (?:\d+|an?|one|two|five|ten|half an?|fifteen|twenty|thirty) (?:second|minute|hour|day)s?)\b/i;
const browsers = /^(?:the )?(?:google )?(?:chrome|edge|microsoft edge|browser|web browser|internet)$/i;
const writes = /\b(?:write|type|say|saying|says|tell|message|text|email|reply|search|note|called|named|titled)\b/i;
// These need a browser whatever the rest of the sentence says. The search itself waits for all the words.
const webWork = /^(?:search (?:the web|the internet|online|google|youtube|on google|on youtube) for|google (?!drive|docs|sheets|maps|classroom|calendar|chrome|meet)\S+|(?:open|launch|go to) (?:google )?(?:chrome|edge|microsoft edge|the browser|my browser|a browser)(?:,? and|,? then|,) (?:search|go|open|look|find|play|google)|(?:play|search|find|look) .{2,80} on youtube)\b/i;
// A change of mind is only taken from clear wording: a pause mark before "no", or words such as "I mean".
// Anything doubtful, such as "open the wait list", goes to the planner exactly as it was said.
const mark = '(?:no+|nope|wait|sorry|oops|actually|i mean|i meant|make that|scratch that|or rather|rather)', more = '(?:[,.; ]+(?:' + mark + '|not (?:that|this|it)))*';
const turn = '(?:\\s*[,.;…-]+\\s*' + mark + more + '|\\s+(?:actually|i mean|i meant|make that|scratch that|or rather|no+[, ]+(?:no+|wait|sorry|actually|i mean|make that))' + more + ')';
const verb = '(?:open|launch|start)(?: up)?';
const swap = new RegExp('^(' + verb + ') (?:the |my )?((?:(?!(?:and|then) )\\S+? ?){1,4}?)' + turn + '[,.;… -]+(?:(?:' + verb + '|use) )?(?=\\S)(.+)$', 'i');
const restart = new RegExp('^' + verb + ' (.*?)' + turn + '[,.;… -]+(' + verb + ' .+)$', 'i');
const dropped = /(?:^|[\s,.;…-])(?:never ?mind|forget (?:it|that|about it)|cancel that|scratch that|don't (?:do|open) (?:it|that)|leave it)[.! ]*$/i;

// "Open Word, no, Excel and make a table" means "open Excel and make a table".
function corrected(text) {
  let value = tidy(text);
  const lead = value.match(polite)[0], body = value.slice(lead.length);
  let now = body;
  for (let i = 0; i < 3; i++) {
    const again = now.match(restart), other = now.match(swap);
    if (again && !writes.test(again[1])) now = again[2];
    else if (other && stepIn('open ' + other[2].trim())) now = other[1] + ' ' + other[3];
    else break;
  }
  now = now.replace(/[, ]+(?:actually|sorry)[.! ]*$/i, '');
  return now === body ? value : now;
}
// The whole request was withdrawn. Words that are being written down do not count.
function cancelled(text) { const value = tidy(text); return dropped.test(value) && !writes.test(value.replace(dropped, '')); }
function stepIn(clause) {
  const found = parse(clause, { inMeeting: false }), site = siteFor?.(clause.replace(/^(?:open|go to|visit|take me to|launch|show me) /i, ''));
  if (site && /^(?:open|go to|visit|take me to|launch|show me) /i.test(clause)) return { kind: 'web', name: site.name, url: site.url };
  if (found?.type === 'open' && !browsers.test(found.name)) return { kind: 'app', name: found.name };
  if (found?.type === 'control' && found.action === 'settings' && found.target) return { kind: 'settings', name: found.target };
  return null;
}
function firstClause(text) { const body = corrected(text).replace(polite, ''), next = body.match(nextStep); return { body, clause: next ? next[1] : body, next: !!next }; }
// paused: the person has just stopped for a moment, so the last word is complete.
function readEarly(text, { paused = false } = {}) {
  if (cancelled(text) || later.test(tidy(text))) return null;
  const { body, clause, next } = firstClause(text);
  if (webWork.test(body)) return { kind: 'web', name: 'the browser', url: '', sure: true };
  if (!next && !paused) return null;
  const step = stepIn(clause);
  return step && { ...step, sure: next };
}
// Once more has been heard: is the step that already started still what was asked for?
function stillWanted(step, text) {
  if (!text || cancelled(text)) return false;
  const { body, clause } = firstClause(text), wanted = stepIn(clause);
  if (/^(?:don't|do not|never)\b/i.test(body)) return false;
  if (later.test(body) && !writes.test(body)) return false;
  if (step.kind === 'web' && !step.url) return webWork.test(body);
  if (wanted) return wanted.kind === step.kind && plain(wanted.name) === plain(step.name);
  return new RegExp('^(?:open|launch|start|show me|show|go to)(?: up)? (?:the |my )?' + plain(step.name).replace(/[+]/g, '\\+') + '(?: |$)').test(plain(body));
}
return { readEarly, stillWanted, corrected, cancelled };
});
