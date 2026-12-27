(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ScoldSteering = api;
})(globalThis, function () {
'use strict';
// Short orders during a task act at once, without a model. Everything else is a new direction.
const orders = [
  ['stop', /^(?:stop|stop it|stop that|cancel|cancel it|cancel that|abort|stop the task|cancel the task)$/],
  ['pause', /^(?:pause|wait|hold on|hold it|one moment|just a moment|wait a (?:moment|minute|second)|pause (?:it|that|the task))$/],
  ['takeover', /^(?:i(?:'ll| will) (?:do it|do that|do this|take over)(?: myself)?|let me(?: do (?:it|that|this))?|take over|my turn|give me control|i(?:'ve| have) got (?:it|this))$/],
  ['resume', /^(?:continue|resume|go on|carry on|keep going|go ahead|your turn|you can continue|take it back)$/],
  ['undo', /^(?:undo|undo (?:it|that|this|the last step)|go back|that(?:'s| is| was) wrong|not that(?: one)?|wrong(?: one)?)$/],
  ['skip', /^(?:skip|skip (?:it|that|this|this step|that step|the step)|leave (?:it|that) out|next step)$/]
];
const words = {
  undo: 'The last step was wrong. Undo it if the app allows that (for example CTRL+Z), check the result, then reach the goal in another way.',
  skip: 'Leave out the step you were working on and go on with the rest of the task.'
};
function readOrder(text) {
  const said = String(text || '').trim(), plain = said.toLowerCase().replace(/[’‘]/g, "'").replace(/^(?:hey |ok(?:ay)? )?scold[, ]+/, '').replace(/^(?:please|no|ok(?:ay)?|actually)[, ]+/, '').replace(/[, ]+(?:please|scold)$/, '').replace(/[.!]+$/, '').trim();
  const kind = orders.find(order => order[1].test(plain))?.[0] || 'direction';
  return { kind, direction: words[kind] || (kind === 'direction' ? said.slice(0, 600) : '') };
}
return { readOrder };
});
