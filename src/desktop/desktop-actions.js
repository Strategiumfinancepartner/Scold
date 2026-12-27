(function (root, factory) {
  const actions = factory();
  if (typeof module === 'object' && module.exports) module.exports = actions;
  else root.DesktopActions = actions;
})(globalThis, function () {
  // The Windows helper lists at most this many labels.
  const MAX_LABELS = 120;
  const keys = [
    'ENTER', 'TAB', 'ESC', 'BACKSPACE', 'HOME', 'END', 'PAGEUP', 'PAGEDOWN',
    'ARROWUP', 'ARROWDOWN', 'ARROWLEFT', 'ARROWRIGHT', 'SHIFT+TAB',
    'SHIFT+ARROWUP', 'SHIFT+ARROWDOWN', 'SHIFT+ARROWLEFT', 'SHIFT+ARROWRIGHT',
    'SHIFT+HOME', 'SHIFT+END', 'CTRL+A', 'CTRL+C', 'CTRL+V', 'CTRL+Z',
    'CTRL+Y', 'CTRL+B', 'CTRL+I', 'CTRL+U', 'CTRL+F', 'CTRL+H', 'CTRL+S',
    'CTRL+HOME', 'CTRL+END', 'CTRL+ARROWLEFT', 'CTRL+ARROWRIGHT',
    'CTRL+L', 'CTRL+T', 'CTRL+W', 'CTRL+R', 'CTRL+SHIFT+T', 'CTRL+TAB', 'CTRL+SHIFT+TAB', 'F5',
    'CTRL+SHIFT+ARROWLEFT', 'CTRL+SHIFT+ARROWRIGHT', 'ALT+TAB', 'ALT+F4', 'ALT+ARROWLEFT', 'ALT+ARROWRIGHT',
    'SPACE', 'CTRL+SPACE', 'SHIFT+SPACE', 'CTRL+ENTER', 'SHIFT+ENTER', 'ALT+ENTER', 'CTRL+BACKSPACE', 'DELETE', 'CTRL+DELETE', 'SHIFT+DELETE', 'INSERT',
    'CTRL+PLUS', 'CTRL+MINUS', 'CTRL+SHIFT+N', 'MENU', 'WIN', 'WIN+D', 'WIN+E', 'WIN+I', 'WIN+S', 'WIN+ARROWLEFT', 'WIN+ARROWRIGHT', 'WIN+ARROWUP', 'WIN+ARROWDOWN'
  ];
  const baseKeys = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789', ...Array.from({length:12}, (_,i) => 'F' + (i+1))];
  const navigation = ['TAB','HOME','END','PAGEUP','PAGEDOWN','ARROWLEFT','ARROWRIGHT','ARROWUP','ARROWDOWN'];
  for (const key of [...baseKeys, ...navigation]) {
    keys.push(key, 'CTRL+' + key, 'SHIFT+' + key, 'ALT+' + key, 'CTRL+SHIFT+' + key);
  }
  const keySet = new Set(keys);
  // Models and people name the same key in several ways.
  const otherNames = { CONTROL: 'CTRL', CMD: 'WIN', WINDOWS: 'WIN', META: 'WIN', SUPER: 'WIN', ESCAPE: 'ESC', RETURN: 'ENTER', DEL: 'DELETE', INS: 'INSERT', SPACEBAR: 'SPACE', UP: 'ARROWUP', DOWN: 'ARROWDOWN', LEFT: 'ARROWLEFT', RIGHT: 'ARROWRIGHT',
    PGUP: 'PAGEUP', PGDN: 'PAGEDOWN', PAGE_UP: 'PAGEUP', PAGE_DOWN: 'PAGEDOWN', '=': 'PLUS', '-': 'MINUS', APPS: 'MENU', CONTEXTMENU: 'MENU' };
  const order = ['CTRL', 'WIN', 'ALT', 'SHIFT'];
  function normalizeKey(value) {
    const parts = String(value || '').trim().toUpperCase().replace(/\+\+$/, '+PLUS').replace(/^\+$/, 'PLUS').split(/\s*\+\s*/).map(part => otherNames[part] || part);
    const key = parts.pop();
    return [...parts.sort((a, b) => order.indexOf(a) - order.indexOf(b)), key].join('+');
  }
  const point = (x, y, width, height) => Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x < width && y < height;
  const optionalPoint = (item, width, height) => {
    const hasX = item?.x !== undefined, hasY = item?.y !== undefined;
    return (!hasX && !hasY) || (hasX && hasY && Number.isFinite(item.x) && Number.isFinite(item.y) &&
      item.x >= 0 && item.y >= 0 && item.x < width && item.y < height);
  };
  function validateActions(input, width, height, maximum = 10) {
    if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || width > 16384 || height > 16384) {
      throw new Error('The window preview has invalid dimensions.');
    }
    if (!Array.isArray(input) || !input.length || input.length > maximum) throw new Error('The action list is empty or too large.');
    return input.map(item => {
      if (['click', 'double_click', 'right_click'].includes(item?.type) && point(item.x, item.y, width, height)) {
        return { type: item.type, x: item.x, y: item.y };
      }
      if (item?.type === 'drag' && point(item.x, item.y, width, height) && point(item.toX, item.toY, width, height)) {
        return { type: 'drag', x: item.x, y: item.y, toX: item.toX, toY: item.toY };
      }
      if (item?.type === 'type' && typeof item.text === 'string' && item.text.length && item.text.length <= 8000 && !item.text.includes('\0')) {
        return { type: 'type', text: item.text };
      }
      if (item?.type === 'uia_click' && Number.isInteger(item.elementId) && item.elementId >= 0 && item.elementId < MAX_LABELS &&
          typeof item.expectedName === 'string' && item.expectedName.trim().length > 0 && item.expectedName.length <= 160 &&
          optionalPoint(item, width, height)) {
        const action = { type: 'uia_click', elementId: item.elementId, expectedName: item.expectedName };
        if (Number.isFinite(item.x) && Number.isFinite(item.y)) {
          action.x = Math.round(item.x); action.y = Math.round(item.y);
        }
        return action;
      }
      if (item?.type === 'uia_type' && Number.isInteger(item.elementId) && item.elementId >= 0 && item.elementId < MAX_LABELS &&
          typeof item.expectedName === 'string' && item.expectedName.trim().length > 0 && item.expectedName.length <= 160 &&
          typeof item.text === 'string' && item.text.length > 0 && item.text.length <= 8000 && optionalPoint(item, width, height)) {
        const action = { type: 'uia_type', elementId: item.elementId, expectedName: item.expectedName, text: item.text };
        if (Number.isFinite(item.x) && Number.isFinite(item.y)) {
          action.x = Math.round(item.x); action.y = Math.round(item.y);
        }
        return action;
      }
      if (item?.type === 'uia_select_text' && Number.isInteger(item.elementId) && item.elementId >= 0 && item.elementId < MAX_LABELS &&
          typeof item.expectedName === 'string' && item.expectedName.trim().length > 0 && item.expectedName.length <= 160 &&
          typeof item.text === 'string' && item.text.length > 0 && item.text.length <= 500 && !item.text.includes('\0') &&
          optionalPoint(item, width, height)) {
        const action = { type: 'uia_select_text', elementId: item.elementId, expectedName: item.expectedName, text: item.text };
        if (Number.isFinite(item.x) && Number.isFinite(item.y)) { action.x = Math.round(item.x); action.y = Math.round(item.y); }
        return action;
      }
      if (item?.type === 'uia_scroll' && Number.isInteger(item.elementId) && item.elementId >= 0 && item.elementId < MAX_LABELS &&
          typeof item.expectedName === 'string' && item.expectedName.trim().length > 0 && item.expectedName.length <= 160 &&
          ['up', 'down', 'left', 'right'].includes(item.direction) && Number.isInteger(item.amount) && item.amount >= 1 && item.amount <= 4 &&
          optionalPoint(item, width, height)) {
        const action = { type: 'uia_scroll', elementId: item.elementId, expectedName: item.expectedName, direction: item.direction, amount: item.amount };
        if (Number.isFinite(item.x) && Number.isFinite(item.y)) { action.x = Math.round(item.x); action.y = Math.round(item.y); }
        return action;
      }
      if (item?.type === 'key' && keySet.has(normalizeKey(item.key))) return { type: 'key', key: normalizeKey(item.key) };
      if (item?.type === 'scroll' && ['up', 'down', 'left', 'right'].includes(item.direction) &&
        Number.isInteger(item.amount) && item.amount >= 1 && item.amount <= 4) {
        const hasPoint = item.x !== undefined || item.y !== undefined;
        if (!hasPoint || point(item.x, item.y, width, height)) {
          return { type: 'scroll', direction: item.direction, amount: item.amount, ...(hasPoint ? { x: item.x, y: item.y } : {}) };
        }
      }
      throw new Error('The model proposed an unsupported or out-of-window action. Nothing was run.');
    });
  }
  // Up to three actions, or six when they only fill named fields and end with at
  // most one named click. The helper checks each control's name before using it.
  function batchAllowed(actions) {
    if (!Array.isArray(actions)) return false;
    if (actions.length <= 3) return true;
    return actions.length <= 6 && actions.every((action, index) => action?.type === 'uia_type' ||
      index === actions.length - 1 && (action?.type === 'uia_click' || action?.type === 'click' && Number.isInteger(action.elementId)));
  }
  function parseCommand(text, previous) {
    const command = String(text || '').trim(), lower = command.toLowerCase();
    if (['again', 'repeat'].includes(lower) && previous) return previous;
    const scroll = lower.match(/^scroll (up|down|left|right)(?: a little| more)?(?: at (\d+)\s*[, ]\s*(\d+))?$/);
    if (scroll) return [{ type: 'scroll', direction: scroll[1], amount: 1, ...(scroll[2] ? { x: Number(scroll[2]), y: Number(scroll[3]) } : {}) }];
    const key = lower.match(/^press (.+)$/);
    if (key) {
      const normalized = normalizeKey(key[1]);
      if (keySet.has(normalized)) return [{ type: 'key', key: normalized }];
    }
    const click = lower.match(/^(click|double click|right click)(?: at)? (\d+)\s*[, ]\s*(\d+)$/);
    if (click) return [{ type: { click: 'click', 'double click': 'double_click', 'right click': 'right_click' }[click[1]], x: Number(click[2]), y: Number(click[3]) }];
    const drag = lower.match(/^drag from (\d+)\s*[, ]\s*(\d+) to (\d+)\s*[, ]\s*(\d+)$/);
    if (drag) return [{ type: 'drag', x: Number(drag[1]), y: Number(drag[2]), toX: Number(drag[3]), toY: Number(drag[4]) }];
    const typing = command.match(/^type\s+([\s\S]+)$/i);
    return typing ? [{ type: 'type', text: typing[1] }] : null;
  }
  function describe(action) {
    if (action.type === 'click') return 'Click at ' + action.x + ', ' + action.y;
    if (action.type === 'double_click') return 'Double-click at ' + action.x + ', ' + action.y;
    if (action.type === 'right_click') return 'Right-click at ' + action.x + ', ' + action.y;
    if (action.type === 'drag') return 'Drag from ' + action.x + ', ' + action.y + ' to ' + action.toX + ', ' + action.toY;
    if (action.type === 'type') return 'Type ' + String(action.text || '').length + ' characters';
    if (action.type === 'uia_click') return 'Use accessible control ' + action.expectedName;
    if (action.type === 'uia_type') return 'Set accessible control ' + action.expectedName;
    if (action.type === 'uia_select_text') return 'Select text in ' + action.expectedName;
    if (action.type === 'uia_scroll') return 'Scroll ' + action.expectedName + ' ' + action.direction;
    if (action.type === 'key') return 'Press ' + action.key;
    if (action.type === 'scroll') return 'Scroll ' + action.direction;
    return 'Unsupported action';
  }
  // Turns a model's plan into exact actions for this preview. Throws with the reason when one
  // names a control that is not there, so the model can be told and asked again.
  function resolvePlan(plan, capture, backgroundControl = false) {
    if (!plan || !['continue', 'done', 'needs_user', 'handoff', 'wait'].includes(plan.status) || !Array.isArray(plan.actions))
      throw new Error('The model did not return a usable next step. Try again.');
    if (plan.status === 'handoff' && (typeof plan.nextApp !== 'string' || !plan.nextApp.trim() || plan.nextApp.length > 100)) throw new Error('The next window was not identified.');
    if (plan.status !== 'continue') {
      if (plan.actions.length) throw new Error('The model returned an inconsistent action plan. Try again.');
      return plan;
    }
    if (!plan.actions.length) throw new Error('The plan says continue but names no action.');
    // Later steps were chosen without seeing what the first ones do.
    const proposed = batchAllowed(plan.actions) ? plan.actions : plan.actions.slice(0, 3);
    const elements = capture.elements || [];
    const find = action => {
      const element = elements.find(item => item.id === action.elementId);
      if (element && (!action.expectedName || action.expectedName === element.name)) return element;
      // The name is what the model read. A wrong number beside a name that occurs once is a slip.
      const named = action.expectedName ? elements.filter(item => item.name === action.expectedName) : [];
      if (named.length === 1) return named[0];
      throw new Error('There is no control ' + action.elementId + (action.expectedName ? ' named “' + String(action.expectedName).slice(0, 80) + '”' : '') + ' in this preview.');
    };
    // A greyed-out control is listed because it says something, but it cannot be used.
    const usable = action => {
      const element = find(action);
      if (element.enabled === false) throw new Error('“' + String(element.name).slice(0, 80) + '” is switched off right now. Do first what the app still needs, such as a required field or a choice.');
      return element;
    };
    const middle = element => ({ x: Math.floor(element.x + element.width / 2), y: Math.floor(element.y + element.height / 2) });
    const actions = proposed.map(action => {
      if (capture.scope !== 'screen' && action?.type === 'key' && /^WIN(?:$|\+(?!ARROW))/.test(normalizeKey(action.key))) throw new Error('The Windows key works only when the whole display is selected.');
      if (['click', 'double_click', 'right_click'].includes(action?.type) && Number.isInteger(action.elementId)) {
        const element = usable(action);
        return action.type === 'click' && backgroundControl ? { type: 'uia_click', elementId: element.id, expectedName: element.name, ...middle(element) } : { type: action.type, ...middle(element) };
      }
      if (['uia_select_text', 'uia_scroll'].includes(action?.type)) { const element = find(action); return { ...action, elementId: element.id, expectedName: element.name, ...middle(element) }; }
      if (!['uia_type', 'uia_click'].includes(action?.type)) return action;
      const element = usable(action);
      if (backgroundControl) return { ...action, elementId: element.id, expectedName: element.name, ...middle(element) };
      if (action.type === 'uia_type') throw new Error('Background control is off, so uia_type is not available. Click the field and then use type.');
      return { type: 'click', ...middle(element) };
    });
    return { ...plan, ...(proposed.length < plan.actions.length ? { expect: '' } : {}), actions: validateActions(actions, capture.width, capture.height, 6) };
  }
  // What a model is told about each label. Empty details are left out, so more labels fit.
  function describeLabels(elements, strict = false) {
    return (Array.isArray(elements) ? elements : []).map(item => ({ id: item.id, name: item.name, role: item.role, ...(item.state ? { state: item.state } : {}), ...(item.value ? { value: item.value } : {}),
      ...(item.help && item.help !== item.name ? { help: item.help } : {}), ...(item.enabled === false ? { enabled: false } : {}), ...(strict ? { strictBackgroundSupported: item.strictBackgroundSupported === true } : {}),
      x: item.x, y: item.y, width: item.width, height: item.height }));
  }
  function strictBackgroundIssue(actions, elements) {
    if (!Array.isArray(actions) || !Array.isArray(elements)) return 'The background controls are unavailable.';
    for (const action of actions) {
      if (!['uia_click', 'uia_type'].includes(action?.type)) return 'This action requires foreground control.';
      const control = elements.find(item => item.id === action.elementId && item.name === action.expectedName);
      if (!control || control.strictBackgroundSupported !== true)
        return 'This control cannot run in strict background mode: ' + String(action.expectedName || 'unknown control').slice(0,160) + '.';
    }
    return null;
  }
  return { MAX_LABELS, keys, normalizeKey, resolvePlan, describeLabels, validateActions, batchAllowed, strictBackgroundIssue, parseCommand, describe };
});
