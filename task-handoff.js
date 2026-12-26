(function () {
'use strict';
// Stopping to ask, or to say that something cannot be done, is a proper end of a turn.
// It is shown as waiting for the person and never as a finished task.
const outcomes = ['needs_user', 'not_possible'];
const asks = /\?["”’')\]]*\s*$|\b(?:please|you(?:'ll| will)? need to|once you(?:'ve| have)?|after you(?:'ve| have)?)\s+(?:\w+\s+){0,3}(?:sign(?:ed)?|log(?:ged)?)[ -]?in\b|\b(?:let me know|tell me|which one)\b/i;
const cannot = /\b(?:could ?n[o'’]t|can ?not|can['’]t|unable to|was(?: not|n['’]t) able to|did(?: not|n['’]t) (?:find|order|send|buy)|is(?: not|n['’]t) (?:installed|connected|available)|no (?:email|message|result|file|match)\w*)\b/i;
function isHandoff(plan) {
  if (!plan || plan.steps?.length || plan.route === 'desktop') return false;
  if (outcomes.includes(plan.outcome)) return true;
  if (plan.outcome === 'done') return false;
  const reply = String(plan.reply || '');
  return asks.test(reply) || cannot.test(reply.slice(0, 400));
}
// Looking further is part of the request, so an offer to do it needs no answer from the person.
const offer = /\b(?:would you like me to|do you want me to|shall i|should i|i can)\s+(?:also |now |try to |go ahead and )?(?:check|look|open|read|search|scroll|see|try|go to|continue|load)\b[^.?!]*\?/i;
const lookFurther = 'Scold note: do not ask before reading, searching, scrolling or opening the next page. That is part of the request. Do it now.';
const offersToLook = plan => !!plan && !plan.steps?.length && plan.route !== 'desktop' && offer.test(String(plan.reply || '')) && !/\b(?:send|delete|buy|order|pay|submit|sign in|log in)\b/i.test(String(plan.reply).match(offer)[0]);
// One weak search is not enough to say that something cannot be found.
const tryAgain = 'Scold note: one attempt is not enough to give up. Try once more with other words, another source or the next result. If that fails too, say what you tried.';
const gaveUpEarly = (plan, observations = []) => !!plan && !plan.steps?.length && plan.route !== 'desktop' && observations.length > 0 && observations.length < 3 && !observations.includes(tryAgain) &&
  /\b(?:could ?n[o'’]t|can ?not|can['’]t|unable to|did(?: not|n['’]t))\s+(?:\w+\s+)?(?:find|locate|determine)\b/i.test(String(plan.reply || ''));
// What Scold tells itself instead of stopping, or nothing when stopping is right.
function keepGoing(plan, observations = []) {
  if (offersToLook(plan) && !observations.includes(lookFurther)) return lookFurther;
  return gaveUpEarly(plan, observations) ? tryAgain : '';
}
// "I don't see a page open" is a guess until the page has been read.
function readPageFirst(plan, prompt, observations = []) {
  if (observations.length || !plan || plan.steps?.length || plan.route === 'desktop' || !/\b(?:this|the current|the open)\s+(?:web\s?)?(?:page|site|website|tab)\b/i.test(String(prompt)) || !isHandoff(plan)) return plan;
  return { ...plan, route: 'tools', reply: 'I’ll read the page first.', outcome: undefined, continue: true, steps: [{ tool: 'browser_read_page', args: {} }] };
}
if (typeof module === 'object' && module.exports) module.exports = { isHandoff, readPageFirst, keepGoing };
else globalThis.ScoldHandoff = { isHandoff, readPageFirst, keepGoing };
})();
