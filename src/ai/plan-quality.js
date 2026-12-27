'use strict';
// Corrections that need no second model request. Each one only removes or delays a
// step, or ends a finished task for the independent check. None adds an action.
const { singleJsonObject, tools } = require('./plan-validation');
const { actionKey, isReadOnly } = require('./decision-policy');
const reads = new Set(['connector_read', 'browser_read_page', 'read_folder_file', 'read_clipboard', 'read_office_document',
  'research_sources', 'parallel_work', 'parallel_analyze', 'pick_file', 'pick_folder', 'pick_office_document']);
const writes = new Set(['connector_write', 'write_folder_file', 'create_folder_artifact', 'create_artifact', 'write_clipboard', 'edit_office_document']);
const targets = new Set(['to', 'channelId', 'teamId', 'databaseId', 'url', 'joinUrl', 'meetingId', 'start', 'end', 'targetId', 'appId']);
const pending = /\{\{[^{}\n]{1,80}\}\}|\[[^[\]\n]{0,60}(?:previous|prior|earlier|last|above)[ _-]+(?:step|result|output|response|search|read)[^[\]\n]{0,40}\]|\$\{?steps?\b/i;
const names = { gmail: 'Gmail', gcalendar: 'Google Calendar', gmeet: 'Google Meet', gdrive: 'Google Drive', outlook: 'Outlook', onedrive: 'OneDrive', teams: 'Teams', slack: 'Slack', notion: 'Notion', dropbox: 'Dropbox' };

function hasPlaceholder(step) {
  const visit = (value, key) => typeof value === 'string'
    ? pending.test(value) || targets.has(key) && /^\s*[[<{].*[\]>}]\s*$/.test(value)
    : value && typeof value === 'object' && Object.entries(value).some(([name, item]) => visit(item, name));
  return visit(step?.args || {}, '');
}
// Fills in what a chat answer may leave out, so a good answer is not asked for twice.
// browsing: this task already works in the managed browser and has no app window selected.
function completeShape(raw, { browsing = false } = {}) {
  const text = singleJsonObject(String(raw || ''));
  if (!text) return raw;
  let plan;
  try { plan = JSON.parse(text); } catch { return raw; }
  let changed = false;
  if (plan.steps == null && ['chat', 'desktop'].includes(plan.route)) { plan.steps = []; changed = true; }
  // Steps for the open web page are browser work, whatever the model calls them.
  if (browsing && plan.route === 'desktop' && Array.isArray(plan.steps) && plan.steps.length && plan.steps.every(step => /^browser_/.test(step?.tool) && tools.has(step.tool))) {
    plan.route = 'tools'; delete plan.targetApp; changed = true;
  }
  // Controlling an app on screen opens it first and chooses its own clicks, so steps that
  // only open it, press things in a web page, or name no real tool add nothing.
  if (plan.route === 'desktop' && Array.isArray(plan.steps) && plan.steps.length && plan.steps.every(step => /^(?:open_app|find_apps|browser_(?:click|type|press_key|scroll|media|read_page))$/.test(step?.tool) || !tools.has(step?.tool))) {
    plan.targetApp ||= String(plan.steps.find(step => step.tool === 'open_app')?.args?.name || '');
    plan.steps = []; changed = true;
  }
  // The outcome belongs in its own field, not in what the person reads.
  const told = String(plan.reply || '').match(/[\s([{,"]*\boutcome["']?\s*[:=]\s*["']?(done|needs_user|not_possible)["'\s)\]}.]*$/i);
  if (told && told.index > 0) { plan.reply = plan.reply.slice(0, told.index); plan.outcome ||= told[1].toLowerCase(); changed = true; }
  if (plan.route == null && Array.isArray(plan.steps)) { plan.route = plan.steps.length ? 'tools' : 'chat'; changed = true; }
  if (plan.route === 'tools' && Array.isArray(plan.steps) && plan.steps.length && !String(plan.reply || '').trim()) { plan.reply = 'Working on it.'; changed = true; }
  return changed ? JSON.stringify(plan) : raw;
}
function refinePlan(plan, { connected = null, ledger = [], verifying = false, planOnly = false } = {}) {
  // Plan only shows every intended step and runs none of them.
  if (plan.route !== 'tools' || planOnly) return plan;
  const stopAt = index => ({ ...plan, steps: plan.steps.slice(0, index), continue: true });
  for (const [index, step] of plan.steps.entries()) {
    if (connected && ['connector_read', 'connector_write'].includes(step.tool) && !connected.includes(step.args.name)) {
      if (index) return stopAt(index);
      const name = names[step.args.name] || step.args.name;
      return { ...plan, route: 'chat', steps: [], continue: false, reply: name + ' is not connected yet, so nothing was done. Open Connect on the left, add ' + name + ', then ask me again. If its app is on this PC, you can also ask me to use the app.' };
    }
    // Content written in the same breath as a read cannot contain what the read finds.
    const afterRead = plan.steps.slice(0, index).some(item => reads.has(item.tool));
    if (index && (afterRead && writes.has(step.tool) || hasPlaceholder(step))) return stopAt(index);
  }
  if (hasPlaceholder(plan.steps[0])) throw new Error('Invalid task plan: step 1 has a placeholder where a real value is needed. Read the missing value first or ask for it.');
  // Asked whether the task is done, a model may just open the same page again.
  // After another action the same page can show something new, so reading it again is useful.
  const done = step => { const at = ledger.findLastIndex(entry => entry.key === actionKey(step)); return isReadOnly(step) && ledger[at]?.status === 'completed' && !ledger.slice(at + 1).some(entry => entry.status === 'completed' && !isReadOnly({ tool: entry.tool })); };
  if (verifying && plan.steps.every(done)) return { ...plan, route: 'chat', steps: [], continue: false };
  return plan;
}
module.exports = { completeShape, refinePlan, hasPlaceholder };
