'use strict';
{
const $ = id => document.getElementById(id), make = (tag, text, props = {}) => Object.assign(document.createElement(tag), { textContent: text }, props);
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
for (const video of document.querySelectorAll('video')) if (calm) { video.autoplay = false; video.pause(); }
const copy = async (button, text) => { try { await navigator.clipboard.writeText(text); button.textContent = 'Copied'; } catch { button.textContent = 'Select it'; } setTimeout(() => { button.textContent = 'Copy'; }, 1500); };

$('menu').onclick = () => { const open = $('top').classList.toggle('open'); $('menu').setAttribute('aria-expanded', String(open)); };
$('nav').onclick = () => { $('top').classList.remove('open'); $('menu').setAttribute('aria-expanded', 'false'); };

// One player for every recording. Changing it keeps the sound setting.
const clips = {
  demo: ['It asks for your name and a key, sorts a messy desktop, then writes a shopping list in Notepad.', 'The app, files and windows are real. The AI’s answers were prepared for the recording.'],
  voice: ['Say it out loud. Scold sets a timer, then opens Notepad and writes the list, and talks back.', 'The app is real. A computer voice speaks for the user, and the speech recognition and AI answers were prepared.'],
  meeting: ['Scold joins a call, answers what it was told, passes the budget question on, and writes the notes.', 'A practice call on one PC, not Google Meet. The call and voices are real; the speech recognition and AI answers were prepared.'],
  browser: ['Scold searches the web, opens the article and reads the answer from the page.', 'The browser, search and page are real. The AI’s choices were prepared for the recording.'],
  classroom: ['Scold reads the assignment, does the lab in Ubuntu, and writes a draft to check. It does not hand it in.', 'A practice class page stands in for Google Classroom. The Ubuntu virtual machine and its results are real; the AI’s steps were prepared.']
};
for (const button of $('reel').children) button.onclick = () => {
  const name = button.dataset.clip, video = $('clip');
  for (const other of $('reel').children) other.setAttribute('aria-pressed', String(other === button));
  [$('clip-title').textContent, $('clip-note').textContent] = clips[name];
  video.poster = globalThis.scoldMedia?.[name + '.webp'] || name + '.webp'; video.src = globalThis.scoldMedia?.[name + '.mp4'] || name + '.mp4';
  if (!calm) void video.play().catch(() => {});
};

const demos = [
  { name: 'Answer an email', you: 'Reply to Grace that Thursday at 15:30 works.', steps: ['Found the email from Grace', 'Wrote the reply'], ask: 'Send this to Grace? “Thursday at 15:30 works well. See you then.”', end: 'Sent. Your reply to Grace is in Sent mail.', no: 'Not sent. The reply is saved as a draft.' },
  { name: 'Make a spreadsheet', you: 'Find the price of both bikes on this site and put them in a spreadsheet with a total.', steps: ['Opened both product pages', 'Read the prices: $640 and $915', 'Made “Bike prices” with a total', 'Checked the sum'], end: 'Done. Bike prices.xlsx shows a total of $1,555.' },
  { name: 'Tidy my desktop', you: 'My desktop is a mess. Tidy it up.', steps: ['Read the names of 24 items', 'Found what belongs together'], ask: 'Sort them like this? Turkey trip: 7. Acme invoices: 6. Job applications: 4. Screenshots: 5. Two items stay where they are.', yes: 'Tidy 22 items', leave: 'Leave it', end: 'Done. 22 items are in 4 folders. Say “put my files back” to undo it.', no: 'I left your desktop as it was.' },
  { name: 'Free up space', you: 'My PC is full. Free up some space.', steps: ['Looked through your folders', 'Found 3.2 GB of leftovers', 'Found 4 copies of the same videos, 5.1 GB'], ask: 'Remove the leftovers and move the 4 copies to the Recycle Bin?', yes: 'Remove 8.3 GB', leave: 'Leave everything', end: 'Freed 3.2 GB. The 4 copies (5.1 GB) are in the Recycle Bin, and that space is free once you empty it.', no: 'I removed nothing.' },
  { name: 'Join a meeting', you: 'Join this meeting for me and take notes.', steps: ['Joined as “Scold, AI assistant for Sam”', 'Said hello and explained who it is', 'Answered: “The report comes on Thursday.”', 'Saved the notes'], end: 'The meeting is over. One question needs you: can you pay $2,000 for the extra pages?' },
  { name: 'Handle a problem', you: 'Look up how long the ferry to Porto Alto takes.', steps: ['The first site did not load', 'Tried another source', 'Found the timetable'], end: 'The crossing takes 85 minutes.' },
  { name: 'Ask when unsure', you: 'Reply to Sara that I agree.', steps: ['Found two people named Sara'], end: 'Which Sara do you mean: Sara Khan, about the contract, or Sara Lee, about dinner?' }
];
let current = 0, run = 0;
const answer = (text, asks = false) => { $('demo-answer').textContent = text; $('demo-answer').classList.toggle('ask', asks); $('demo-answer').hidden = false; };
function show(index) {
  current = index; run++; const demo = demos[index];
  [...$('demo-tabs').children].forEach((tab, i) => tab.setAttribute('aria-selected', String(i === index)));
  $('demo-you').textContent = demo.you; $('demo-steps').replaceChildren(...demo.steps.map(text => make('li', text)));
  $('demo-answer').hidden = true; $('demo-no').hidden = true; $('demo-state').textContent = 'Ready'; $('demo-play').textContent = 'Play'; $('demo-play').dataset.next = '';
}
function finish(text) { answer(text); $('demo-no').hidden = true; $('demo-state').textContent = 'Done'; $('demo-play').textContent = 'Play again'; $('demo-play').dataset.next = ''; }
async function play() {
  show(current); const mine = run, demo = demos[current]; $('demo-state').textContent = 'Working'; $('demo-play').textContent = 'Restart';
  for (const item of $('demo-steps').children) { await new Promise(done => setTimeout(done, calm ? 0 : 850)); if (mine !== run) return; item.classList.add('done'); }
  await new Promise(done => setTimeout(done, calm ? 0 : 500)); if (mine !== run) return;
  if (!demo.ask) return finish(demo.end);
  answer(demo.ask, true); $('demo-state').textContent = 'Asking you'; $('demo-play').textContent = demo.yes || 'Send'; $('demo-no').textContent = demo.leave || 'Don’t send'; $('demo-play').dataset.next = 'send'; $('demo-no').hidden = false;
}
$('demo-tabs').append(...demos.map((demo, i) => { const tab = make('button', demo.name, { type: 'button', onclick: () => { show(i); play(); } }); tab.setAttribute('role', 'tab'); return tab; }));
$('demo-play').onclick = () => $('demo-play').dataset.next ? finish(demos[current].end) : play();
$('demo-no').onclick = () => finish(demos[current].no);
show(0);
// The first example is shown half way, so the page never opens on an empty demo.
[...$('demo-steps').children].forEach(item => item.classList.add('done')); answer(demos[0].ask, true); $('demo-state').textContent = 'Asking you'; $('demo-play').textContent = 'Send'; $('demo-play').dataset.next = 'send'; $('demo-no').hidden = false;

const tasks = {
  Browser: ['Compare these two products and give me the main differences with sources.', 'Search the web for the weather this weekend.', 'Open this page and list its main points.', 'Find a song on YouTube and play it.', 'Show me the tabs that are open in Scold’s browser.', 'Find the phone number of Dr Malik in the list on this page.'],
  Email: ['What did Sara email me about this week?', 'Draft a reply that Thursday at 15:30 works.', 'Read notes.txt and email the address to Ana.', 'Find the invoice from the electricity company in Gmail.'],
  Calendar: ['Add gym tomorrow from 7 to 8 am and lunch with Omar at 1 pm.', 'What is on my calendar this week?', 'Book an hour with Lena at the first free time tomorrow after 2 pm.'],
  Meetings: ['Join this meeting for me and take notes.', 'Catch me up.', 'Tell them I will be five minutes late.', 'Turn this transcript into decisions and tasks.', 'Write a follow-up message from my last meeting notes.'],
  Office: ['Create a Word report about our project with a summary and action items.', 'Make a five-slide presentation about healthy sleep.', 'Make a weekly budget spreadsheet with totals.', 'Create a chart from the selected range in Excel.', 'Create a PivotTable of sales by region.', 'In the selected Word file, replace “draft” with “final”.', 'Export this report as a PDF.'],
  School: ['What is due this week in Google Classroom?', 'Do my Linux lab from Classroom in my Ubuntu machine.', 'Read my history assignment and draft an outline in Word.', 'Start my Ubuntu virtual machine.'],
  Files: ['Read budget.txt and tell me the rent.', 'Look through these files and tell me which mention the contract.', 'Create a CSV checklist for moving house in this folder.', 'Summarise the text on my clipboard.'],
  Windows: ['Open Notepad and write a shopping list.', 'Set a timer for 10 minutes.', 'Volume down.', 'In this window, click Save.', 'Find the setting for dark mode and turn it on.', 'Switch to the calculator and work out 18 percent of 240.', 'Scroll down until you see Contact.'],
  'Tidy up': ['Tidy my desktop.', 'Sort my Downloads folder, but leave the photos.', 'Put my files back.', 'Free up space on my PC.', 'Delete the temp files and browser cache.', 'Find duplicate files.', 'Remove holiday-video.mp4.'],
  Routines: ['Record this workflow so I can use it again.', 'Run my weekly report skill.', 'Remember that I prefer short answers.', 'Plan only: how would you organise my Downloads folder?']
};
let kind = 'All', every = false;
function list() {
  const words = $('find').value.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const found = Object.entries(tasks).flatMap(([group, items]) => items.map(text => [group, text])).filter(([group, text]) => (kind === 'All' || kind === group) && words.every(word => (group + ' ' + text).toLowerCase().includes(word)));
  // The unfiltered list opens with one example of each kind, in even rows.
  const short = kind === 'All' && !words.length && !every, seen = {};
  const shown = short ? found.filter(([group]) => !seen[group] && (seen[group] = 1)).slice(0, 8) : found;
  $('more').hidden = !short;
  $('tasks').replaceChildren(...shown.map(([group, text]) => { const row = make('li', ''), words = make('p', text), button = make('button', 'Copy', { type: 'button' }); words.append(make('small', group)); button.setAttribute('aria-label', 'Copy: ' + text); button.onclick = () => copy(button, text); row.append(words, button); return row; }));
  $('none').hidden = found.length > 0;
}
$('chips').append(...['All', ...Object.keys(tasks)].map(name => { const chip = make('button', name, { type: 'button' }); chip.setAttribute('aria-pressed', String(name === kind)); chip.onclick = () => { kind = name; [...$('chips').children].forEach(item => item.setAttribute('aria-pressed', String(item === chip))); list(); }; return chip; }));
$('more').onclick = () => { every = true; list(); };
$('find').oninput = list; list();

for (const [label, passed, total] of [['Requests with several parts', 5, 5], ['When something goes wrong', 9, 10], ['Knowing when to stop or ask', 7, 7], ['Windows, sound and battery', 5, 5]]) {
  const group = make('div', ''), line = make('span', ''), bar = make('div', '', { className: 'bar' }), fill = make('i', '');
  line.append(make('b', label), make('span', passed + ' of ' + total)); fill.style.width = passed / total * 100 + '%'; bar.append(fill); group.append(line, bar);
  $('bars').append(group);
}
const heads = [...$('table').tHead.rows[0].cells].map(cell => cell.textContent);
for (const row of $('table').tBodies[0].rows) [...row.cells].forEach((cell, i) => { if (i) cell.dataset.l = heads[i]; });
$('copy-code').onclick = () => copy($('copy-code'), $('code').textContent);

// The real number of GitHub stars, asked again every five minutes while the page is visible.
// Without an answer the button stays a plain link.
async function countStars() {
  if (document.hidden) return;
  try {
    let saved = {}; try { saved = JSON.parse(sessionStorage.getItem('scold-stars')) || {}; } catch {}
    if (!(Date.now() - saved.at < 290000)) {
      const answer = await fetch('https://api.github.com/repos/realahmad07/Scold', { headers: { Accept: 'application/vnd.github+json' } });
      if (!answer.ok) return;
      saved = { count: (await answer.json()).stargazers_count, at: Date.now() };
      try { sessionStorage.setItem('scold-stars', JSON.stringify(saved)); } catch {}
    }
    if (!Number.isInteger(saved.count)) return;
    $('star-count').textContent = saved.count.toLocaleString('en', { notation: 'compact', maximumFractionDigits: 1 }); $('star-count').hidden = false;
    $('stars').setAttribute('aria-label', 'Star Scold on GitHub, ' + saved.count + (saved.count === 1 ? ' star' : ' stars'));
  } catch {}
}
countStars(); setInterval(countStars, 300000); document.addEventListener('visibilitychange', countStars);
}
