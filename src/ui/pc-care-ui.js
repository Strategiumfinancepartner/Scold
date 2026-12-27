// Shows what tidying or freeing space would do inside the chat answer, then does what was approved.
(function (root) {
'use strict';
const size = bytes => bytes >= 1073741824 ? (bytes / 1073741824).toFixed(1) + ' GB' : bytes >= 1048576 ? Math.round(bytes / 1048576) + ' MB' : bytes > 0 ? Math.max(1, Math.round(bytes / 1024)) + ' KB' : '0 KB';
const count = (value, word) => value.toLocaleString('en-US') + ' ' + word + (value === 1 ? '' : 's');
const failures = list => list.length ? ' ' + count(list.length, 'item') + ' stayed: ' + list.slice(0, 3).map(item => item.name + ' (' + item.reason + ')').join(', ') + (list.length > 3 ? ' and more' : '') + '.' : '';
// What the user named directly, matched on this PC against the last scan.
function named(items, names) {
  const plain = value => String(value || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const wanted = (Array.isArray(names) ? names : []).map(plain).filter(name => name.length > 2);
  return items.filter(item => wanted.some(name => (' ' + plain(item.name) + ' ').includes(' ' + name + ' ')));
}
const leftoverKinds = ['temp', 'browser_cache', 'crash_reports'];
// Only leftovers that programs make again, and only when the user's own words asked for removal.
const mayRunAtOnce = (request, args) => args.remove?.length > 0 && !args.names?.length && args.remove.every(kind => leftoverKinds.includes(kind)) && !/\b(?:don['’]?t|do not|not|without|never)\b/i.test(String(request || '')) && /\b(?:clean|clear|delete|remove|erase|get rid|wipe|empty)\b/i.test(String(request || ''));
if (typeof module === 'object' && module.exports) { module.exports = { size, named, mayRunAtOnce, failures }; return; }

const make = (tag, text = '', type = '') => { const node = document.createElement(tag); node.textContent = text; if (type) node.className = type; return node; };
function box(label, detail, checked) {
  const row = make('label', '', 'care-row'), input = make('input'), words = make('span', label); input.type = 'checkbox'; input.checked = checked;
  if (detail) words.append(make('small', detail));
  row.append(input, words); return { row, input };
}
// Two plain answers. "Leave" ends this step without calling the whole task stopped.
function choose(panel, yes, no, run, question) {
  const row = make('div', '', 'artifact-controls'), go = make('button', yes, 'primary'), leave = make('button', no); go.type = leave.type = 'button';
  row.append(go, leave); panel.append(row); run.transitionPhase?.('waiting_for_approval', question);
  if (typeof speakAgentReply === 'function' && typeof voiceConversationActive === 'function' && voiceConversationActive()) speakAgentReply(question, true);
  return { go, answer: new Promise(resolve => {
    const finish = value => { row.remove(); if (run.resolveChoice === finish) run.resolveChoice = null; run.voiceApproval = null; if (value && !run.stopped) run.transitionPhase?.('executing', 'Approval received'); resolve(value && !run.stopped); };
    run.resolveChoice = finish; run.voiceApproval = { allowed: true, answer: finish }; go.onclick = () => finish(true); leave.onclick = () => finish(false);
  }) };
}
const lock = panel => panel.querySelectorAll('input,button').forEach(node => { node.disabled = true; });
async function undo() {
  const done = await window.fluffy.care('undo');
  return { message: done.restored ? 'Put ' + count(done.restored, 'item') + ' back where they were.' + failures(done.failed) : 'There is nothing to put back.' + failures(done.failed) };
}
async function tidy(stage, args, run) {
  if (args.undo) return undo();
  const place = args.folder || 'desktop', where = place === 'desktop' ? 'your desktop' : 'Downloads';
  const plan = await window.fluffy.care('plan', { folder: place, request: args.request || '', shortcuts: args.shortcuts === true });
  if (run.stopped) return null;
  if (!plan.groups.length) return { message: plan.total ? 'I looked at ' + where + ' and found nothing that clearly belongs together, so I left it as it is.' : 'There is nothing loose to sort in ' + where + '.' };
  const panel = make('section', '', 'care-panel'), rows = []; panel.dataset.private = 'true';
  panel.append(make('h3', 'A tidier ' + (place === 'desktop' ? 'desktop' : 'Downloads folder')));
  panel.append(make('p', (plan.by === 'meaning' ? 'Sorted by what belongs together. Only the names went to ' + plan.sentTo + '.' : 'Sorted by file type, because the model gave no usable groups.') + (plan.full ? ' These are the first 300 items.' : '') + ' Untick anything that should stay.', 'care-note'));
  for (const group of plan.groups) {
    const part = make('details'), head = make('summary', group.folder + ' '); part.open = plan.groups.length <= 4; head.append(make('small', count(group.items.length, 'item') + (group.existing ? ', in the folder you have' : ', new folder'))); part.append(head);
    for (const item of group.items) { const line = box(item.name, item.folder ? 'Folder' : '', true); rows.push({ id: item.id, input: line.input }); part.append(line.row); }
    panel.append(part);
  }
  stage.append(panel);
  const total = rows.length, { go, answer } = choose(panel, 'Tidy ' + count(total, 'item'), 'Leave it', run, 'I can sort ' + count(total, 'item') + ' into ' + count(plan.groups.length, 'folder') + '. Shall I?');
  panel.onchange = () => { const left = rows.filter(row => row.input.checked).length; go.textContent = 'Tidy ' + count(left, 'item'); go.disabled = !left; };
  const agreed = await answer; lock(panel);
  if (!agreed) return run.stopped ? null : { message: 'I left ' + where + ' as it was.' };
  const done = await window.fluffy.care('apply', { id: plan.id, keep: rows.filter(row => !row.input.checked).map(row => row.id) });
  if (done.moved) {
    const back = make('button', 'Put everything back'); back.type = 'button';
    back.onclick = async () => { back.disabled = true; try { panel.append(make('p', (await undo()).message, 'care-note')); } catch (error) { back.disabled = false; panel.append(make('p', error.message, 'care-note')); } };
    panel.append(back);
  }
  return { message: 'Sorted ' + count(done.moved, 'item') + ' into ' + count(done.folders, 'folder') + ' on ' + where.replace('Downloads', 'the Downloads folder') + '.' + failures(done.failed) + (done.moved ? ' Say “put my files back” to undo it.' : '') };
}
function removed(done) {
  const parts = [];
  if (done.freed) parts.push('Freed ' + size(done.freed) + '.');
  if (done.binnedCount) parts.push('Moved ' + count(done.binnedCount, 'file') + ' (' + size(done.binned) + ') to the Recycle Bin. That space is free once you empty it.');
  if (!parts.length) parts.push(done.failed.length || done.skipped ? 'Nothing could be removed.' : 'There was nothing to remove.');
  if (done.skipped) parts.push(count(done.skipped, 'leftover file') + ' in use or protected stayed.');
  return parts.join(' ') + failures(done.failed);
}
async function free(stage, args, run, request) {
  const atOnce = run.mode === 'act' && mayRunAtOnce(request, args), panel = make('section', '', 'care-panel'); panel.dataset.private = 'true';
  const progress = make('p', 'Looking through this PC. This can take a minute.', 'care-note'); panel.append(progress); stage.append(panel);
  root.careProgress = text => { progress.textContent = text; };
  const watch = setInterval(() => { if (run.stopped) void window.fluffy.care('cancel'); }, 300);
  let scan;
  try { scan = await window.fluffy.care('scan', args.remove?.length && !args.names?.length ? { only: args.remove } : {}); }
  catch (error) { if (run.stopped) { panel.remove(); return null; } throw error; }
  finally { clearInterval(watch); root.careProgress = null; }
  if (run.stopped) return null;
  if (atOnce) { panel.remove(); return { message: removed(await window.fluffy.care('remove', { id: scan.id, kinds: args.remove, items: [] })) }; }
  const all = scan.files.flatMap(group => group.items.map(item => ({ ...item, kind: group.kind }))), hits = new Set(named(all, args.names).map(item => item.id)), asked = new Set(args.remove || []);
  const rows = [], choice = !asked.size && !args.names?.length;
  progress.textContent = scan.drives.map(drive => drive.drive + ' has ' + size(drive.free) + ' free of ' + size(drive.total)).join('. ') + (scan.drives.length ? '.' : '') + (scan.complete ? '' : ' I ran out of time, so there may be more.');
  panel.prepend(make('h3', 'What you can remove'));
  const leftovers = scan.leftovers.filter(group => group.bytes);
  if (leftovers.length) panel.append(make('h4', 'Safe to clear'));
  for (const group of leftovers) {
    const line = box(group.label, size(group.bytes) + (group.kind === 'recycle_bin' ? ', gone for good' : ', made again when needed'), asked.has(group.kind) || choice && group.kind !== 'recycle_bin');
    rows.push({ kind: group.kind, bytes: group.bytes, input: line.input }); panel.append(line.row);
  }
  for (const group of scan.files) {
    const items = args.names?.length ? group.items.filter(item => hits.has(item.id)) : group.items; if (!items.length) continue;
    const part = make('details'), head = make('summary', group.label + ' '); part.open = hits.size > 0 || asked.has(group.kind);
    head.append(make('small', count(items.length, 'file') + ', ' + size(items.reduce((sum, item) => sum + item.size, 0)))); part.append(head);
    for (const item of items) { const line = box(item.name, size(item.size) + ' · ' + (item.note || item.folder), hits.has(item.id) || asked.has(group.kind)); rows.push({ id: item.id, bytes: item.size, input: line.input }); part.append(line.row); }
    panel.append(part);
  }
  if (args.names?.length && !hits.size) { panel.remove(); return { message: 'I could not find a removable file with that name. I look for large files, duplicates and old installers in your own folders.' }; }
  if (!rows.length) { panel.remove(); return { message: 'I found nothing worth removing.' + (scan.complete ? '' : ' I ran out of time, so there may be more.') }; }
  panel.append(make('p', 'Your own files go to the Recycle Bin. These names stay on this PC.', 'care-note'));
  const total = () => rows.filter(row => row.input.checked).reduce((sum, row) => sum + row.bytes, 0);
  const { go, answer } = choose(panel, 'Remove ' + size(total()), 'Leave everything', run, 'I found things you can remove. ' + (total() ? size(total()) + ' is ticked. Shall I remove it?' : 'Tick what should go.'));
  panel.onchange = () => { const any = rows.some(row => row.input.checked); go.textContent = any ? 'Remove ' + size(total()) : 'Tick what to remove'; go.disabled = !any; }; panel.onchange();
  const agreed = await answer; lock(panel);
  if (!agreed) return run.stopped ? null : { message: 'I removed nothing.' };
  const picked = rows.filter(row => row.input.checked);
  if (!picked.length) return { message: 'Nothing was ticked, so I removed nothing.' };
  return { message: removed(await window.fluffy.care('remove', { id: scan.id, kinds: picked.filter(row => row.kind).map(row => row.kind), items: picked.filter(row => row.id).map(row => row.id) })) };
}
window.fluffy.onCareProgress?.(text => root.careProgress?.(text));
root.ScoldCare = { tidy, free };
})(globalThis);
