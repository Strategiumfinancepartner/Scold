'use strict';
// Runs a whole task the way agent-tools.js does: plan, act, observe, recover, check.
// Uses Scold's own planner, action ledger, recovery advice and independent check.
const { validatePlan } = require('../src/ai/plan-validation');
const policy = require('../src/ai/decision-policy');
const { recoveryAdvice } = require('../src/ai/recovery-policy');
const { outcomeEvidence } = require('../src/tasks/outcome-evidence');
const { isHandoff, readPageFirst, keepGoing, sameAgain, wayIsClear, refusedPlan } = require('../src/tasks/task-handoff');
async function runScenario({ plan, verify, scenario, maxRounds = 12 }) {
  const world = scenario.world(), observations = [], ledger = [];
  let verifying = false, recovering = false, failedInRow = 0, failed = 0, unverified = 0, reply = '', outcome = 'rounds';
  for (let round = 0; round < maxRounds; round++) {
    let response;
    try { response = await plan({ taskId: scenario.id, prompt: scenario.prompt, history: scenario.history || [], observations, workMethod: 'tools', taskMode: 'act', ledger, verifyCompletion: verifying, recovery: recovering }); }
    catch (error) { const note = refusedPlan(error, observations); if (!note) throw error; observations.push(note); recovering = true; verifying = false; continue; }
    const next = readPageFirst(validatePlan(response.output, scenario.prompt, true), scenario.prompt, observations);
    reply = next.reply || '';
    if (next.route === 'desktop') { outcome = 'desktop'; break; }
    if (!next.steps.length) {
      if (!observations.length) { outcome = 'answered'; break; }
      const nudge = keepGoing(next, observations);
      if (nudge) { observations.push(nudge); verifying = false; continue; }
      if (isHandoff(next)) { outcome = 'handoff'; break; }
      const check = await verify({ taskId: scenario.id, goal: scenario.prompt, observations, answer: reply });
      if (check.complete) { outcome = 'completed'; break; }
      observations.push('INDEPENDENT CHECK: ' + check.evidence + '. Unverified requirements: ' + JSON.stringify(check.missing));
      recovering = true; verifying = false;
      if (++unverified > 2) { outcome = 'unverified'; break; }
      continue;
    }
    let broke = false;
    for (const step of next.steps) {
      const label = step.tool + ' ' + JSON.stringify(step.args || {}).slice(0, 160);
      ledger.push(policy.ledgerEntry(step, 'uncertain'));
      try {
        const value = world.run(step), result = typeof value === 'string' ? value : JSON.stringify(value), evidence = outcomeEvidence(step.tool, result);
        ledger.push(policy.ledgerEntry(step, 'completed', false, value?.changed === true));
        const seen = result + (evidence ? '\nObserved evidence: ' + evidence : ''), again = policy.isReadOnly(step) ? sameAgain(label, seen, observations) : '';
        observations.push(label + ': ' + seen);
        const note = policy.isReadOnly(step) ? again : wayIsClear(observations);
        if (note) observations.push(note);
      } catch (error) {
        const advice = recoveryAdvice(step, error);
        if (advice.notRun) ledger.pop();
        else if (policy.isReadOnly(step)) ledger.push(policy.ledgerEntry(step, 'failed', advice.retry));
        observations.push(label + ' failed: ' + error.message + '. ' + advice.instruction);
        broke = true; break;
      }
    }
    recovering = broke; if (!broke) failedInRow = 0;
    if (broke && (++failed >= 6 || ++failedInRow > 2)) { outcome = 'gave-up'; break; }
    verifying = broke || !next.continue;
  }
  return { id: scenario.id, passed: !!scenario.good({ world, reply, outcome }), outcome, reply, world, rounds: world.calls.length, observations };
}
module.exports = { runScenario };
