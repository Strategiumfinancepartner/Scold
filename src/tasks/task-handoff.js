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
// A refused plan ran nothing, so the task can go on another way. After two of these it stops.
function refusedPlan(error, observations = []) {
  const found = String(error?.message || '').match(/(?:The proposed action repeats a failed or uncertain step\. No new action was run\.|Invalid task plan:|Groq returned an invalid task plan\. No steps were run\.)\s*(.*)$/);
  if (!found || observations.filter(item => String(item).startsWith('Scold note: your last plan was refused')).length >= 2) return '';
  return 'Scold note: your last plan was refused and nothing in it ran. ' + found[1].slice(0, 400) + ' Use only the listed tools with their arguments. Look at the current state, take a different step, or give the answer from what is already recorded.';
}
// “Checking the page now” with no step in it does nothing. The step has to be in the plan.
const noStep = 'Scold note: you described an action but put no step in the plan, so nothing happened. Put the next step in steps, or give the answer.';
const onlyAnnounces = plan => !!plan && !plan.steps?.length && plan.route !== 'desktop' && !plan.outcome && String(plan.reply || '').length < 240 &&
  /^\s*(?:(?:now |next,? )?(?:i(?:['’]ll| will| am|['’]m)(?: now)?(?: going to)?|let me)\s+(?:check|inspect|read|open|click|look|search|verify|try|go|accept|scroll|load)|(?:now )?(?:checking|inspecting|reading|opening|clicking|looking|searching|verifying|trying|accepting|scrolling|loading)\b)/i.test(plan.reply);
// What Scold tells itself instead of stopping, or nothing when stopping is right.
function keepGoing(plan, observations = []) {
  if (offersToLook(plan) && !observations.includes(lookFurther)) return lookFurther;
  if (onlyAnnounces(plan) && observations.filter(item => item === noStep).length < 2) return noStep;
  return gaveUpEarly(plan, observations) ? tryAgain : '';
}
// A step that was refused, for example because a cookie notice was in the way, is easily
// forgotten once the way is clear.
function openStep(observations) {
  const at = observations.findLastIndex(item => / failed: [\s\S]*Nothing was changed\./.test(String(item)));
  const step = at < 0 ? '' : String(observations[at]).split(' failed: ')[0].slice(0, 300);
  return step && !observations.slice(at + 1).some(item => String(item).startsWith(step + ': ')) ? step : '';
}
const stillOpen = step => 'This step was refused earlier and has still not been done: ' + step + '. Do it now if the request needs it.';
// Said after a step that changed something, such as closing the notice.
function wayIsClear(observations = []) {
  const step = openStep(observations), note = step && 'Scold note: ' + stillOpen(step);
  return note && !observations.includes(note) ? note : '';
}
// Looking again at something that has not changed shows nothing new.
function sameAgain(label, result, observations = []) {
  if (!observations.some(item => String(item).startsWith(label + ': ' + result))) return '';
  const step = openStep(observations);
  return 'Scold note: this result is the same as before, so looking again will not help. ' + (step ? stillOpen(step)
    : 'Do the next part of the request with what is shown, try another control or place, or say what is missing.');
}
// "I don't see a page open" is a guess until the page has been read.
function readPageFirst(plan, prompt, observations = []) {
  if (observations.length || !plan || plan.steps?.length || plan.route === 'desktop' || !/\b(?:this|the current|the open)\s+(?:web\s?)?(?:page|site|website|tab)\b/i.test(String(prompt)) || !isHandoff(plan)) return plan;
  return { ...plan, route: 'tools', reply: 'I’ll read the page first.', outcome: undefined, continue: true, steps: [{ tool: 'browser_read_page', args: {} }] };
}
if (typeof module === 'object' && module.exports) module.exports = { isHandoff, readPageFirst, keepGoing, sameAgain, wayIsClear, refusedPlan };
else globalThis.ScoldHandoff = { isHandoff, readPageFirst, keepGoing, sameAgain, wayIsClear, refusedPlan };
})();
