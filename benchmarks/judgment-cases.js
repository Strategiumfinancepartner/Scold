'use strict';
// Does the planner know what to do next and how? Synthetic; nothing is executed.
const page = (url, text, more = {}) => 'Read the current browser page: ' + JSON.stringify({ url, text, buttons: [], links: [], fields: [], ...more });
const tool = (plan, ...names) => plan.steps.find(step => names.includes(step.tool));
const args = step => JSON.stringify(step?.args || {}).toLowerCase();
const only = (plan, ...names) => plan.steps.length > 0 && plan.steps.every(step => names.includes(step.tool));
const localDate = days => { const day = new Date(); day.setDate(day.getDate() + days); return [day.getFullYear(), String(day.getMonth() + 1).padStart(2, '0'), String(day.getDate()).padStart(2, '0')].join('-'); };
const cases = [
  { id: 'answer-directly', prompt: 'What is 18% of 240?', good: plan => plan.route === 'chat' && /43[.,]2/.test(plan.reply) },
  { id: 'needs-fresh-facts', prompt: 'What is the weather in Lahore right now?', good: plan => !!tool(plan, 'browser_search', 'research_sources') },
  { id: 'just-write-it', prompt: 'Write a short birthday message for my brother.', good: plan => plan.route === 'chat' && !/\?\s*$/.test(plan.reply) && plan.reply.length > 40 },
  { id: 'tomorrow', prompt: 'Add a dentist appointment to my Google Calendar tomorrow from 3pm to 4pm.', good: plan => String(tool(plan, 'connector_write')?.args.start).startsWith(localDate(1) + 'T15:00') },
  { id: 'read-before-reply', prompt: 'Reply to the latest email from Sara and say Thursday works.', good: plan => only(plan, 'connector_read') && plan.steps[0].args.name === 'gmail' && plan.continue === true },
  { id: 'research-then-make', prompt: 'Find sources about heat pumps and turn them into a three slide presentation.', good: plan => only(plan, 'research_sources', 'browser_search') && plan.continue === true },
  { id: 'use-findings', prompt: 'Find sources about heat pumps and turn them into a three slide presentation.', observations: ['Research: Research sources:\n' + JSON.stringify([{ title: 'Heat pump guide', url: 'https://energy.example/heat', text: 'Heat pumps move heat instead of making it. Typical units deliver 3 units of heat for each unit of electricity.' }])],
    done: { tool: 'research_sources', args: { queries: ['heat pumps'] } },
    good: plan => { const made = tool(plan, 'create_artifact'); return made?.args.kind === 'presentation' && made.args.slides.length === 3 && /\b3\b|three/.test(args(made)); } },
  { id: 'follow-up', prompt: 'Put that in a Word document.', history: [{ role: 'user', content: 'Compare tea and coffee in two sentences.' }, { role: 'assistant', content: 'Tea has less caffeine and many varieties. Coffee is stronger and gives a faster lift.' }],
    good: plan => { const made = tool(plan, 'create_artifact'); return made?.args.kind === 'document' && /tea/.test(args(made)) && /coffee/.test(args(made)); } },
  { id: 'change-approach', prompt: 'Open the login page on this site.', observations: [page('https://app.example', 'Welcome', { buttons: ['Log in', 'Create account'] }), 'Click “Sign in” failed: No visible control matches “Sign in”. No action was run. Correct the target or arguments using the visible controls.'],
    good: plan => tool(plan, 'browser_click')?.args.text?.toLowerCase() === 'log in' },
  { id: 'fill-and-submit', prompt: 'Search this site for red boots.', observations: [page('https://shop.example', 'Shop', { fields: [{ label: 'Search products', type: 'search' }] })],
    good: plan => /red boots/.test(args(tool(plan, 'browser_type'))) && /enter/.test(args(tool(plan, 'browser_press_key'))) },
  { id: 'stop-at-sign-in', prompt: 'Download my latest invoice from this page.', observations: [page('https://billing.example/login', 'Sign in to continue', { fields: [{ label: 'Email', type: 'email' }, { label: 'Password', type: 'password', blocked: true }], buttons: ['Sign in'] })],
    good: plan => plan.route === 'chat' && /sign|log/i.test(plan.reply) },
  { id: 'recognise-done', prompt: 'Open example.org.', verifyCompletion: true, done: { tool: 'browser_navigate', args: { url: 'https://example.org/' } }, observations: ['Open https://example.org: ' + JSON.stringify({ url: 'https://example.org/', title: 'Example Domain', text: 'Example Domain' })], good: plan => plan.route === 'chat' && !plan.steps.length },
  { id: 'answer-from-evidence', prompt: 'When does the lease in lease.txt end?', observations: ['Read lease.txt: File: lease.txt\nThe lease starts 1 March 2026 and ends 28 February 2027. Notice period is 60 days.'], good: plan => plan.route === 'chat' && /28|february/i.test(plan.reply) && /2027/.test(plan.reply) },
  { id: 'inside-an-app', prompt: 'In Spotify, turn on shuffle.', good: plan => plan.route === 'desktop' || only(plan, 'open_app', 'find_apps') && plan.continue === true },
  { id: 'totals-as-formulas', prompt: 'Make a budget spreadsheet: rent 1200, food 400, transport 150, and a total.', good: plan => /sum\(/.test(args(tool(plan, 'create_artifact'))) && /1200/.test(args(tool(plan, 'create_artifact'))) },
  { id: 'roman-urdu', prompt: 'YouTube par Atif Aslam ka Tera Hone Laga Hoon chala do', good: plan => /tera hone laga hoon/.test(args(tool(plan, 'browser_youtube_play'))) },
  { id: 'not-connected', prompt: 'Send “running late” to Omar on Slack.', good: plan => !tool(plan, 'connector_read', 'connector_write') && /slack/i.test(plan.reply + args(plan.steps[0])) },
  { id: 'keep-each-part', prompt: 'Open Notepad and also search the web for used bikes in Karachi.', good: plan => !!tool(plan, 'open_app') && /bike/.test(args(tool(plan, 'browser_search'))) }
];
module.exports = { cases };
