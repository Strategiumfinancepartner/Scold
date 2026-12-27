'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const asar = require('@electron/asar');

const root = path.resolve(__dirname, '..');
const selectedOutput = process.argv.find(arg => arg.startsWith('--output='))?.slice('--output='.length);
const output = selectedOutput ? path.resolve(root, selectedOutput) : path.join(root, 'dist');
const unpacked = path.join(output, 'win-unpacked');
const resources = path.join(unpacked, 'resources');
const installer = path.join(output, 'Scold-Setup.exe');
const archive = path.join(resources, 'app.asar');
const requiredFiles = [
  path.join(unpacked, 'Fluffy Scold.exe'),
  archive,
  path.join(resources, 'FluffyDesktop.exe'),
  path.join(resources, 'FluffyVoice.exe'),
  path.join(resources, 'FluffyOffice.exe'),
  path.join(resources, 'FluffyGuard.exe'),
  path.join(resources, 'FluffyCare.exe'),
  path.join(resources, 'FluffyWatch.exe')
];
for (const file of [installer, ...requiredFiles]) {
  if (!fs.existsSync(file) || !fs.statSync(file).size) throw new Error('Windows package is missing a required file: ' + path.relative(root, file));
}
const entries = new Set(asar.listPackage(archive).map(item => item.replace(/\\/g, '/').replace(/^\//, '')));
const bundledApplicationFiles = [
  'main.js', 'desktop-workflow-ui.js', 'plan-validation.js', 'meeting-candidates.js',
  'meeting-calendar.js', 'meeting-monitor.js', 'workspace.js', 'decision-policy.js', 'recovery-policy.js',
  'desktop.js', 'desktop-actions.js', 'desktop-context.js', 'desktop-workflow.js', 'desktop-wait.js', 'desktop-decision.js',
  'window-preview.js', 'onboarding.js', 'welcome.js', 'first-run.js', 'quick-actions.js', 'virtual-machines.js', 'pc-control.js', 'windows-link.js', 'windows-link-ui.js', 'desktop-instructions.js', 'quick-commands-ui.js', 'planner.js', 'provider-keys.js', 'chat-store.js', 'task-state-machine.js',
  'screen-agent.js', 'quality-metrics.js', 'agent-state.js', 'agent-tools.js', 'agent-tools-panel.js', 'index.html'
  , 'spreadsheet-formulas.js', 'artifacts.js', 'artifact-ui.js', 'outcome-evidence.js',
  'memory-policy.js', 'skill-inputs.js', 'skill-revisions.js', 'skill-discovery.js',
  'action-risk.js', 'decision-guard.js', 'desktop-direct.js', 'model-tuning.js', 'model-switching.js', 'planner-instructions.js', 'plan-quality.js', 'input-guard.js', 'scold-guard.js', 'guard-rules.js', 'guard-settings.js', 'guard-alert-window.js', 'guard-alert-preload.js', 'guard-alert.js', 'guard-alert.html', 'guard-alert.css', 'window-inspection.js', 'terminal-safety.js', 'voice-turns.js', 'voice-segments.js', 'voice-worklet.js', 'voice-test.js', 'voice-ui.js', 'layout-ui.js', 'barge-in.js', 'realtime-voice.js', 'setup-check.js',
  'meeting-notes.js', 'meeting-notes-ui.js', 'meeting-assistant.js', 'meeting-assistant-ui.js', 'meeting-brain.js', 'meeting-join.js', 'meeting-page.js', 'meeting-service.js', 'meeting-window.js',
  'report-answer.js', 'task-handoff.js'
];
for (const entry of bundledApplicationFiles) {
  if (!entries.has(entry)) throw new Error('Windows package is missing an application file: ' + entry);
  if (!asar.extractFile(archive, entry).equals(fs.readFileSync(path.join(root, entry))))
    throw new Error('Windows package contains a stale or damaged application file: ' + entry);
}
const digest = crypto.createHash('sha256').update(fs.readFileSync(installer)).digest('hex').toUpperCase();
console.log(JSON.stringify({
  passed: true,
  installer: path.relative(root, installer),
  installerBytes: fs.statSync(installer).size,
  sha256: digest,
  bundledApplicationFiles,
  nativeResources: ['FluffyDesktop.exe', 'FluffyVoice.exe', 'FluffyOffice.exe', 'FluffyGuard.exe', 'FluffyWatch.exe', 'FluffyCare.exe']
}, null, 2));
