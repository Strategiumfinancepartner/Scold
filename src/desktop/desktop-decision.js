'use strict';
const { parseDecision, roleSettings } = require('../ai/decision-models');
const { batchAllowed, resolvePlan } = require('./desktop-actions');
const { inspectDesktopActions } = require('./desktop-safety');
const { completedSteps } = require('../ai/model-stream');

function parseDesktopDecision(raw) {
  const plan = parseDecision(raw);
  if (!plan || !['continue', 'done', 'needs_user', 'handoff', 'wait'].includes(plan.status) ||
      // A few steps too many are cut to the first three later, and then the screen is read again.
      !Array.isArray(plan.actions) || !batchAllowed(plan.actions) && !(plan.status === 'continue' && plan.actions.length <= 10) ||
      (plan.status !== 'continue' && plan.actions.length) ||
      (plan.status === 'handoff' && (typeof plan.nextApp !== 'string' || !plan.nextApp.trim() || plan.nextApp.length > 100))) throw new Error('Invalid desktop decision.');
  return plan;
}

// Hands over each action as soon as the model has written it, if it passes the same checks as a
// finished plan. It stops at the first one that needs a look at the whole plan.
function streamActions({ capture, background, onAction }) {
  let sent = 0, stopped = false;
  return (_delta, raw) => {
    if (stopped) return;
    const start = raw.search(/"actions"\s*:\s*\[/); if (start < 0) return;
    const opening = raw.slice(0, start);
    if (!/"status"\s*:\s*"continue"/.test(opening) || !/"confidence"\s*:\s*"(?:high|medium)"/.test(opening)) { stopped = true; return; }
    let summary = '';
    try { summary = JSON.parse('"' + (/"summary"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(opening)?.[1] || '') + '"'); } catch {}
    const written = completedSteps(raw, 'actions');
    for (const proposed of written.slice(sent)) {
      let action;
      try { [action] = resolvePlan({ status: 'continue', actions: [proposed] }, capture, background).actions; } catch { stopped = true; return; }
      if (sent >= (batchAllowed(written) ? 6 : 3) || !['uia_click', 'uia_type', 'click'].includes(action.type) || inspectDesktopActions([action], capture.elements).length) { stopped = true; return; }
      onAction({ index: sent++, action, summary });
    }
  };
}

// Groq can reject a vision JSON generation before returning any content.
// Retry once with plain text JSON instructions and validate before execution.
// Routine steps use the main model with little thinking. Steps after a problem, and
// steps the model is unsure about, use the complex-task model with more thinking.
async function requestDesktopDecision(request, settings, key, instructions, messages, image, signal, recovery = false, taskId = '', onDelta = undefined) {
  let output;
  const ask = (chosen, careful) => request(chosen, key, instructions, messages, image, signal, {
    responseFormat: 'json', maxOutputTokens: 768, deadlineMs: 30000,
    reasoningEffort: !careful ? 'none' : settings.provider === 'groq' ? 'low' : 'medium', hard: careful, task: 'desktop-planning', taskId, ...(onDelta && !careful ? { onDelta } : {})
  });
  const askCarefully = async () => {
    const deep = roleSettings(settings, 'deep');
    if (deep === settings) return ask(settings, true);
    // The complex-task model may be unavailable or unable to read images.
    try { const raw = await ask(deep, true); parseDesktopDecision(raw); return raw; }
    catch (error) { if (signal?.aborted) throw error; return ask(settings, true); }
  };
  try {
    output = recovery ? await askCarefully() : await ask(settings, false);
    const plan = parseDesktopDecision(output);
    if (!recovery && plan.status === 'continue' && plan.confidence === 'low') {
      try { const second = await askCarefully(); parseDesktopDecision(second); return second; }
      catch (error) { if (signal?.aborted) throw error; }
    }
    return output;
  } catch (error) {
    if (signal?.aborted || (error.code !== 'MODEL_JSON_INVALID' && output === undefined)) throw error;
  }
  const repaired = await request(settings, key,
    instructions + '\nReturn one complete JSON object. Include status and an actions array. Use no markdown.',
    messages, image, signal, { maxOutputTokens: 768, deadlineMs: 30000, reasoningEffort: 'low', hard: true, task: 'desktop-repair', taskId });
  try { parseDesktopDecision(repaired); }
  catch { throw new Error('The model returned an invalid desktop plan. No actions were run.'); }
  return repaired;
}

// check throws when a plan names something this preview does not have. The model is told once
// what was wrong. Stopping there would hand the person a problem that it can solve itself.
async function requestCheckedDecision(check, request, settings, key, instructions, messages, image, signal, recovery = false, taskId = '', onDelta = undefined) {
  const output = await requestDesktopDecision(request, settings, key, instructions, messages, image, signal, recovery, taskId, onDelta);
  const plan = parseDesktopDecision(output);
  try { check(plan); return output; }
  catch (error) {
    if (signal?.aborted) throw error;
    const last = messages.at(-1), correction = '\nYour last plan was not run. ' + error.message + ' The plan was ' + JSON.stringify(plan.actions).slice(0, 1200) +
      '. Plan again with controls that are listed above, positions inside the screenshot and the documented actions and keys.';
    const second = await requestDesktopDecision(request, settings, key, instructions, [...messages.slice(0, -1), { ...last, content: last.content + correction }], image, signal, true, taskId);
    check(parseDesktopDecision(second));
    return second;
  }
}
module.exports = { streamActions, parseDesktopDecision, requestDesktopDecision, requestCheckedDecision };
