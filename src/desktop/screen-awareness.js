(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ScoldAwareness = api;
})(globalThis, function () {
'use strict';
// Compares two looks at the same window and says what changed, so the next step starts from
// that and not from the whole picture again. Nothing here calls a model or runs an action.
const clean = value => String(value || '').toLowerCase().replace(/[\s.,!?:;"'“”‘’…]+/g, ' ').trim();
// Models write "Save as dialog opens" for a window that is called "Save As".
const bareLabel = value => clean(value).replace(/^(?:the|a|an) /, '').replace(/(?: (?:is|are|will|now|be|open|opens|opened|appear|appears|appeared|visible|shown|shows|dialog|dialogue|window|box|popup|menu|page|screen))+$/, '').trim();
const identity = item => item.role + '|' + item.name;
const answers = /^(?:ok|okay|yes|no|cancel|save|don['’]?t save|discard|allow|deny|block|retry|try again|continue|replace|skip|abort|ignore|close|got it|keep .{1,30})$/i;
const trouble = /\b(?:error|failed|failure|could ?n[o']t|cannot|can['’]t|unable to|invalid|incorrect|denied|not found|not allowed|is required|must be|try again|went wrong|expired|no internet)\b/i;
const short = value => '“' + String(value).replace(/\s+/g, ' ').slice(0, 80) + '”';

function group(elements) {
  const found = new Map();
  for (const item of Array.isArray(elements) ? elements : []) {
    if (!item?.name) continue;
    const key = identity(item);
    if (found.has(key)) found.get(key).push(item); else found.set(key, [item]);
  }
  return found;
}
function describeChanges(before, after, { opened = [] } = {}) {
  const empty = { any: false, dialog: '', problem: '', appeared: [], gone: [], changed: [], moved: false, summary: '' };
  if (!Array.isArray(before) || !Array.isArray(after) || !before.length || !after.length) {
    const title = opened.at(-1) || '';
    return title ? { ...empty, any: true, dialog: title, summary: 'A window opened: ' + short(title) + '.' } : empty;
  }
  const old = group(before), now = group(after), appeared = [], gone = [], changed = [];
  let same = 0, shifted = 0;
  for (const [key, items] of now) {
    const earlier = old.get(key) || [];
    appeared.push(...items.slice(earlier.length));
    items.slice(0, earlier.length).forEach((item, index) => {
      const was = earlier[index];
      same++;
      if (Math.abs(item.x - was.x) > 40 || Math.abs(item.y - was.y) > 40) shifted++;
      const state = text => String(text || '').replace(/\bfocused\b/g, '').trim();
      if ((item.value || '') !== (was.value || '')) changed.push({ item, text: short(item.name) + ' now holds ' + (item.value ? short(item.value) : 'nothing') });
      else if (state(item.state) !== state(was.state)) changed.push({ item, text: short(item.name) + ' is now ' + (state(item.state) || 'not ' + state(was.state)) });
    });
  }
  for (const [key, items] of old) gone.push(...items.slice((now.get(key) || []).length));
  // Two or more new answer buttons mean that the app asks something.
  const buttons = appeared.filter(item => /button/i.test(item.role) && answers.test(item.name.trim()));
  const caption = appeared.find(item => /^(?:window|pane|dialog)$/i.test(item.role));
  const dialog = opened.at(-1) || (buttons.length >= 2 ? caption?.name || appeared.find(item => /^text$/i.test(item.role))?.name || 'a question' : '');
  const problem = appeared.find(item => !/button|menuitem|hyperlink/i.test(item.role) && trouble.test(item.name))?.name || '';
  const parts = [];
  if (dialog) parts.push('A dialog is open: ' + short(dialog) + (buttons.length ? ' with ' + buttons.map(item => short(item.name)).slice(0, 4).join(', ') : ''));
  if (problem) parts.push('The app reports: ' + short(problem));
  if (changed.length) parts.push(changed.slice(0, 5).map(item => item.text).join('; '));
  const rest = appeared.filter(item => !buttons.includes(item) && item.name !== problem);
  if (rest.length) parts.push('New: ' + rest.slice(0, 6).map(item => short(item.name)).join(', ') + (rest.length > 6 ? ' and ' + (rest.length - 6) + ' more' : ''));
  if (gone.length) parts.push('Gone: ' + gone.slice(0, 4).map(item => short(item.name)).join(', ') + (gone.length > 4 ? ' and ' + (gone.length - 4) + ' more' : ''));
  const moved = same >= 4 && shifted / same > 0.5;
  if (moved) parts.push('The layout moved');
  return { any: parts.length > 0, dialog, problem, appeared, gone, changed: changed.map(item => item.item), moved, summary: parts.length ? parts.join('. ') + '.' : '' };
}

// A model may say what comes right after its step: {"when":"text that appears","actions":[…]}.
// When exactly that appears, those named controls are used without asking the model again.
// Anything else (a dialog, an error, a control that is missing, doubled or sensitive) needs a new look.
function readAhead(next, elements, changes, { risky = () => false } = {}) {
  const when = bareLabel(next?.when);
  if (!next || when.length < 3 || !Array.isArray(next.actions) || !next.actions.length || next.actions.length > 3 || !changes?.any || changes.problem) return null;
  if (!changes.appeared.some(item => clean(item.name).includes(when)) || changes.dialog && !clean(changes.dialog).includes(when)) return null;
  const actions = [];
  for (const action of next.actions) {
    if (!['uia_click', 'uia_type'].includes(action?.type) || typeof action.expectedName !== 'string') return null;
    const found = elements.filter(item => item.name === action.expectedName && item.enabled !== false);
    if (found.length !== 1 || risky(found[0], action)) return null;
    if (action.type === 'uia_type' && (typeof action.text !== 'string' || !action.text)) return null;
    actions.push({ type: action.type, elementId: found[0].id, expectedName: found[0].name, ...(action.type === 'uia_type' ? { text: action.text } : {}) });
  }
  return { status: 'continue', summary: String(next.summary || 'Continuing with ' + actions.map(action => action.expectedName).join(', ')).slice(0, 200), actions,
    expect: typeof next.expect === 'string' ? next.expect.slice(0, 80) : '', confidence: 'high' };
}
return { describeChanges, readAhead, bareLabel };
});
