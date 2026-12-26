// Lets people report a wrong or harmful AI answer to Scold's developers.
(function (root) {
const reasons = { harmful: 'Harmful or offensive', wrong: 'Wrong or misleading', private: 'Shares something private', other: 'Something else' };
// The report page is public, so the answer is only added when the person chooses that.
function reportAddress({ reason = 'other', details = '', answer = '', version = '' } = {}) {
  const kind = reasons[reason] || reasons.other;
  const body = ['**What is wrong:** ' + kind, String(details).trim().slice(0, 1000), answer ? '**The AI answer:**\n> ' + String(answer).trim().slice(0, 1500).replace(/\n/g, '\n> ') : '_The answer was not included._', 'Scold ' + (version || 'version unknown')].filter(Boolean).join('\n\n');
  return 'https://github.com/realahmad07/Scold/issues/new?title=' + encodeURIComponent('AI answer report: ' + kind) + '&body=' + encodeURIComponent(body);
}
if (typeof module === 'object' && module.exports) { module.exports = { reportAddress }; return; }
const dialog = document.querySelector('#report-dialog'), thread = document.querySelector('#agent-thread'), field = name => document.querySelector('#report-' + name);
if (!dialog || !thread) return;
let answer = '';
const open = node => {
  answer = node ? messageText(node) : '';
  field('answer').textContent = answer.slice(0, 600) || 'There is no answer in this chat yet. Describe the problem below.';
  field('include').checked = false; field('include').disabled = !answer; field('details').value = ''; field('note').textContent = '';
  document.querySelector('#settings-dialog')?.close(); dialog.showModal();
};
const last = () => [...thread.querySelectorAll('.assistant-message')].at(-1);
const floating = document.createElement('button');
floating.type = 'button'; floating.id = 'report-floating'; floating.textContent = 'Report'; floating.title = 'Report this AI answer'; floating.hidden = true;
document.body.append(floating);
let target = null;
thread.addEventListener('mouseover', event => {
  const node = event.target.closest?.('.assistant-message');
  if (!node || !messageText(node)) return;
  target = node; const box = node.getBoundingClientRect(), area = thread.getBoundingClientRect();
  floating.hidden = false; floating.style.top = Math.min(box.bottom - 10, area.bottom - 26) + 'px'; floating.style.left = Math.max(area.left, box.right - floating.offsetWidth - 8) + 'px';
});
thread.addEventListener('scroll', () => { floating.hidden = true; });
thread.addEventListener('mouseleave', event => { if (event.relatedTarget !== floating) floating.hidden = true; });
floating.addEventListener('mouseleave', () => { floating.hidden = true; });
floating.onclick = () => { floating.hidden = true; open(target); };
document.querySelector('#report-open').onclick = () => open(last());
field('close').onclick = () => dialog.close();
field('form').onsubmit = async event => {
  event.preventDefault();
  try {
    await window.fluffy.openUrl(reportAddress({ reason: field('reason').value, details: field('details').value, answer: field('include').checked ? answer : '', version: await window.fluffy.appVersion() }));
    dialog.close(); toast('Finish the report in your browser.');
  } catch (error) { field('note').textContent = error.message; }
};
})(globalThis);
