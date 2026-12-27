'use strict';
const { describeChanges } = require('./screen-awareness');
// Plain facts about "done", read from the window itself and not from the model. against means not done.
// notes only look wrong: a page may simply contain the word error, so the check of the picture decides.
function contradictions({ goal = '', name = '', elements = [], before = null, unconfirmed = [] } = {}) {
  const against = [], notes = [], text = String(goal);
  if (/\bsave\b/i.test(text) && !/\b(?:don['’]?t|do not|without) sav/i.test(text) && /^[*●•]/.test(String(name).trim())) against.push('The window title still marks unsaved changes.');
  const changes = describeChanges(before, elements);
  if (changes.problem) notes.push('New on screen, possibly a problem: “' + changes.problem.slice(0, 160) + '”.');
  if (changes.dialog && !/\b(?:open|show|dialog|window|ask)\b/i.test(text)) notes.push('A question may still be open: “' + changes.dialog.slice(0, 120) + '”.');
  for (const item of unconfirmed.slice(0, 4)) {
    const field = elements.find(element => element.name === item.name && 'value' in element);
    const plain = value => String(value || '').replace(/\s+/g, ' ').trim().toLowerCase();
    if (field && !plain(field.value) && plain(item.text)) against.push('The field “' + item.name.slice(0, 80) + '” is still empty.');
  }
  return { against, notes };
}
module.exports = { contradictions };
