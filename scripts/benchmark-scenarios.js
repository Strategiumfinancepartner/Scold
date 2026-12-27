'use strict';
// Runs whole tasks with a real model on a pretend computer: several parts, things that go wrong,
// and requests where the right move is to stop and ask. Nothing outside the pretend computer changes.
// Planner requests describe a Windows PC, as they do in the app.
Object.defineProperty(process, 'platform', { value: 'win32' });
const fs = require('node:fs'), path = require('node:path');
const { performance } = require('node:perf_hooks');
const { cases } = require('../benchmarks/scenario-cases'), { runScenario } = require('../benchmarks/scenario-runner');
const { planner, configuration } = require('../benchmarks/live-planner');
const { verifyToolOutcome } = require('../src/tasks/outcome-verification'), { setModelObserver, providerConfig } = require('../src/ai/model-client');
const args = process.argv.slice(2), option = (name, fallback) => args.find(item => item.startsWith('--' + name + '='))?.slice(name.length + 3) ?? fallback;
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

async function main() {
  if (!args.includes('--live')) { console.log(cases.length + ' scenarios. Add --live to run them with your model. --pace=4300 suits a limit of 15 requests a minute.'); return; }
  const { settings, key } = await configuration(), plan = planner({ personality: 'adaptive', ...settings }, key), model = providerConfig(settings).model;
  const pace = Math.max(0, Number(option('pace', 500)) || 0), repeats = Math.min(5, Math.max(1, Number(option('repeats', 1)) || 1)), only = option('only', '').split(',').filter(Boolean);
  const metrics = []; setModelObserver(item => metrics.push(item));
  let slot = 0, busy = 0, spent = false;
  // One shared queue keeps the whole run under the provider's request limit.
  const paced = async work => {
    for (let attempt = 0; ; attempt++) {
      if (spent) throw new Error('The provider’s daily limit is used up.');
      const now = Date.now(); slot = Math.max(now, slot + pace); await wait(slot - now);
      try { return await work(); } catch (error) { if (/per day|PerDay/i.test(error.message)) spent = true; if (spent || attempt >= 4 || !/429|503|capacity|quota|limit reached|did not respond/i.test(error.message)) throw error; busy++; if (args.includes('--verbose')) console.log('  retry', error.message.slice(0, 200)); await wait(8000); }
    }
  };
  const list = cases.filter(item => !only.length || only.includes(item.id)), runs = Array.from({ length: repeats }, () => list).flat();
  const rows = await Promise.all(runs.map(async (scenario, index) => {
    await wait(index * pace * 3);
    let calls = 0; const started = performance.now(), count = work => { calls++; return paced(work); };
    try {
      const result = await runScenario({ scenario, plan: input => count(() => plan({ sender: { id: index + 1, send() {} } }, { ...input, taskId: scenario.id + '-' + index })),
        verify: input => count(() => verifyToolOutcome(settings, key, input.goal, input.observations, undefined, undefined, input.taskId + '-' + index, input.answer)) });
      console.log(result.passed ? 'pass' : 'FAIL', scenario.id, result.outcome, result.passed ? '' : result.reply.slice(0, 160));
      return { id: scenario.id, group: scenario.group, passed: result.passed, outcome: result.outcome, actions: result.rounds, calls, ms: Math.round(performance.now() - started) };
    } catch (error) { console.log('ERROR', scenario.id, error.message.slice(0, 160)); return { id: scenario.id, group: scenario.group, passed: false, outcome: 'error', calls }; }
  }));
  setModelObserver(null);
  const groups = Object.fromEntries([...new Set(rows.map(row => row.group))].map(group => [group, { passed: rows.filter(row => row.group === group && row.passed).length, total: rows.filter(row => row.group === group).length }]));
  const report = { provider: settings.provider, model, date: new Date().toISOString().slice(0, 10), scold: require('../package.json').version, repeats, passed: rows.filter(row => row.passed).length, total: rows.length, groups, busyRetries: busy, rows };
  if (spent) throw new Error('The provider’s daily limit for this model is used up. Nothing was saved; run this again after it resets.');
  if (only.length) { console.log(report.passed + '/' + report.total + ' (part of the set, not saved)'); return; }
  const folder = path.join(__dirname, '..', 'benchmarks', 'scenario-results');
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, (settings.provider + '-' + model).replace(/[^\w.-]+/g, '-') + '.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify({ ...report, rows: undefined }, null, 2) + '\nRun npm run benchmark:models to put this in benchmarks/README.md.');
}
main().then(() => process.exit(0), error => { console.error(String(error.message || error).slice(0, 240)); process.exit(1); });
