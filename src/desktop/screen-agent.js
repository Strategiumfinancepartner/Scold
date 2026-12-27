// Each round requires a fresh preview and the user's permission to share it.
let activeScreenTask = null;
let lastLocalScreenAction = null;
// Up to three changed samples in a 256 by 160 preview is rendering noise.
const UNCHANGED_PREVIEW = 3.5 / (256 * 160);

function screenTaskCheckpointKey(spaceId = 'personal') {
  return 'fluffy-screen-task:' + String(spaceId || 'personal');
}
function saveScreenTaskCheckpoint(task, state = 'ready') {
  if (!task) return null;
  const checkpoint = {
    version: 1, taskId: task.taskId ||= 'desktop-' + (globalThis.crypto?.randomUUID?.() || Date.now()),
    startedAt: task.startedAt ||= Date.now(), firstActionMs: task.firstActionMs ?? null,
    text: String(task.text || '').slice(0, 8000),
    mode: task.mode || 'ask', fullDesktop: task.fullDesktop === true,
    displayId: String(task.displayId || ''), sourceId: String(task.sourceId || ''),
    progress: (task.progress || []).slice(-40).map(item => String(item).slice(0, 600)),
    pendingDirections: (task.pendingDirections || []).slice(-8).map(item => String(item).slice(0, 600)),
    handoffContext: String(task.handoffContext || '').slice(-6000),
    sessionSteps: Number(task.sessionSteps || 0), waitAttempts: Number(task.waitAttempts || 0), handoffs: Number(task.handoffs || 0), nextApp: String(task.nextApp || '').slice(0,100), currentAction: String(task.currentAction || '').slice(0, 240),
    context: task.context?.save?.() || null, elements: (task.elements || []).slice(0, 60),
    state, spaceId: String(task.spaceId || activeSpaceId || 'personal'), updatedAt: Date.now()
  };
  try {
    localStorage.setItem(screenTaskCheckpointKey(checkpoint.spaceId), JSON.stringify(checkpoint));
    window.fluffy.agentState?.('save', 'jobs', { id: checkpoint.taskId, kind: 'desktop', prompt: checkpoint.text,
      state: state === 'provider-retry' ? 'paused' : state, currentStep: checkpoint.currentAction,
      spaceId: checkpoint.spaceId, mode: checkpoint.mode, desktop: checkpoint }).catch(() => {});
    return checkpoint;
  } catch { return null; }
}
function clearScreenTaskCheckpoint(spaceId = 'personal') {
  try {
    const key = screenTaskCheckpointKey(spaceId), saved = JSON.parse(localStorage.getItem(key) || 'null');
    if (saved?.taskId) window.fluffy.agentState?.('save', 'jobs', { id: saved.taskId, kind: 'desktop',
      prompt: saved.text, state: 'completed', spaceId, mode: saved.mode }).catch(() => {});
    localStorage.removeItem(key);
  } catch {}
}
function restoreScreenTaskCheckpoint(saved = null) {
  let checkpoint = saved;
  try {
    if (!checkpoint) checkpoint = JSON.parse(localStorage.getItem(screenTaskCheckpointKey(activeSpaceId || 'personal')) || 'null');
  } catch { return; }
  if (!checkpoint || checkpoint.version !== 1 || !checkpoint.text ||
      Date.now() - Number(checkpoint.updatedAt || 0) > 30 * 86400000) {
    if (checkpoint) clearScreenTaskCheckpoint(activeSpaceId || 'personal');
    return;
  }
  if (!saved && $('#agent-thread')?.querySelector('[data-screen-task-checkpoint]')) return;
  const card = document.createElement('div');
  card.className = 'assistant-message screen-task-resume-card';
  card.dataset.screenTaskCheckpoint = 'true';
  const uncertain = checkpoint.state === 'executing' || !!checkpoint.currentAction;
  card.textContent = uncertain
    ? 'A desktop task was interrupted during an action that may have completed. Scold will inspect the current display before deciding what to do next: ' + (checkpoint.currentAction || 'last action batch') + '.'
    : 'A saved desktop task is ready to continue: ' + checkpoint.text.slice(0, 190);
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'primary-button';
  button.textContent = 'Inspect and resume';
  button.onclick = async () => {
    if (activeScreenTask) return;
    button.disabled = true;
    const task = {
      taskId: checkpoint.taskId, startedAt: checkpoint.startedAt, firstActionMs: checkpoint.firstActionMs ?? null, text: checkpoint.text, body: $('#agent-thread'), answer: card, mode: checkpoint.mode || 'ask',
      fullDesktop: checkpoint.fullDesktop === true, displayId: checkpoint.displayId || null,
      sourceId: checkpoint.sourceId || null, progress: (checkpoint.progress || []).slice(-40),
      pendingDirections: (checkpoint.pendingDirections || []).slice(-8),
      captureId: null, stopped: false, paused: false, busy: false, sessionSteps: 0, waitAttempts: checkpoint.waitAttempts || 0,
      spaceId: checkpoint.spaceId || activeSpaceId || 'personal', handoffs: checkpoint.handoffs || 0, nextApp: checkpoint.nextApp || '', handoffContext: checkpoint.handoffContext || '',
      context: globalThis.ScoldTaskContext?.create(checkpoint.context), elements: Array.isArray(checkpoint.elements) ? checkpoint.elements : [], away: 'While Scold was closed'
    };
    if (uncertain) task.progress.push('RECOVERY: The app stopped during an action batch. Inspect the current display and determine what actually happened. Do not repeat an irreversible action unless the user confirms it is still needed.');
    activeScreenTask = task;
    if (checkpoint.state === 'handoff' && checkpoint.nextApp) {
      task.paused = true;
      await startDesktopRoute(task.text, card, task.mode, 'Continue in the next window.', { targetApp: checkpoint.nextApp, resumeTask: task });
    } else await previewScreenRound(task);
  };
  card.append(button);
  $('#agent-thread')?.append(card);
  $('#welcome-panel')?.classList.add('hidden');
}

function isTransientProviderError(error) {
  return /temporarily at capacity|currently experiencing high demand|temporarily unavailable|overloaded|\b503\b|\b429\b|resource exhausted|rate or quota limit/i
    .test(String(error?.message || error || ''));
}

function invalidateScreenRound(task) {
  if (task) task.roundSequence = (Number(task.roundSequence) || 0) + 1;
}

function isCurrentScreenRound(task, roundSequence) {
  return activeScreenTask === task && task.roundSequence === roundSequence;
}

function pauseForProviderRetry(task, error) {
  if (!task || activeScreenTask !== task) return;
  invalidateScreenRound(task);
  task.paused = true;
  task.shareSession = false;
  task.busy = false;
  if (task.captureId) window.fluffy.discardDesktopPreview(task.captureId);
  task.captureId = null;
  saveScreenTaskCheckpoint(task, 'provider-retry');
  const answer = task.answer;
  answer.replaceChildren();
  const note = document.createElement('p');
  note.textContent = String(error?.message || 'The AI provider is temporarily unavailable.') +
    ' Your desktop task is saved. Analysis failed before any new desktop actions were executed. Retry will capture a fresh preview and ask for screen-sharing approval again.';
  const retry = document.createElement('button');
  retry.type = 'button';
  retry.className = 'primary-button';
  retry.textContent = 'Retry with a fresh preview';
  retry.onclick = async () => {
    retry.disabled = true;
    task.paused = false;
    task.sessionSteps = 0;
    saveScreenTaskCheckpoint(task, 'ready');
    await previewScreenRound(task);
  };
  const takeover = document.createElement('button');
  takeover.type = 'button';
  takeover.className = 'secondary-button';
  takeover.textContent = 'Take control instead';
  takeover.onclick = () => pauseForManualControl(task, 'You chose to take control.', true);
  const stop = document.createElement('button');
  stop.type = 'button';
  stop.className = 'secondary-button';
  stop.textContent = 'Stop task';
  stop.onclick = () => {
    task.stopped = true;
    finishScreenTask(task, 'Task stopped. Your previous desktop progress was kept in the conversation.');
  };
  task.resume = () => retry.click();
  answer.append(note, retry, takeover, stop);
  setAgentMood('paused', 'Waiting to retry');
  persistAgentThread();
}

function parseLocalScreenCommand(text, previous) {
  // Reserve the local grammar for explicit shortcuts. Ordinary requests need
  // the model to interpret the whole goal and current screen context.
  const command = String(text || '').trim().match(/^\/desktop\s+([\s\S]+)$/i);
  return command ? DesktopActions.parseCommand(command[1], previous) : null;
}

function stopScreenTaskOnNavigation(message = 'Task stopped when you left the agent.') {
  if (!activeScreenTask) return;
  const task = activeScreenTask;
  task.stopped = true;
  cancelScreenExecution(task);
  if (task.waitId) window.fluffy.cancelDesktopWait?.(task.waitId);
  if (task.captureId) window.fluffy.cancelDesktopAnalysis?.(task.captureId);
  if (!task.busy) finishScreenTask(task, message);
}

function cancelScreenExecution(task) {
  if (task?.executionId) window.fluffy.cancelDesktopExecution?.(task.executionId);
}

// Execute a short plan in one helper process. Native progress events preserve
// per-action checkpoints and let stop/redirect cancel before the next action.
async function executeInterruptibleScreenActions(task, payload, actions) {
  let completed = 0;
  if (!actions.length || task.stopped || task.pendingDirections.length) return completed;
  const executionId = globalThis.crypto?.randomUUID?.() || String(Date.now()) + Math.random();
  task.firstActionMs ??= Date.now() - task.startedAt;
  task.executionId = executionId;
  task.currentAction = describeScreenAction(actions[0]);
  saveScreenTaskCheckpoint(task, 'executing');
  // A step without a result from the app says so, and the next look checks it.
  const outcomes = [];
  task.outcomes = outcomes;
  const recordCompleted = (count, how = {}) => {
    const target = Math.min(actions.length, Math.max(completed, Number(count) || 0));
    while (completed < target) {
      const action = actions[completed];
      outcomes.push({ method: how.method || '', outcome: how.outcome || '' });
      task.progress.push('Completed: ' + describeScreenAction(action) + (how.outcome === 'confirmed' ? ' (confirmed by the app)' : how.outcome === 'unconfirmed' ? ' (the app did not confirm it)' : ''));
      if (action.type === 'uia_type') {
        task.unconfirmed = (task.unconfirmed || []).filter(item => item.name !== action.expectedName);
        if (how.outcome === 'unconfirmed') task.unconfirmed.push({ name: action.expectedName, text: action.text });
      }
      completed++;
      task.sessionSteps++;
    }
    task.currentAction = completed < actions.length ? describeScreenAction(actions[completed]) : '';
    saveScreenTaskCheckpoint(task, completed < actions.length ? 'executing' : 'ready');
  };
  const unsubscribe = window.fluffy.onDesktopActionProgress?.(event => {
    if (event?.executionId === executionId) recordCompleted(event.completed, event);
  });
  try {
    const result = await window.fluffy.executeDesktopActions({ ...payload, taskId: task.taskId, taskMode: task.mode, goal: task.text, executionId, reportActionProgress: true, actions });
    task.opened = result?.opened || '';
    // Keep compatibility with a helper that completed successfully but did not
    // deliver progress events (for example, an older packaged native helper).
    recordCompleted(actions.length);
  } finally {
    unsubscribe?.();
    task.executionId = '';
  }
  return completed;
}

function readScreenPlan(raw, capture, backgroundControl = false) {
  const cleaned = String(raw || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  const plan = JSON.parse(cleaned);
  return DesktopActions.resolvePlan(plan, capture, backgroundControl);
}

function describeScreenAction(action) {
  return DesktopActions.describe(action);
}

// A video, clock or progress bar changes the window all the time. After two tries Scold stops waiting for
// a still picture and checks only the place where it acts. Returns false when that did not help either.
function noteMovingWindow(task) {
  task.frameRetries = (task.frameRetries || 0) + 1;
  if (task.frameRetries >= 5) return false;
  if (task.frameRetries >= 2) task.moving = true;
  const note = 'The window changed before the step could run, so nothing was done.';
  if (task.progress.at(-1) !== note) task.progress.push(note);
  return true;
}

function requiresHumanReview(plan, capture = null, mode = 'ask') {
  const summary = String(plan?.summary || '').toLowerCase();
  const highImpact = /\b(send|submit|purchase|buy|pay|payment|transfer|delete|remove|publish|post|book|booking|checkout|install|uninstall|share|grant access|change password|security setting|permission change)\b|\bconfirm\s+(?:the\s+)?(?:purchase|payment|booking|submission|transfer|order)\b/i;
  const credentialHandling = /\b(password|passcode|one.?time code|otp|recovery code|private key|secret key|cvv|card number|bank login)\b/i;
  const desktopReviews = globalThis.DesktopSafety?.inspectDesktopActions?.(plan?.actions || [], capture?.elements || []) || [];
  return credentialHandling.test(summary) || desktopReviews.some(item => item.kind === 'blocked') ||
    (mode !== 'act' && highImpact.test(summary) && !desktopReviews.some(item => item.kind === 'confirm'));
}

// Stops what runs right now, keeps the task and tells it what the person wants.
function queueScreenDirection(task, direction) {
  task.pendingDirections.push(direction);
  task.pendingDirections = task.pendingDirections.slice(-8);
  cancelScreenExecution(task);
  if (task.waitId) window.fluffy.cancelDesktopWait?.(task.waitId);
  if (task.busy && task.captureId) window.fluffy.cancelDesktopAnalysis?.(task.captureId);
  saveScreenTaskCheckpoint(task, 'ready');
}
function steerScreenTask(task, order) {
  if (order.kind === 'stop') { stopScreenTaskOnNavigation('Task stopped by your request.'); return true; }
  if (order.kind === 'pause' || order.kind === 'takeover') {
    if (task.paused) toast('The task is already paused.');
    else pauseForManualControl(task, order.kind === 'pause' ? 'Paused.' : 'You chose to take control.', order.kind === 'takeover');
    return true;
  }
  if (order.kind === 'resume') {
    if (task.paused && task.resume) task.resume(); else toast(task.paused ? 'Choose the window first.' : 'Scold is already working on it.');
    return true;
  }
  queueScreenDirection(task, order.direction);
  toast(task.paused ? 'Added. Say or type “continue” when Scold may go on.' : 'Changing course now.');
  return true;
}

// Sorts out a step that failed. Returns the next round, or throws when the task cannot go on.
function recoverScreenAction(task, error) {
  const message = String(error?.message || error || '');
  task.busy = false;
  if (task.paused) return undefined;
  if (/You took control:/.test(message)) return pauseForManualControl(task, 'You used the mouse or keyboard, so the task paused.', false);
  if (/sensitive action was cancelled/i.test(message)) {
    task.currentAction = '';
    return pauseForManualControl(task, 'You declined that action, so nothing was sent. Resume to continue another way.', false);
  }
  if (task.stopped && task.currentAction) return pauseForManualControl(task, 'The interrupted input may have partially completed. Check the current screen before resuming.', false);
  if (task.stopped) return finishScreenTask(task, 'Task stopped.');
  const again = () => { task.currentAction = ''; saveScreenTaskCheckpoint(task, 'ready'); return previewScreenRound(task); };
  if (task.pendingDirections.length) {
    task.progress.push('Input was interrupted by a new direction and may have partially completed. Inspect the fresh screen before continuing.');
    return again();
  }
  // This check comes before any input, so nothing was done and the window only moved on.
  if (/changed after its preview/i.test(message) && noteMovingWindow(task)) return again();
  const found = globalThis.ScoldDiagnosis?.diagnose(error) || { kind: 'unknown', next: 'look', note: 'Action failed and may have partially completed: ' + message.slice(0, 300) + '. Inspect the fresh screen before choosing another action.' };
  if (found.next === 'user') { task.currentAction = ''; return pauseForManualControl(task, message, false); }
  // A dialog in between is news and not a failure, but it must not go on for ever.
  if (found.kind === 'dialog' && (task.dialogs = (task.dialogs || 0) + 1) <= 6) { task.progress.push(found.note); task.acted = true; return again(); }
  if ((task.recoveryAttempts || 0) >= 2) throw error;
  task.recoveryAttempts = (task.recoveryAttempts || 0) + 1;
  task.progress.push(found.note);
  return again();
}

function addScreenSteeringControls(answer, task) {
  // One answer can pass through several stages. Show a single, current set of controls, and keep what was typed.
  const typed = answer.querySelector?.('.screen-steering-controls input')?.value || '';
  for (const old of answer.querySelectorAll?.('.screen-steering-controls, .screen-review-control') || []) old.remove();
  const form = document.createElement('form');
  form.className = 'screen-steering-controls';
  const input = document.createElement('input');
  input.type = 'text';
  input.maxLength = 600;
  input.placeholder = 'Redirect Scold while it works…';
  input.setAttribute('aria-label', 'Give Scold another direction');
  const button = document.createElement('button');
  button.type = 'submit';
  button.textContent = 'Send direction';
  input.value = typed;
  form.append(input, button);
  form.onsubmit = event => {
    event.preventDefault();
    const direction = input.value.trim();
    if (!direction) return;
    const order = globalThis.ScoldSteering?.readOrder(direction) || { kind: 'direction', direction };
    if (['stop', 'pause', 'takeover', 'resume'].includes(order.kind)) { input.value = ''; steerScreenTask(task, order); return; }
    queueScreenDirection(task, order.direction);
    const note = document.createElement('p');
    note.className = 'screen-direction-note';
    note.textContent = 'Direction queued: ' + direction;
    form.before(note);
    input.value = '';
    input.focus();
  };
  answer.append(form);
  if (task.shareSession) {
    const revoke = document.createElement('button');
    revoke.type = 'button'; revoke.className = 'secondary-button screen-review-control';
    revoke.textContent = 'Require review for each preview';
    revoke.onclick = () => {
      task.shareSession = false;
      revoke.disabled = true;
      revoke.textContent = 'Future previews require review';
    };
    answer.append(revoke);
  }
}

function pauseForManualControl(task, reason = '', hideAgent = false) {
  if (!task || activeScreenTask !== task) return;
  invalidateScreenRound(task);
  task.paused = true;
  task.shareSession = false;
  cancelScreenExecution(task);
  if (task.waitId) window.fluffy.cancelDesktopWait?.(task.waitId);
  task.busy = false;
  saveScreenTaskCheckpoint(task, 'paused');
  if (task.mcpTaskId) void window.fluffy.updateMcpTask({ taskId: task.mcpTaskId, status: 'waiting_for_approval',
    result: String(reason || 'Desktop task paused for manual control.').slice(0, 8000) }).catch(() => {});
  if (task.captureId) {
    window.fluffy.cancelDesktopAnalysis?.(task.captureId);
    window.fluffy.discardDesktopPreview(task.captureId);
  }
  task.captureId = null;
  const answer = task.answer;
  answer.replaceChildren();
  const note = document.createElement('p');
  note.textContent = (reason ? String(reason) + ' ' : '') + 'Scold has paused at a safe checkpoint. You have control of the computer now. Make your changes, then return to this chat and resume.';
  const resume = document.createElement('button');
  resume.type = 'button';
  resume.className = 'primary-button';
  resume.textContent = 'Return control to Scold';
  resume.onclick = async () => {
    resume.disabled = true;
    task.paused = false;
    task.stopped = false;
    task.sessionSteps = 0;
    task.waitAttempts = 0;
    if (task.currentAction) {
      task.progress.push('The previous action batch may have partially completed. Inspect the current display before deciding whether to repeat anything.');
      task.currentAction = '';
    } else {
      task.progress.push('The user took manual control. Reinspect the current display before continuing.');
    }
    task.away = 'While the person had control'; task.next = null;
    saveScreenTaskCheckpoint(task, 'ready');
    await previewScreenRound(task);
  };
  task.resume = () => resume.click();
  answer.append(note, resume);
  setAgentMood('paused', 'You have control');
  persistAgentThread();
  if (hideAgent) window.fluffy.hideAgentForTakeover();
}

function showScreenGuide(answer, capture, actions) {
  const clicks = actions.map((action, index) => ({ action, index })).filter(item => ['click', 'double_click', 'right_click', 'drag'].includes(item.action.type) && Number.isFinite(item.action.x) && Number.isFinite(item.action.y));
  if (!clicks.length || !capture.width || !capture.height) return;
  const guide = document.createElement('div');
  guide.className = 'screen-guide';
  const image = document.createElement('img');
  image.src = capture.image;
  image.alt = `Selected window with proposed click locations for ${capture.name}`;
  guide.append(image);
  for (const { action, index } of clicks) {
    const marker = document.createElement('span');
    marker.className = 'screen-guide-marker';
    marker.textContent = String(index + 1);
    marker.title = describeScreenAction(action);
    marker.style.left = `${Math.max(0, Math.min(100, action.x / capture.width * 100))}%`;
    marker.style.top = `${Math.max(0, Math.min(100, action.y / capture.height * 100))}%`;
    guide.append(marker);
    if (action.type === 'drag') {
      const end = document.createElement('span');
      end.className = 'screen-guide-marker'; end.textContent = String(index + 1) + '→';
      end.style.left = Math.max(0, Math.min(100, action.toX / capture.width * 100)) + '%';
      end.style.top = Math.max(0, Math.min(100, action.toY / capture.height * 100)) + '%';
      guide.append(end);
    }
  }
  answer.append(guide);
}

// The technical record stays available without covering the answer.
function taskSteps(task) {
  const details = document.createElement('details'), heading = document.createElement('summary'), list = document.createElement('ol');
  heading.textContent = 'Task steps'; list.className = 'screen-action-list';
  for (const step of task.progress) list.append(Object.assign(document.createElement('li'), { textContent: step }));
  details.append(heading, list);
  return details;
}

function finishScreenTask(task, message, mood = 'idle') {
  invalidateScreenRound(task);
  if (task.waitId) window.fluffy.cancelDesktopWait?.(task.waitId);
  if (task.captureId) window.fluffy.discardDesktopPreview(task.captureId);
  task.captureId = null;
  if (activeScreenTask === task) activeScreenTask = null;
  task.answer.textContent = message;
  const status = task.stopped ? 'paused' : task.mode === 'plan' ? 'planned' : mood === 'happy' ? 'completed' : 'failed';
  if (task.mcpTaskId) void window.fluffy.updateMcpTask({ taskId: task.mcpTaskId, status,
    result: String(message || status).slice(0, 8000) }).catch(() => {});
  if (task.taskId) window.fluffy.agentState?.('save', 'taskMetrics', { id: task.taskId, kind: 'desktop', status,
    elapsedMs: Date.now() - (task.startedAt || Date.now()), firstActionMs: task.firstActionMs, retries: (task.frameRetries || 0) + (task.recoveryAttempts || 0) }).catch(() => {});
  if (task.stopped || mood === 'sad') saveScreenTaskCheckpoint(task, task.stopped ? 'paused' : 'failed');
  else clearScreenTaskCheckpoint(task.spaceId || activeSpaceId || 'personal');
  if (task.progress.length) {
    task.answer.append(taskSteps(task));
  }
  if (task.timings?.rounds) {
    const details = document.createElement('details');
    const heading = document.createElement('summary');
    heading.textContent = 'Task timing';
    const metrics = document.createElement('p');
    const t = task.timings;
    metrics.textContent = `${t.rounds} preview(s) / capture ${(t.captureMs / 1000).toFixed(1)}s / analysis ${(t.analysisMs / 1000).toFixed(1)}s / actions ${(t.actionMs / 1000).toFixed(1)}s. Excludes time waiting for your review.`;
    details.append(heading, metrics);
    task.answer.append(details);
  }
  setAgentMood(mood, mood === 'sad' ? 'I got stuck, let’s fix it' : 'Ready when you need me');
  if (typeof voiceConversationActive === 'function' && voiceConversationActive()) speakAgentReply(message, true);
  persistAgentThread();
}

async function resumeScreenOnTarget(task, selection) {
  if (!task || !selection || (activeScreenTask && activeScreenTask !== task)) return;
  const fullDesktop = selection.startsWith('screen:');
  Object.assign(task, { fullDesktop, displayId: fullDesktop ? selection.slice(7) : null,
    sourceId: fullDesktop ? null : selection, backgroundControl: !fullDesktop && $('#background-window-control')?.checked !== false,
    strictBackground: !fullDesktop && $('#background-window-control')?.checked !== false && $('#strict-background-control')?.checked !== false,
    paused: false, stopped: false, shareSession: false, lastSignature: null, lastImage: null, unchanged: false,
    elements: [], next: null, acted: false, expected: null, resume: null,
    currentAction: '', nextApp: '', sessionSteps: 0, captureId: null });
  activeScreenTask = task;
  saveScreenTaskCheckpoint(task, 'ready');
  await previewScreenRound(task);
}
async function handoffScreenTask(task, nextApp, summary, context = '') {
  if ((task.handoffs || 0) >= 8) return pauseForManualControl(task, 'The task reached its window handoff limit. Review progress before continuing.', false);
  invalidateScreenRound(task);
  task.handoffs = (task.handoffs || 0) + 1;
  task.nextApp = String(nextApp || '').slice(0,100);
  if (typeof context === 'string' && context.trim()) task.handoffContext = [task.handoffContext, context.slice(0,4000)].filter(Boolean).join('\n').slice(-6000);
  task.progress.push('Window handoff to ' + task.nextApp + ': ' + String(summary || '').slice(0,400));
  task.paused = true; task.shareSession = false;
  saveScreenTaskCheckpoint(task, 'handoff');
  await startDesktopRoute(task.text, task.answer, task.mode, summary,
    { targetApp: task.nextApp, knownTarget: task.context?.windowFor(task.nextApp) || '', resumeTask: task, mcpTaskId: task.mcpTaskId || '' });
}
async function analyzeScreenTask(text, body, answer, mode, observations = [], handoffContext = '', mcpTaskId = '') {
  if (activeScreenTask) {
    answer.textContent = 'A window task is already in progress. Finish or stop it first.';
    return;
  }
  const selection = $('#screen-window-select')?.value || '';
  if (!selection) {
    answer.textContent = 'Choose a display or app window in the screen-control panel, then send the task again.';
    return;
  }
  const fullDesktop = selection.startsWith('screen:');
  const task = {
    text, body, answer, mode, fullDesktop, handoffContext, mcpTaskId: String(mcpTaskId || '').slice(0, 100),
    backgroundControl: !fullDesktop && $('#background-window-control')?.checked !== false,
    strictBackground: !fullDesktop && $('#background-window-control')?.checked !== false && $('#strict-background-control')?.checked !== false,
    displayId: fullDesktop ? selection.slice('screen:'.length) : null,
    sourceId: fullDesktop ? null : selection,
    progress: (Array.isArray(observations) ? observations : []).slice(-20).map(x => 'Prior tool result: ' + String(x).slice(0,550)), captureId: null, stopped: false, pendingDirections: [],
    sessionSteps: 0, currentAction: '', spaceId: activeSpaceId || 'personal'
  };
  saveScreenTaskCheckpoint(task, 'ready');
  activeScreenTask = task;
  if (task.mcpTaskId) void window.fluffy.updateMcpTask({ taskId: task.mcpTaskId, status: 'observing',
    result: 'Capturing the selected app or display locally. Scold will ask before sharing a preview.' }).catch(() => {});
  await previewScreenRound(task);
}

// Runs the first steps of a plan while the model still writes the rest. Only named, harmless steps of a
// task in Act mode start this way, one after another, and each is checked against the window first.
function startEarlySteps(task, capture, roundSequence, directions) {
  if (task.mode !== 'act' || task.fullDesktop || task.strictBackground || task.moving || task.unchanged || task.recoveryAttempts || directions.length || !window.fluffy.onDesktopActionReady) return null;
  const early = { actions: [], done: 0, error: null };
  let open = true, chain = Promise.resolve();
  const unsubscribe = window.fluffy.onDesktopActionReady(item => {
    if (!open || item?.captureId !== capture.captureId || !isCurrentScreenRound(task, roundSequence)) return;
    const start = JSON.stringify([...early.actions, item.action]).slice(0, -1);
    if (requiresHumanReview({ summary: item.summary, actions: [item.action] }, capture, 'act') || (task.steps || []).some(step => step.action.startsWith(start))) { open = false; return; }
    early.actions.push(item.action);
    chain = chain.then(async () => {
      if (early.error || task.opened || task.stopped || task.paused || task.pendingDirections.length || !isCurrentScreenRound(task, roundSequence)) return;
      try {
        if (item.summary) setAgentMood('working', item.summary.slice(0, 80));
        early.done += await executeInterruptibleScreenActions(task, { captureId: capture.captureId, fullDesktop: false, backgroundControl: task.backgroundControl, strictBackground: false,
          displayId: task.displayId, sourceId: capture.sourceId, width: capture.width, height: capture.height, stream: true }, [item.action]);
      } catch (error) { early.error = error; window.fluffy.cancelDesktopAnalysis?.(capture.captureId); }
    });
  });
  task.opened = '';
  early.finish = async () => { open = false; unsubscribe?.(); await chain; };
  return early;
}

async function previewScreenRound(task) {
  if (!task || task.paused || activeScreenTask !== task) return;
  if (task.stopped) return finishScreenTask(task, 'Task stopped.');
  if (task.sessionSteps >= 32) return pauseForManualControl(task, 'This task reached a 32-step execution checkpoint. Your progress is saved; continue from a fresh display preview when ready.');
  const roundSequence = task.roundSequence = (Number(task.roundSequence) || 0) + 1;
  saveScreenTaskCheckpoint(task, 'capturing');
  try {
    setAgentMood('analyzing', task.fullDesktop ? 'Capturing the full screen…' : 'Capturing the selected app window…');
    const capture = task.fullDesktop
      ? await window.fluffy.captureDesktopScreen(task.displayId, { afterAction: task.acted === true })
      : await window.fluffy.captureDesktopWindow(task.sourceId, { afterAction: task.acted === true });
    if (!isCurrentScreenRound(task, roundSequence)) {
      window.fluffy.discardDesktopPreview(capture.captureId);
      if (task.captureId === capture.captureId) task.captureId = null;
      return;
    }
    task.timings ||= { rounds: 0, captureMs: 0, analysisMs: 0, actionMs: 0 };
    task.timings.rounds++;
    task.timings.captureMs += Number(capture.timings?.captureMs) || 0;
    task.captureId = capture.captureId;
    const signature = await globalThis.ScoldFrames?.previewSignature(capture.image);
    if (!isCurrentScreenRound(task, roundSequence)) {
      window.fluffy.discardDesktopPreview(capture.captureId);
      if (task.captureId === capture.captureId) task.captureId = null;
      return;
    }
    const difference = globalThis.ScoldFrames?.frameDifference(task.lastSignature, signature);
    task.unchanged = difference != null ? difference < UNCHANGED_PREVIEW : !!task.lastImage && task.lastImage === capture.image;
    // What is different now, in words. It guides the next step and may make another model call unnecessary.
    const news = task.acted || task.away ? globalThis.ScoldAwareness?.describeChanges(task.elements, capture.elements, { opened: capture.opened }) : null;
    const before = task.elements, ahead = task.acted && !task.away ? task.next : null;
    if (news?.any && task.away) task.progress.push(task.away + ': ' + news.summary.slice(0, 500));
    task.elements = capture.elements || []; task.next = null; task.away = '';
    task.context ||= globalThis.ScoldTaskContext?.create();
    task.context?.visit(capture.name, task.sourceId || '');
    if (task.expected) {
      const outcome = globalThis.ScoldDecisionGuard?.checkExpectation(task.expected.text, task.expected.before, capture.elements);
      if (outcome === 'met') task.progress.push('Confirmed: "' + task.expected.text + '" is now visible.');
      else if (outcome === 'missing' && !task.unchanged) task.progress.push('Expected "' + task.expected.text + '" but it is not among the current labels. Check the image before the next step.');
      task.expected = null;
    }
    // A small change can be too faint for the picture and still show in the controls or their state.
    if (task.unchanged && (news?.any || task.outcomes?.at(-1)?.outcome === 'confirmed')) task.unchanged = false;
    if (task.unchanged) task.progress.push(globalThis.ScoldDiagnosis?.missed(task.lastActions, task.outcomes) || 'The previous action produced no visible screen change. Choose a different approach and inspect the current image.');
    else {
      task.lastImage = null;
      // Only a step that ran counts as progress. A window that changes by itself must not restart the limits.
      if (task.acted) { task.recoveryAttempts = 0; task.frameRetries = 0; }
    }
    task.acted = false;
    if (task.stopped) return finishScreenTask(task, 'Task stopped.');
    if (task.progress.length) window.fluffy.showAgentWindow();
    const answer = task.answer;
    answer.replaceChildren();
    if (task.progress.length) {
      answer.append(taskSteps(task));
    }
    const notice = document.createElement('p');
    const localActions = parseLocalScreenCommand(task.text, lastLocalScreenAction?.sourceId === task.sourceId ? lastLocalScreenAction.actions : null);
    const targetLabel = task.fullDesktop ? 'the full screen on the selected display' : 'the selected app window';
    notice.textContent = localActions
      ? `Local command for “${capture.name}”. This preview stays on your PC.`
      : `Review ${targetLabel} “${capture.name}”. Sharing sends this image to ${capture.provider} for the next step.`;
    const image = document.createElement('img');
    image.className = 'screen-preview-image';
    image.src = capture.image;
    image.alt = `Preview of ${capture.name}`;
    const controls = document.createElement('div');
    controls.className = 'screen-preview-controls';
    const share = document.createElement('button');
    share.className = 'primary-button';
    share.textContent = localActions ? (task.mode === 'plan' ? 'Show local plan' : 'Run local command') : 'Share preview and continue';
    const stop = document.createElement('button');
    stop.className = 'secondary-button';
    stop.textContent = 'Stop task';
    const takeover = document.createElement('button');
    takeover.className = 'secondary-button';
    takeover.type = 'button';
    takeover.textContent = 'Take control';
    takeover.onclick = () => pauseForManualControl(task, '', true);
    controls.append(share, stop, takeover);
    let sessionConsent = null;
    if (!localActions && !task.shareSession) {
      const label = document.createElement('label');
      sessionConsent = document.createElement('input');
      sessionConsent.type = 'checkbox';
      label.append(sessionConsent, document.createTextNode(' Share fresh previews of this same target for this task'));
      controls.append(label);
    }
    if (!localActions && task.shareSession) notice.textContent =
      'Sharing fresh previews of ' + capture.name + ' for this task with ' + capture.provider + '.';
    if (task.mode === 'act') {
      task.shareSession = true;
      notice.textContent = 'Working in ' + capture.name + '. Stop or redirect the task at any time.';
      answer.append(notice);
    } else answer.append(notice, image, controls);
    if (task.mcpTaskId && !localActions) void window.fluffy.updateMcpTask({ taskId: task.mcpTaskId,
      status: 'waiting_for_approval', result: 'Preview ready; Scold is waiting for permission to share it with the configured provider.' }).catch(() => {});
    if (capture.elements?.length && !localActions && task.mode !== 'act') {
      const labels = document.createElement('details');
      const heading = document.createElement('summary'); heading.textContent = 'Accessibility labels included with preview';
      const content = document.createElement('pre'); content.textContent = capture.elements.map(item => `${item.id}: ${item.role} · ${item.name}`).join('\n');
      labels.append(heading, content); answer.append(labels);
    }
    addScreenSteeringControls(answer, task);
    stop.onclick = () => {
      task.stopped = true;
      finishScreenTask(task, 'Task stopped. The current preview was discarded.');
    };
    share.onclick = async () => {
      if (!isCurrentScreenRound(task, roundSequence)) return;
      if (task.mcpTaskId) void window.fluffy.updateMcpTask({ taskId: task.mcpTaskId,
        status: 'planning', result: 'The selected preview was approved. Scold is analyzing the current app state.' }).catch(() => {});
      if (localActions) {
        if (task.mode === 'plan') return finishScreenTask(task, `Planned ${localActions.map(describeScreenAction).join(', ')}. No action was run.`);
        share.disabled = true;
        stop.disabled = true;
        task.busy = true;
        try {
          task.captureId = null;
          const completed = await executeInterruptibleScreenActions(task, {
            captureId: capture.captureId, fullDesktop: task.fullDesktop, backgroundControl: task.backgroundControl, displayId: task.displayId, strictBackground: task.strictBackground,
            sourceId: capture.sourceId, width: capture.width, height: capture.height
          }, localActions);
          if (!isCurrentScreenRound(task, roundSequence)) return;
          window.fluffy.discardDesktopPreview(capture.captureId);
          if (task.stopped) return finishScreenTask(task, 'Task stopped. Completed actions were recorded.');
          if (task.pendingDirections.length) {
            task.text = task.pendingDirections.splice(0).join('\n');
            task.busy = false;
            return previewScreenRound(task);
          }
          if (completed !== localActions.length) return finishScreenTask(task, 'Task stopped before all actions ran.');
          lastLocalScreenAction = { sourceId: task.sourceId, actions: localActions };
          finishScreenTask(task, 'Local command completed.', 'happy');
        } catch (error) {
          if (!isCurrentScreenRound(task, roundSequence)) return;
          finishScreenTask(task, error.message || 'The local command could not run.', 'sad');
        } finally { task.busy = false; }
        return;
      }
      share.disabled = true;
      if (sessionConsent?.checked) task.shareSession = true;
      task.busy = true;
      share.textContent = 'Analyzing…';
      stop.onclick = () => { task.stopped = true; cancelScreenExecution(task); window.fluffy.cancelDesktopAnalysis?.(capture.captureId); stop.disabled = true; stop.textContent = 'Stopping…'; };
      setAgentMood('analyzing', 'Looking at the selected app…');
      if (task.shareSession) addScreenSteeringControls(answer, task);
      let early = null;
      try {
        const directions = task.pendingDirections.slice(0, 8);
        // The follow-up that the last plan announced is on screen, so it needs no new look by the model.
        const follow = !directions.length && ahead && task.mode === 'act' && !task.strictBackground && !task.unchanged ? globalThis.ScoldAwareness?.readAhead(ahead, capture.elements || [], news, {
          risky: (element, action) => !!globalThis.DesktopSafety?.inspectDesktopActions?.([{ type: action.type, elementId: element.id, expectedName: element.name, text: action.text }], capture.elements).length
        }) : null;
        if (!follow) early = startEarlySteps(task, capture, roundSequence, directions);
        const result = follow ? { output: JSON.stringify(follow), sourceId: capture.sourceId, width: capture.width, height: capture.height, timings: {} } : await window.fluffy.analyzeDesktopWindow({
          stream: !!early, changes: news?.summary || '', memory: task.context?.describe() || '', before, unconfirmed: task.unconfirmed || [],
          captureId: capture.captureId, taskId: task.taskId, taskMode: task.mode, prompt: task.text, progress: task.progress, handoffContext: task.handoffContext || '',
          directions, backgroundControl: task.backgroundControl, strictBackground: task.strictBackground,
          moving: task.moving === true,
          recovery: !!task.unchanged || !!task.recoveryAttempts || directions.length > 0,
          workspaceContext: typeof getActiveSpaceContext === 'function' ? getActiveSpaceContext() : ''
        });
        if (!isCurrentScreenRound(task, roundSequence)) {
          window.fluffy.discardDesktopPreview(capture.captureId);
          if (task.captureId === capture.captureId) task.captureId = null;
          return;
        }
        task.timings.analysisMs += Number(result.timings?.analysisMs) || 0;
        await early?.finish();
        if (!isCurrentScreenRound(task, roundSequence)) return;
        if (early?.error) return await recoverScreenAction(task, early.error);
        if (directions.length) task.text += '\nUser direction: ' + directions.join('\n');
        task.pendingDirections.splice(0, directions.length);
        task.captureId = null;
        task.busy = false;
        if (task.stopped) return finishScreenTask(task, 'Task stopped before running further steps.');
        if (task.pendingDirections.length) {
          task.progress.push('The previous plan was discarded because the user redirected the task.');
          task.busy = false;
          return previewScreenRound(task);
        }
        const plan = readScreenPlan(result.output, capture, task.backgroundControl);
        const actionSignature = JSON.stringify(plan.actions);
        const ran = early?.done || 0;
        task.context?.learn(plan);
        if (ran) {
          task.acted = true; task.waitAttempts = 0; task.lastActions = early.actions.slice(0, ran);
          // A second thought may replace the plan. What ran already stays recorded, and the rest is decided afresh.
          const same = plan.status === 'continue' && JSON.stringify(plan.actions.slice(0, ran)) === JSON.stringify(early.actions.slice(0, ran));
          const surprise = task.opened && !(plan.expect && globalThis.ScoldAwareness?.bareLabel(plan.expect) && task.opened.toLowerCase().includes(ScoldAwareness.bareLabel(plan.expect)));
          if (!same || surprise && plan.actions.length > ran) {
            task.progress.push(surprise ? 'A window opened: ' + task.opened + '. The remaining steps were not run.' : 'The rest of the plan was dropped after ' + ran + ' step(s). Decide from the current screen.');
            if (plan.status !== 'needs_user') return previewScreenRound(task);
          }
        }
        if (!ran && task.unchanged && plan.actions.length && actionSignature === task.lastActionSignature) {
          if ((task.recoveryAttempts || 0) >= 2) return pauseForManualControl(task, 'The screen did not change after repeated attempts. Review the current app before continuing.', false);
          task.recoveryAttempts = (task.recoveryAttempts || 0) + 1;
          task.progress.push('Skipped a repeated action on an unchanged screen. Replan with a different visible target.');
          return previewScreenRound(task);
        }
        // Going in circles on a changing screen, such as opening and closing the same dialog.
        if (!ran && plan.actions.length && globalThis.ScoldFrames && globalThis.ScoldDecisionGuard?.isLoop(task.steps, signature, actionSignature,
          ScoldFrames.frameDifference, UNCHANGED_PREVIEW * 8)) {
          if ((task.loopWarnings || 0) >= 2) return pauseForManualControl(task, 'Scold kept returning to the same screen. Review the current app before continuing.', false);
          task.loopWarnings = (task.loopWarnings || 0) + 1;
          task.progress.push('Skipped an action already tried twice on this same screen. Use a different approach.');
          return previewScreenRound(task);
        }
        answer.replaceChildren();
        const summary = document.createElement('p');
        summary.textContent = String(plan.summary || 'Here is the next step.');
        answer.append(summary);
        if (plan.status === 'handoff') return handoffScreenTask(task, plan.nextApp, summary.textContent, plan.handoffContext);
        if (plan.status === 'done' && plan.evidence) task.progress.push('Checked: ' + String(plan.evidence).slice(0, 600));
        if (plan.status === 'done') return finishScreenTask(task, summary.textContent, 'happy');
        if (plan.status === 'wait') {
          if (task.mode === 'plan') return finishScreenTask(task, summary.textContent + ' The app is still processing.');
          const delay = globalThis.ScoldDesktopWait.desktopWaitDelay(task.waitAttempts || 0);
          if (!delay) return pauseForManualControl(task, 'The app is still loading after several checks. Inspect it before resuming.', false);
          task.waitAttempts = (task.waitAttempts || 0) + 1;
          task.progress.push('Waiting for a fresh view: ' + summary.textContent.slice(0,300));
          task.busy = true;
          saveScreenTaskCheckpoint(task, 'ready');
          addScreenSteeringControls(answer, task);
          const stopWait = document.createElement('button');
          stopWait.type = 'button'; stopWait.textContent = 'Stop task';
          stopWait.onclick = () => {
            task.stopped = true;
            if (task.waitId) window.fluffy.cancelDesktopWait?.(task.waitId);
            stopWait.disabled = true;
            stopWait.textContent = 'Stopping…';
          };
          answer.append(stopWait);
          const waitId = globalThis.crypto?.randomUUID?.() || String(Date.now()) + Math.random();
          task.waitId = waitId;
          let waitStatus;
          if (typeof window.fluffy.waitForDesktopChange === 'function') {
            const result = await window.fluffy.waitForDesktopChange({ captureId: capture.captureId, waitId, timeoutMs: delay });
            waitStatus = result?.status;
          } else {
            waitStatus = await globalThis.ScoldDesktopWait.waitForDesktopRefresh(task, delay) ? 'timeout' : 'cancelled';
          }
          if (!isCurrentScreenRound(task, roundSequence)) return;
          if (task.waitId === waitId) task.waitId = '';
          if (task.stopped) return finishScreenTask(task, 'Task stopped. Previous progress was kept.');
          if (waitStatus === 'unavailable') return pauseForManualControl(task,
            'The selected app or display is no longer available. Choose it again before continuing.', false);
          if (waitStatus === 'cancelled' && task.pendingDirections.length) task.waitAttempts = 0;
          task.busy = false;
          return previewScreenRound(task);
        }
        if (plan.status === 'needs_user' || requiresHumanReview(plan, capture, task.mode)) {
          task.progress.push('Human action required: ' + summary.textContent);
          return pauseForManualControl(task, 'Scold stopped before a potentially sensitive action. Review and complete the action yourself if appropriate. ' + summary.textContent);
        }
        if (!plan.actions.length) return finishScreenTask(task, summary.textContent, 'sad');
        const list = document.createElement('ol');
        list.className = 'screen-action-list';
        for (const action of plan.actions) {
          const item = document.createElement('li');
          item.textContent = describeScreenAction(action);
          if (action.type === 'type') {
            const text = document.createElement('pre'); text.className = 'screen-typed-text';
            text.textContent = action.text; item.append(text);
          }
          list.append(item);
        }
        answer.append(list);
        showScreenGuide(answer, capture, plan.actions);
        if (task.mode === 'plan') {
          const note = document.createElement('p');
          note.textContent = 'Plan only was selected. No actions were run.';
          answer.append(note);
          if (task.mcpTaskId) void window.fluffy.updateMcpTask({ taskId: task.mcpTaskId, status: 'planned',
            result: summary.textContent.slice(0, 8000) }).catch(() => {});
          clearScreenTaskCheckpoint(task.spaceId || activeSpaceId || 'personal');
          activeScreenTask = null;
          setAgentMood('happy', 'Guide ready');
          persistAgentThread();
          return;
        }
        const takeoverAfterPlan = document.createElement('button');
        takeoverAfterPlan.type = 'button';
        takeoverAfterPlan.className = 'secondary-button';
        takeoverAfterPlan.textContent = 'Take control';
        takeoverAfterPlan.onclick = () => pauseForManualControl(task, '', true);
        answer.append(takeoverAfterPlan);
        addScreenSteeringControls(answer, task);
        const run = async () => {
          if (!isCurrentScreenRound(task, roundSequence) || task.paused) return;
          if (task.pendingDirections.length) {
            task.progress.push('The previous plan was discarded because the user redirected the task.');
            return previewScreenRound(task);
          }
          if (task.stopped) return finishScreenTask(task, 'Task stopped.');
          task.busy = true;
          answer.textContent = 'Running the proposed steps…';
          task.lastImage = capture.image;
          task.lastSignature = signature;
          task.lastActionSignature = actionSignature;
          task.lastActions = plan.actions;
          task.next = plan.next && typeof plan.next === 'object' ? plan.next : null;
          task.steps = [...(task.steps || []), { signature, action: actionSignature }].slice(-12);
          task.expected = typeof plan.expect === 'string' && plan.expect.trim() ? { text: plan.expect.trim().slice(0, 80), before: capture.elements } : null;
          const stopRunning = document.createElement('button');
          stopRunning.type = 'button'; stopRunning.textContent = 'Stop after this step';
          stopRunning.onclick = () => { task.stopped = true; cancelScreenExecution(task); stopRunning.disabled = true; stopRunning.textContent = 'Stopping…'; };
          answer.append(stopRunning);
          addScreenSteeringControls(answer, task);
          setAgentMood('working', task.fullDesktop ? 'Working across the full screen…' : 'Working in the selected app…');
          const actionStarted = performance.now();
          try {
            const completed = await executeInterruptibleScreenActions(task, {
              captureId: capture.captureId, fullDesktop: task.fullDesktop, backgroundControl: task.backgroundControl, strictBackground: task.strictBackground, displayId: task.displayId,
              sourceId: result.sourceId, width: result.width, height: result.height, expect: globalThis.ScoldAwareness?.bareLabel(task.expected?.text) || ''
            }, plan.actions.slice(ran)) + ran;
            if (!isCurrentScreenRound(task, roundSequence)) return;
            if (completed > 0) { task.waitAttempts = 0; task.acted = true; }
            if (task.stopped) return finishScreenTask(task, 'Task stopped. Completed actions were recorded.');
            if (completed < plan.actions.length || task.pendingDirections.length) {
              task.progress.push('Remaining actions were discarded after a new direction.');
              task.busy = false;
              return previewScreenRound(task);
            }
          } catch (error) {
            if (!isCurrentScreenRound(task, roundSequence)) return;
            return recoverScreenAction(task, error);
          } finally {
            task.timings.actionMs += Math.round(performance.now() - actionStarted);
          }
          if (result.direct) {
            task.busy = false;
            return finishScreenTask(task, result.direct, 'happy');
          }
          task.progress.push(summary.textContent);
          task.context?.did(summary.textContent);
          if (typeof voiceProgress === 'function') voiceProgress(summary.textContent);
          task.currentAction = '';
          task.busy = false;
          saveScreenTaskCheckpoint(task, 'ready');
          await previewScreenRound(task);
        };
        if (task.mode === 'act') await run();
        else {
          if (task.mcpTaskId) void window.fluffy.updateMcpTask({ taskId: task.mcpTaskId, status: 'waiting_for_approval',
            result: summary.textContent.slice(0, 8000) }).catch(() => {});
          const runButton = document.createElement('button');
          runButton.className = 'primary-button';
          runButton.textContent = 'Run these steps';
          const stopButton = document.createElement('button');
          stopButton.className = 'secondary-button';
          stopButton.textContent = 'Stop task';
          runButton.onclick = async () => {
            runButton.disabled = true;
            stopButton.disabled = true;
            if (task.mcpTaskId) void window.fluffy.updateMcpTask({ taskId: task.mcpTaskId, status: 'executing',
              result: summary.textContent.slice(0, 8000) }).catch(() => {});
            try { await run(); } catch (error) { pauseForManualControl(task, 'The desktop action batch failed: ' + (error.message || 'unknown error') + '. Check the current display before continuing.', false); setAgentMood('sad', 'Needs attention'); }
          };
          stopButton.onclick = () => { task.stopped = true; finishScreenTask(task, 'Task stopped before running the proposed steps.'); };
          answer.append(runButton, stopButton);
        }
      } catch (error) {
        await early?.finish();
        if (!isCurrentScreenRound(task, roundSequence)) return;
        if (early?.done) task.acted = true;
        task.busy = false;
        task.captureId = null;
        // A step that was already running failed, or the plan broke off after one ran. Look again instead of giving up.
        if (!task.stopped && !task.paused && (early?.error || early?.done && !task.pendingDirections.length && !isTransientProviderError(error))) {
          try { return await recoverScreenAction(task, early.error || new Error('The rest of the plan did not arrive.')); } catch (failure) { error = failure; }
        }
        if (task.stopped) return finishScreenTask(task, 'Task stopped. Previous progress was kept.');
        if (task.pendingDirections.length && !task.currentAction) {
          task.progress.push('The previous analysis was discarded after the user redirected the task.');
          return previewScreenRound(task);
        }
        if (!task.currentAction && /selected window changed during analysis/i.test(error.message || '') && noteMovingWindow(task)) return previewScreenRound(task);
        if (!task.currentAction && isTransientProviderError(error)) {
          pauseForProviderRetry(task, error);
        } else {
          pauseForManualControl(task, 'Desktop analysis or execution paused: ' + (error.message || 'unknown error') + ' Check the current display and provider settings before resuming.', false);
          setAgentMood('sad', 'Needs attention');
        }
      }
    };
    if (task.mode === 'act' || (task.shareSession && !localActions)) setTimeout(() => {
      if (isCurrentScreenRound(task, roundSequence) && !task.stopped && !task.paused && task.shareSession) share.click();
    }, 0);
    task.body.scrollTop = task.body.scrollHeight;
    persistAgentThread();
  } catch (error) {
    if (!isCurrentScreenRound(task, roundSequence)) return;
    pauseForManualControl(task, 'The desktop preview could not be captured: ' + (error.message || 'unknown error') + ' Refresh the display list or check Windows screen permissions, then resume.', false);
    setAgentMood('sad', 'Needs attention');
  }
}
