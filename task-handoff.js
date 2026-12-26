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
// "I don't see a page open" is a guess until the page has been read.
function readPageFirst(plan, prompt, observations = []) {
  if (observations.length || !plan || plan.steps?.length || plan.route === 'desktop' || !/\b(?:this|the current|the open)\s+(?:web\s?)?(?:page|site|website|tab)\b/i.test(String(prompt)) || !isHandoff(plan)) return plan;
  return { ...plan, route: 'tools', reply: 'I’ll read the page first.', outcome: undefined, continue: true, steps: [{ tool: 'browser_read_page', args: {} }] };
}
if (typeof module === 'object' && module.exports) module.exports = { isHandoff, readPageFirst };
else globalThis.ScoldHandoff = { isHandoff, readPageFirst };
})();
