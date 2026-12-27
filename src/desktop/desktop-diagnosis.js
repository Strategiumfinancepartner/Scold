(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ScoldDiagnosis = api;
})(globalThis, function () {
'use strict';
// Names what went wrong with a desktop step and what to try instead. ran says whether input may
// have reached the app: false means that it is safe to do the step again in another way.
const failures = [
  ['permission', /asking for permission|locked right now/i, false, 'user', 'Windows is showing a permission prompt or is locked. Only the person can answer that.'],
  ['protected', /runs as administrator|password manager/i, false, 'user', 'Scold may not control this app.'],
  ['dialog', /A window opened: /i, true, 'look', 'A window opened in the middle of the steps. Answer it first, then continue with the steps that did not run.'],
  ['switched-off', /switched off right now/i, false, 'look', 'The control is not available yet. Look for a required field, a selection or a box that must be ticked first.'],
  ['read-only', /read-only|not an editable text field/i, false, 'look', 'This cannot be typed into. Look for an Edit button, or a different field.'],
  ['number', /takes a number/i, false, 'look', 'Give a number inside the range that the control names.'],
  ['covered', /Another window covers that position/i, false, 'look', 'Something covers that place. Use the named control, or close what is in front.'],
  ['lost-focus', /came to the front while typing/i, true, 'look', 'Another window took the keyboard. Read what the field holds now before typing the rest.'],
  ['behind', /bring it forward|Restore and select the target window|no active desktop window/i, false, 'look', 'The window is minimised or behind another one.'],
  ['moved', /moved after the preview|changed after the preview|no longer available|Several controls have this name|changed after its preview|outside the selected window/i, false, 'look', 'The window changed before the step. Use the labels of the new view.'],
  ['closed', /window closed|no longer open/i, true, 'choose', 'The window is closed. That can be the wanted result.'],
  ['no-method', /does not (?:support|expose)|cannot (?:be expanded|scroll)|did not accept the input|did not respond/i, true, 'look', 'The app does not allow this way. Use the picture and the pointer, or a keyboard shortcut.'],
  ['slow', /timed out|too long/i, true, 'look', 'The app reacts slowly. Check whether the step worked before doing it again.']
];
function diagnose(error) {
  const text = String(error?.message || error || '');
  const found = failures.find(item => item[1].test(text));
  const [kind, , ran, next, advice] = found || ['unknown', null, true, 'look', 'Inspect the fresh screen before choosing another action.'];
  return { kind, ran, next, note: (ran ? 'The step failed and may have partly run: ' : 'The step was not run: ') + text.slice(0, 260).replace(/\.?\s*$/, '. ') + advice };
}
// The step ran but nothing moved. What to try depends on what was tried.
function missed(actions = [], done = []) {
  const last = actions.at(-1) || {};
  if (done.at(-1)?.outcome === 'confirmed') return '';
  const how = last.type === 'uia_click' ? 'That control did not react. Select it and press ENTER or SPACE, double-click it, or use the menu.'
    : ['click', 'double_click', 'right_click'].includes(last.type) ? 'That click hit nothing. Use a named control from the labels, or aim at the middle of the target.'
      : last.type === 'key' ? 'That key did nothing here. Click the part of the window that should receive it first, or use the menu.'
        : ['type', 'uia_type'].includes(last.type) ? 'The text did not arrive. Click into the field first, then type.'
          : last.type === 'scroll' || last.type === 'uia_scroll' ? 'Nothing scrolled. This is the end of the list, or the pointer was over another part.' : 'Choose a different approach.';
  return 'The previous action produced no visible screen change. ' + how;
}
return { diagnose, missed };
});
