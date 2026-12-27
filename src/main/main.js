const { app, Notification, BrowserWindow, globalShortcut, ipcMain, safeStorage, shell, Tray, nativeImage, screen, session, dialog, desktopCapturer } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
// Windows shows notices from an installed app only under the ID of its Start menu shortcut. Store packages bring their own.
if (process.platform === 'win32' && app.isPackaged && !process.windowsStore) app.setAppUserModelId('io.github.realahmad07.fluffyscold');
const smokeProfileArgument = process.argv.find(arg => arg.startsWith('--scold-smoke-profile='))?.slice('--scold-smoke-profile='.length);
const mcpSmokeProfileArgument = process.argv.find(arg => arg.startsWith('--scold-mcp-smoke-profile='))?.slice('--scold-mcp-smoke-profile='.length);
const smokePhaseArgument = process.argv.find(arg => arg.startsWith('--scold-smoke-phase='))?.slice('--scold-smoke-phase='.length);
const packagedSmokePhase = smokePhaseArgument && ['first', 'restart'].includes(smokePhaseArgument) ? smokePhaseArgument : '';
if (smokeProfileArgument || smokePhaseArgument) {
  if (!smokeProfileArgument || !packagedSmokePhase || !path.isAbsolute(smokeProfileArgument) ||
      !path.basename(smokeProfileArgument).startsWith('scold-installed-smoke-'))
    throw new Error('Invalid isolated installer smoke profile.');
  app.setPath('userData', path.resolve(smokeProfileArgument));
}
if (mcpSmokeProfileArgument) {
  if (!path.isAbsolute(mcpSmokeProfileArgument) || !path.basename(mcpSmokeProfileArgument).startsWith('scold-mcp-smoke-'))
    throw new Error('Invalid isolated MCP smoke profile.');
  app.setPath('userData', path.resolve(mcpSmokeProfileArgument));
}
if (process.env.SCOLD_APP_USER_DATA) {
  if (!path.isAbsolute(process.env.SCOLD_APP_USER_DATA)) throw new Error('SCOLD_APP_USER_DATA must be an absolute path.');
  app.setPath('userData', path.resolve(process.env.SCOLD_APP_USER_DATA));
}
const { presets, providerConfig } = require('../ai/model-client');
const { stopWindowsVoice, renderSpeech, stopSpeech, listSpeechLanguages } = require('../voice/voice');
const { spawn } = require('node:child_process');
const { createInputGuard } = require('../desktop/input-guard');
const { connectRealtime } = require('../voice/realtime-connect');
const { checkSetup } = require('./setup-check');
const { findLocalModels } = require('../ai/local-models');
const { explainConnection } = require('../ai/connection-diagnosis');
const registerDesktop = require('../desktop/desktop');
const { registerBrowser, resolveBrowserExecutable } = require('./browser');
const { createWindowsLink, launchRequest } = require('./windows-link');
const { registerDocuments, findApp, openInstalledApplication, useEarlyStarts, readDocument, getChosenFolder, warmAppCatalog, searchInstalledApps } = require('./documents');
const { createEarlyActions } = require('../voice/early-actions');
const { keepRoom, stepAside } = require('./window-room');
const { registerArtifacts } = require('../office/artifacts');
const { registerPlanner } = require('../ai/planner');
const { loadBundledPlugins, registerPlugins } = require('./plugin-sdk');
const { registerWorkspace } = require('./workspace');
const { registerOffice } = require('../office/office');
const { sizes, appearanceSettings, readAppearance, updateImage, registerCompanionConfig, dragBounds } = require('./companion-config');
const { ChatStore } = require('./chat-store');
const { ProviderKeys, keyHint } = require('./provider-keys');
const { cleanName, connectFirstKey } = require('./first-run');
const { renameSyncWithRetry } = require('./rename-retry');
const { resetLocalData } = require('./reset-local-data');
const { registerAgentState } = require('./agent-state');
const { createQuickActions } = require('./quick-actions');
const { createVirtualMachines } = require('./virtual-machines');
const { createPcControl } = require('./pc-control');
const { registerMeetingNotes } = require('../meetings/meeting-notes');
const { registerMeetingAssistant } = require('../meetings/meeting-service');
const { registerPcCare } = require('../care/pc-care-service');
const { registerConnectors } = require('./connectors');
const { createCursorOverlay } = require('./cursor-overlay');
const { McpTaskManager } = require('../mcp/mcp-task-manager');
const { registerMcpTaskUpdates } = require('../mcp/mcp-task-ipc');
const { createMcpBridgeServer, resolveMcpEndpoint } = require('../mcp/mcp-bridge');
const { preparePreview, PREVIEW_MAX_WIDTH, PREVIEW_MAX_HEIGHT } = require('./window-preview');
const { captureApprovedMcpWindow } = require('../mcp/mcp-screenshot');
const { isPasswordManager } = require('../desktop/window-inspection');
const { createScoldGuard, KINDS: guardKinds } = require('../care/scold-guard');
const { createAlertWindow } = require('./guard-alert-window');
const { resolveMcpAccessPath, readOrCreateMcpAccess } = require('../mcp/mcp-auth');
const { autoUpdater } = require('electron-updater');

let agentWindow = null;
let companionWindow = null;
let tray = null;
let quitting = false;
let chatStore = null;
function getChatStore() {
  if (!chatStore) chatStore = new ChatStore(dataPath('chats.sqlite'));
  return chatStore;
}
const instance = app.requestSingleInstanceLock();
const dataPath = name => path.join(app.getPath('userData'), name);
const mcpAccess = readOrCreateMcpAccess(resolveMcpAccessPath({ appUserDataDir: app.getPath('userData') }));
const secretPath = provider => dataPath('provider-' + provider + '.bin');
const providerKeys = new ProviderKeys(app.getPath('userData'), safeStorage, presets);
require('../voice/groq-transcription').registerGroqTranscription(providerKeys, () => readSettings());
const agentState = registerAgentState(dataPath('agent-state.json'));
const mcpTasks = new McpTaskManager({
  initialTasks: agentState.data.mcpTasks,
  onChange: tasks => { agentState.data.mcpTasks = tasks; agentState.save(); },
  start: task => {
    if (!agentWindow || agentWindow.isDestroyed()) createAgentWindow();
    const target = agentWindow;
    const dispatch = () => {
      if (!target || target.isDestroyed()) {
        mcpTasks.update({ taskId: task.taskId, status: 'failed', result: 'The Scold agent window closed before the task started.' });
        return;
      }
      target.show(); target.focus();
      target.webContents.send('fluffy:mcp:task-start', task);
    };
    if (target.webContents.isLoading()) target.webContents.once('did-finish-load', dispatch);
    else dispatch();
    return true;
  },
  cancel: taskId => {
    if (agentWindow && !agentWindow.isDestroyed()) agentWindow.webContents.send('fluffy:mcp:task-cancel', { taskId });
  }
});
registerMcpTaskUpdates(ipcMain, { getWindow: () => agentWindow, getTaskManager: () => mcpTasks });
let mcpBridge = null;
const plugins = loadBundledPlugins();
registerPlugins(ipcMain, plugins);
const getConnectorNames = registerConnectors(app.getPath('userData'), url => shell.openExternal(url), {
  getSelections: () => agentState.data.preferences.meetingCalendars || {},
  getPreferences: () => agentState.data.preferences,
  saveSelections: selections => { agentState.data.preferences.meetingCalendars = selections; agentState.save(); }
});
const modelClient = require('../ai/model-client');
modelClient.setModelObserver(metric => agentState.recordMetric(metric));
const configuredProviders = () => Object.keys(presets).filter(id => id !== 'local' && providerKeys.configured(id));
modelClient.setFallbackKeyProvider(provider => providerKeys.read(provider), configuredProviders, provider => providerKeys.readAll(provider), {
  // Holds model names, a fingerprint of the key and a time. Never a key.
  read: () => JSON.parse(fs.readFileSync(dataPath('model-rests.json'), 'utf8')),
  write: value => fs.writeFileSync(dataPath('model-rests.json'), JSON.stringify(value))
});

function readSettings() {
  try {
    const settings = JSON.parse(fs.readFileSync(dataPath('settings.json'), 'utf8'));
    // Gemini 2.5 Flash/Pro reached retirement; move the old bundled default forward.
    if (settings.provider === 'gemini' && ['gemini-2.5-flash', 'gemini-2.5-pro'].includes(settings.model)) {
      settings.model = presets.gemini.model;
      try { writeSettings(settings); } catch {}
    }
    return settings;
  } catch {
    return { provider: 'groq', apiMode: presets.groq.mode, apiBase: presets.groq.base, model: presets.groq.model, personality: 'adaptive', speakReplies: false };
  }
}
function writeSettings(settings) {
  fs.mkdirSync(app.getPath('userData'), { recursive: true });
  const temporary = dataPath('settings.json.tmp');
  fs.writeFileSync(temporary, JSON.stringify(settings, null, 2));
  renameSyncWithRetry(temporary, dataPath('settings.json'));
}
registerMeetingNotes(ipcMain, { readSettings, modelKey });
ipcMain.handle('fluffy:voice:natural', (_event, text, voice) => require('../meetings/meeting-service').naturalSpeech(providerKeys, text, voice));
const meetingAssistant = registerMeetingAssistant(ipcMain, { keys: providerKeys, readSettings, modelKey, agentState, joinTarget: getConnectorNames.joinTarget,
  findBrowser: () => resolveBrowserExecutable('chrome').then(() => 'chrome', () => resolveBrowserExecutable('edge').then(() => 'edge')),
  userDataPath: () => app.getPath('userData'), windowsVoice: renderSpeech,
  notify: question => {
    if (!Notification.isSupported() || agentWindow?.isFocused()) return;
    const notice = new Notification({ title: 'The meeting has a question for you', body: question.slice(0, 200) });
    notice.on('click', () => { showAgent(); agentWindow?.webContents.send('fluffy:meeting-assistant:open'); }); notice.show();
  },
  send: (channel, value) => { if (agentWindow && !agentWindow.isDestroyed()) agentWindow.webContents.send(channel, value); } });
const quickActions = createQuickActions({ onTimer: item => {
  if (agentWindow && !agentWindow.isDestroyed()) agentWindow.webContents.send('fluffy:quick:timer', item);
  if (!Notification.isSupported() || agentWindow?.isFocused()) return;
  const notice = new Notification({ title: item.text ? 'Reminder' : 'Your timer is over', body: item.text || 'Time is up.' }); notice.on('click', () => showAgent()); notice.show();
} });
const virtualMachines = createVirtualMachines();
const pcControl = createPcControl({ helperPath: () => nativePath('FluffyDesktop.exe'), openExternal: url => shell.openExternal(url), quick: quickActions, online: () => require('electron').net.isOnline(),
  onError: error => { if (Notification.isSupported()) new Notification({ title: 'Scold could not shut down this PC', body: String(error.message).slice(0, 200) }).show(); } });
const earlyActions = createEarlyActions({ find: findApp, open: openInstalledApplication, settings: target => pcControl.run({ action: 'settings', target }), windows: pcControl.list, control: pcControl.window });
useEarlyStarts(earlyActions.reuse);
ipcMain.handle('fluffy:early:start', (_event, step) => step?.kind === 'web' ? closeManagedBrowsers.early.start(step) : process.platform === 'win32' ? earlyActions.start(step || {}) : null);
ipcMain.handle('fluffy:early:back', (_event, id) => id === 'web' ? closeManagedBrowsers.early.takeBack() : earlyActions.takeBack(id));
ipcMain.handle('fluffy:pc:control', (_event, request) => pcControl.run(request || {}));
ipcMain.handle('fluffy:machines:list', () => virtualMachines.list());
ipcMain.handle('fluffy:machines:start', (_event, name) => virtualMachines.start(name));
ipcMain.handle('fluffy:quick:pc', (_event, { name, value } = {}) => quickActions.pc(name, value));
ipcMain.handle('fluffy:quick:timer-start', (_event, value) => quickActions.startTimer(value));
ipcMain.handle('fluffy:quick:timer-list', () => quickActions.timers());
ipcMain.handle('fluffy:quick:timer-cancel', () => quickActions.cancelTimers());
registerPcCare(ipcMain, { app, shell, helperPath: () => nativePath('FluffyCare.exe'), readSettings, modelKey,
  send: (channel, value) => { if (agentWindow && !agentWindow.isDestroyed()) agentWindow.webContents.send(channel, value); } });
async function modelKey(settings) {
  const { provider } = providerConfig(settings);
  // With automatic switching, a key saved for another provider is enough.
  if (settings.autoSwitch && provider !== 'local' && !providerKeys.configured(provider) && configuredProviders().length) return '';
  return providerKeys.read(provider);
}
// These windows hold the preload bridge, so they must never load outside content.
app.on('web-contents-created', (_event, contents) => {
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
  contents.on('will-navigate', (event, url) => { if (url !== contents.getURL()) event.preventDefault(); });
});
function createAgentWindow() {
  const titleBarOptions = process.platform === 'win32' || process.platform === 'linux'
    ? { titleBarStyle: 'hidden', titleBarOverlay: { color: '#fbfaff', symbolColor: '#5f5f67', height: 56 } }
    : {};
  agentWindow = new BrowserWindow({
    ...viewBounds(savedView(), screen.getPrimaryDisplay().workArea),
    minWidth: 340, minHeight: 440,
    ...titleBarOptions,
    backgroundColor: '#ffffff',
    hasShadow: true, roundedCorners: true, resizable: true, movable: true,
    alwaysOnTop: true, skipTaskbar: false, title: 'Scold', show: !packagedSmokePhase && !mcpSmokeProfileArgument,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true, nodeIntegration: false, sandbox: true,
      // Voice and running tasks continue while another window covers Scold.
      backgroundThrottling: false
    }
  });
  keepRoom(agentWindow, window => screen.getDisplayMatching(window.getBounds()).workArea);
  addEditMenu(agentWindow);
  agentWindow.loadFile(path.join(__dirname, '../ui/index.html'));
  agentWindow.once('ready-to-show', () => { if (!packagedSmokePhase && !mcpSmokeProfileArgument) agentWindow?.show(); });
  agentWindow.on('close', event => {
    try { stopWindowsVoice(); } catch {}
    agentWindow?.webContents.send('fluffy:voice:shutdown');
    if (!quitting) { event.preventDefault(); agentWindow.hide(); createCompanion(); }
  });
  // With the window out of the way, the cloud is how the person sees and reaches Scold.
  agentWindow.on('minimize', () => { if (!quitting) createCompanion(); });
  // Reload a crashed chat window. Saved checkpoints then offer the task for review.
  let lastCrash = 0;
  agentWindow.webContents.on('render-process-gone', (_event, details) => {
    if (quitting || details.reason === 'clean-exit' || !agentWindow || agentWindow.isDestroyed()) return;
    const repeated = Date.now() - lastCrash < 60000;
    lastCrash = Date.now();
    if (repeated) dialog.showErrorBox('Scold’s chat window stopped', 'It closed twice within a minute (' + details.reason + '). Quit Scold from the tray and open it again.');
    else agentWindow.reload();
  });
  agentWindow.on('closed', () => { agentWindow = null; });
}
// Right-click in a text field: cut, copy and paste, also for keys.
function addEditMenu(window) {
  window.webContents.on('context-menu', (_event, info) => {
    if (!info.isEditable && !info.selectionText) return;
    const items = info.isEditable ? [{ role: 'cut', enabled: info.editFlags.canCut }, { role: 'copy', enabled: info.editFlags.canCopy }, { role: 'paste' }, { type: 'separator' }, { role: 'selectAll' }] : [{ role: 'copy' }];
    require('electron').Menu.buildFromTemplate(items).popup({ window });
  });
}
function showAgent(voice = false) {
  const show = () => {
    if (!agentWindow) return;
    if (agentWindow.isMinimized()) agentWindow.restore();
    // Starting voice must not take the keyboard away from the app being used.
    if (voice) agentWindow.showInactive();
    else { agentWindow.show(); agentWindow.focus(); }
    agentWindow.webContents.send(voice ? 'fluffy:voice:shortcut' : 'fluffy:agent:focus');
  };
  if (!agentWindow) { createAgentWindow(); agentWindow.webContents.once('did-finish-load', show); }
  else if (agentWindow.webContents.isLoading()) agentWindow.webContents.once('did-finish-load', show);
  else show();
}
function createCompanion() {
  if (companionWindow && !companionWindow.isDestroyed()) {
    // A screen may have been unplugged since, so bring it back into view.
    const { x, y } = companionWindow.getBounds();
    companionWindow.setBounds(companionBounds({ x, y }, appearanceSettings(readSettings().companionAppearance).size));
    companionWindow.showInactive(); companionWindow.setAlwaysOnTop(true, 'floating');
    return;
  }
  const settings = readSettings(), bounds = companionBounds(settings.companionPosition, appearanceSettings(settings.companionAppearance).size);
  companionWindow = new BrowserWindow({
    ...bounds,
    frame: false, transparent: true, backgroundColor: '#00000000', alwaysOnTop: true,
    skipTaskbar: true, resizable: false, movable: true, hasShadow: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  companionWindow.setAlwaysOnTop(true, 'floating');
  companionWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  companionWindow.loadFile(path.join(__dirname, '../ui/companion.html'));
  companionWindow.on('moved', () => { if (!companionDrag) saveCompanionPosition(); });
  companionWindow.on('closed', () => { companionWindow = null; });
}
function saveCompanionPosition() {
  if (!companionWindow || companionWindow.isDestroyed()) return;
  const { x, y } = companionWindow.getBounds();
  try { writeSettings({ ...readSettings(), companionPosition: { x, y } }); } catch {}
}
// The whole cloud can be dragged. The pointer is read here, so a fast move never loses it.
let companionDrag = null;
ipcMain.on('fluffy:mascot:drag', (event, phase) => {
  if (!companionWindow || companionWindow.isDestroyed() || event.sender !== companionWindow.webContents) return;
  const point = screen.getCursorScreenPoint();
  if (phase === 'start') { const { x, y } = companionWindow.getBounds(); companionDrag = { x: point.x - x, y: point.y - y, size: appearanceSettings(readSettings().companionAppearance).size }; return; }
  if (!companionDrag) return;
  companionWindow.setBounds(dragBounds(point, companionDrag, sizes[companionDrag.size], screen.getDisplayNearestPoint(point).workArea));
  if (phase === 'end') { companionDrag = null; saveCompanionPosition(); }
});
function companionBounds(position, size) {
  const dimensions = sizes[size] || sizes.normal, primary = screen.getPrimaryDisplay().workArea;
  const hasPosition = Number.isInteger(position?.x) && Number.isInteger(position?.y);
  const point = hasPosition ? position : { x: primary.x + primary.width - dimensions.width - 20, y: primary.y + primary.height - dimensions.height - 20 };
  const area = screen.getDisplayNearestPoint(point).workArea;
  return {
    ...dimensions,
    x: Math.max(area.x, Math.min(point.x, area.x + area.width - dimensions.width)),
    y: Math.max(area.y, Math.min(point.y, area.y + area.height - dimensions.height))
  };
}
function updateCompanion(settings) {
  if (!companionWindow || companionWindow.isDestroyed()) return;
  const appearance = readAppearance(settings), { x, y } = companionWindow.getBounds();
  companionWindow.setBounds(companionBounds({ x, y }, appearance.size));
  companionWindow.webContents.send('fluffy:companion:appearance', appearance);
}
function createTray() {
  const image = app.isPackaged ? path.join(process.resourcesPath, 'fluffy-tray.png') : path.join(__dirname, '..', '..', 'assets', 'fluffy-tray.png');
  tray = new Tray(nativeImage.createFromPath(image));
  tray.setToolTip('Fluffy Scold ' + app.getVersion());
  tray.setContextMenu(require('electron').Menu.buildFromTemplate([
    { label: 'Open agent', click: () => showAgent() },
    { label: 'Talk to Scold', click: () => showAgent(true) },
    { label: 'Stop current task', click: () => agentWindow?.webContents.send('fluffy:agent:stop') },
    { label: 'Show cloud', click: createCompanion },
    { type: 'separator' },
    { label: 'Quit Fluffy Scold', click: () => { quitting = true; app.quit(); } }
  ]));
  tray.on('click', () => showAgent());
}
// During a spoken desktop task the window shrinks to a bar so the screen stays visible.
let fullBounds = null;
ipcMain.on('fluffy:agent:compact', (event, compact) => {
  if (!agentWindow || event.sender !== agentWindow.webContents || !!fullBounds === (compact === true)) return;
  if (compact) {
    if (agentWindow.isMaximized()) agentWindow.unmaximize();
    fullBounds = agentWindow.getBounds();
    const area = screen.getDisplayMatching(fullBounds).workArea, width = Math.min(460, area.width - 32), height = 116;
    agentWindow.setMinimumSize(320, height);
    agentWindow.setBounds({ width, height, x: Math.round(area.x + (area.width - width) / 2), y: area.y + area.height - height - 14 });
  } else {
    agentWindow.setBounds(fullBounds); agentWindow.setMinimumSize(340, 440); fullBounds = null;
  }
});
// Scold is about to show something else on the screen.
ipcMain.handle('fluffy:agent:step-aside', event => {
  if (!agentWindow || event.sender !== agentWindow.webContents) return false;
  const area = screen.getDisplayMatching(agentWindow.getBounds()).workArea;
  if (fullBounds) { if (fullBounds.width * fullBounds.height >= area.width * area.height * 0.4) fullBounds = viewBounds('mini', area); return false; }
  return stepAside(agentWindow, area, viewBounds('mini', area));
});
// For the Paste button, which has no Ctrl+V of its own. Only Scold's own window may ask.
ipcMain.handle('fluffy:clipboard:key', async event => event.sender === agentWindow?.webContents ? String(await require('electron').clipboard.readText()).slice(0, 4000) : '');
// Four window shapes. The person can still resize any of them freely.
const agentViews = ['mini', 'standard', 'side', 'wide'];
function viewBounds(view, area) {
  const fit = (width, height) => ({ width: Math.min(width, area.width - 24), height: Math.min(height, area.height - 24) });
  const corner = size => ({ ...size, x: Math.max(area.x + 12, area.x + area.width - size.width - 164), y: area.y + area.height - size.height - 12 });
  if (view === 'mini') return corner(fit(360, 480));
  if (view === 'side') { const size = fit(460, area.height); return { ...size, x: area.x + area.width - size.width - 12, y: area.y + 12 }; }
  if (view === 'wide') {
    const width = Math.min(1200, area.width - 48), size = fit(width, Math.round(width * 10 / 16));
    return { ...size, x: Math.round(area.x + (area.width - size.width) / 2), y: Math.round(area.y + (area.height - size.height) / 2) };
  }
  return corner(fit(600, 760));
}
ipcMain.handle('fluffy:agent:view', (event, view) => {
  if (!agentWindow || event.sender !== agentWindow.webContents) return 'standard';
  if (agentViews.includes(view)) {
    if (agentWindow.isMaximized()) agentWindow.unmaximize();
    const next = viewBounds(view, screen.getDisplayMatching(agentWindow.getBounds()).workArea);
    if (fullBounds) fullBounds = next; else agentWindow.setBounds(next);
    try { writeSettings({ ...readSettings(), agentView: view }); } catch {}
  }
  return savedView();
});
function savedView() { const { agentView } = readSettings(); return agentViews.includes(agentView) ? agentView : 'standard'; }
ipcMain.on('fluffy:agent:show', () => showAgent());
ipcMain.on('fluffy:agent:hide-for-takeover', event => {
  if (event.sender === agentWindow?.webContents) {
    agentWindow.webContents.send('fluffy:voice:shutdown');
    agentWindow.hide();
  }
});
ipcMain.on('fluffy:mascot:open', () => showAgent());
ipcMain.on('fluffy:mascot:hide', () => companionWindow?.hide());
ipcMain.on('fluffy:mascot:state', (_event, state) => {
  if (companionWindow && !companionWindow.isDestroyed()) companionWindow.webContents.send('fluffy:mascot:state', state);
});
ipcMain.handle('fluffy:settings:get', () => {
  const settings = readSettings();
  return { ...settings, providers: presets, configuredProviders: Object.keys(presets).filter(id => id !== 'local' && fs.existsSync(secretPath(id))) };
});
ipcMain.handle('fluffy:app:version', () => app.getVersion() + (process.windowsStore ? ' (Microsoft Store)' : ''));
// The Store replaces its own copies, and does not allow an app there to update itself.
const storeCopy = process.windowsStore === true;
autoUpdater.autoDownload = false;
autoUpdater.autoInstallOnAppQuit = false;
autoUpdater.on('checking-for-update', () => agentWindow?.webContents.send('fluffy:updates:status', { text: 'Checking for updates…' }));
autoUpdater.on('update-available', info => agentWindow?.webContents.send('fluffy:updates:status', { text: 'Update ' + info.version + ' is available.', available: true }));
autoUpdater.on('update-not-available', () => agentWindow?.webContents.send('fluffy:updates:status', { text: 'Scold is up to date.', available: false }));
autoUpdater.on('download-progress', progress => agentWindow?.webContents.send('fluffy:updates:status', { text: 'Downloading update · ' + Math.round(progress.percent) + '%' }));
autoUpdater.on('update-downloaded', info => agentWindow?.webContents.send('fluffy:updates:status', { text: 'Update ' + info.version + ' is ready to install.', downloaded: true }));
autoUpdater.on('error', error => agentWindow?.webContents.send('fluffy:updates:status', { text: 'Update check failed: ' + String(error.message || 'network error').slice(0, 180) }));
ipcMain.handle('fluffy:updates:check', async () => {
  if (storeCopy) return { text: 'The Microsoft Store keeps this copy of Scold up to date.' };
  if (!app.isPackaged) return { text: 'Update checks are available in the installed app.' };
  await autoUpdater.checkForUpdates();
  return { text: 'Update check started.' };
});
ipcMain.handle('fluffy:updates:download', async () => {
  if (storeCopy || !app.isPackaged) throw new Error(storeCopy ? 'Get updates from the Microsoft Store.' : 'Install the packaged app to download updates.');
  await autoUpdater.downloadUpdate(); return { started: true };
});
ipcMain.handle('fluffy:updates:install', () => {
  if (storeCopy || !app.isPackaged) throw new Error(storeCopy ? 'Get updates from the Microsoft Store.' : 'Install the packaged app to apply updates.');
  autoUpdater.quitAndInstall(false, true); return { started: true };
});
async function testSavedProvider() {
  const settings = { ...readSettings(), fallbackProvider: '', autoSwitch: false };
  // Each key is tried on its own, so a used-up or mistyped one is named.
  const results = await Promise.all((await providerKeys.readAll(settings.provider)).map(async key => {
    const start = performance.now();
    try {
      await modelClient.requestModel(settings, key, 'Reply with the word ready.',
        [{ role: 'user', content: 'Connection test.' }], null, null,
        { maxOutputTokens: 32, deadlineMs: 15000, reasoningEffort: 'none', onlyThisKey: true, task: 'setup-test' });
      return { hint: keyHint(key), ms: Math.round(performance.now() - start) };
    } catch (error) { return { hint: keyHint(key), error: String(error.message || error).slice(0, 240) }; }
  }));
  const working = results.filter(item => !item.error);
  if (!working.length) { const why = explainConnection(results[0].error, settings.provider); throw new Error((why.problem + ' ' + why.fix).trim() + (why.kind === 'unknown' ? '' : ' (' + results[0].error.slice(0, 160) + ')')); }
  return { provider: settings.provider, ms: Math.min(...working.map(item => item.ms)), keys: results };
}
ipcMain.handle('fluffy:settings:test-provider', testSavedProvider);
ipcMain.handle('fluffy:settings:name', (_event, name) => {
  const userName = cleanName(name);
  if (!userName) throw new Error('Enter your name.');
  writeSettings({ ...readSettings(), userName });
  return { userName };
});
ipcMain.handle('fluffy:settings:connect', (_event, key, provider) => connectFirstKey({ key, provider, presets,
  test: (settings, value) => modelClient.requestModel(settings, value, 'Reply with the word ready.', [{ role: 'user', content: 'Connection test.' }], null, null,
    { maxOutputTokens: 32, deadlineMs: 8000, reasoningEffort: 'none', onlyThisKey: true, task: 'setup-test' }),
  save: async (id, value, model) => {
    await providerKeys.save(id, value);
    // Automatic switching lets a used-up free model hand over to its siblings.
    writeSettings({ ...readSettings(), provider: id, apiBase: presets[id].base, apiMode: presets[id].mode, model, autoSwitch: true });
  } }));
const memoryGb = () => Math.round(require('node:os').totalmem() / 1073741824);
ipcMain.handle('fluffy:settings:local-models', () => findLocalModels({ memoryGb: memoryGb() }));
ipcMain.handle('fluffy:settings:connect-local', async (_event, choice) => {
  // Only a server and model that were just found on this PC can be chosen here.
  const found = await findLocalModels({ memoryGb: memoryGb() }), server = found.servers.find(item => item.base === choice?.base);
  if (!server?.models.some(item => item.id === choice?.model)) return { ok: false, reason: 'That model is no longer there. Look again.' };
  const local = { provider: 'local', apiBase: server.base, apiMode: 'chat-completions', model: choice.model };
  try {
    await modelClient.requestModel({ ...local, fallbackProvider: '', autoSwitch: false }, '', 'Reply with the word ready.', [{ role: 'user', content: 'Connection test.' }], null, null,
      { maxOutputTokens: 64, deadlineMs: 90000, onlyThisKey: true, task: 'setup-test' });
  } catch (error) { const why = explainConnection(error, 'local'); return { ok: false, reason: (why.problem + ' ' + why.fix).trim() }; }
  writeSettings({ ...readSettings(), ...local, autoSwitch: false });
  return { ok: true };
});
ipcMain.handle('fluffy:settings:save-key', async (_event, provider, key) => {
  const providers = await providerKeys.add(provider, key), current = readSettings();
  // A saved key is there to be used, so switching starts on. A choice to keep it off stays, and a
  // model on this PC or at a private address never hands over to an online one by itself.
  if (current.autoSwitch !== true && !current.autoSwitchOff && !['local', 'compatible'].includes(current.provider)) writeSettings({ ...current, autoSwitch: true });
  return { saved: true, providers, autoSwitch: readSettings().autoSwitch === true };
});
// One press on "Switch automatically".
ipcMain.handle('fluffy:settings:auto-switch', (_event, on) => { writeSettings({ ...readSettings(), autoSwitch: on === true, autoSwitchOff: on !== true }); return { autoSwitch: on === true }; });
ipcMain.handle('fluffy:settings:switch-order', (_event, provider, model, modelUse) => {
  const current = readSettings(), chosen = Object.hasOwn(presets, provider) && provider !== current.provider ? { provider, model: String(model || presets[provider].model), apiBase: presets[provider].base, apiMode: presets[provider].mode } : {};
  return modelClient.switchingOrder({ ...current, ...chosen, ...(modelUse ? { modelUse } : {}) });
});
ipcMain.handle('fluffy:settings:keys', () => providerKeys.describe());
ipcMain.handle('fluffy:settings:remove-key', async (_event, provider, id) => { await providerKeys.remove(provider, String(id)); return providerKeys.describe(); });
ipcMain.on('fluffy:chats:store', (event, action, ...args) => {
  try {
    if (event.sender !== agentWindow?.webContents) throw new Error('Chat storage is unavailable.');
    const store = getChatStore();
    const methods = new Set(['getConversation', 'setConversation', 'deleteConversation', 'getArchives',
      'setArchives', 'legacyImported', 'importLegacy', 'markLegacyCleaned', 'clearChats']);
    if (!methods.has(action)) throw new Error('Unknown chat storage operation.');
    event.returnValue = { ok: true, value: store[action](...args) ?? null };
  } catch (error) {
    event.returnValue = { ok: false, error: String(error.message || 'Chat storage failed.') };
  }
});
ipcMain.handle('fluffy:settings:save', async (_event, values) => {
  if (values.apiKey && values.provider !== 'local') await providerKeys.add(values.provider, values.apiKey);
  const current = readSettings();
  const provider = Object.hasOwn(presets, values.provider) ? values.provider : 'openai';
  const preset = presets[provider];
  const next = { ...current, provider, autoSwitch: values.autoSwitch === undefined ? current.autoSwitch === true : values.autoSwitch === true,
    modelUse: values.modelUse === 'best' || values.modelUse === undefined && current.modelUse === 'best' ? 'best' : 'saver',
    autoSwitchOff: values.autoSwitch === true ? false : values.autoSwitch === false && current.autoSwitch === true || current.autoSwitchOff === true,
    fallbackProvider: Object.hasOwn(presets, values.fallbackProvider) && values.fallbackProvider !== provider ? values.fallbackProvider : '',
    apiBase: String(values.apiBase || preset.base).trim().replace(/\/+$/, ''),
    apiMode: values.apiMode === 'chat-completions' ? 'chat-completions' : preset.mode, model: String(values.model || preset.model).trim(),
    personality: ['adaptive', 'encouraging', 'playful', 'sarcastic', 'funny', 'focused'].includes(values.personality) ? values.personality : 'adaptive', speakReplies: values.speakReplies === true };
  // Switching uses the model last chosen for each provider at its own address.
  if (next.apiBase === preset.base) next.providerModels = { ...current.providerModels, [provider]: next.model.slice(0, 160) };
  next.roleModels = { ...current.roleModels, [provider]: {
    fast: String(values.fastModel || '').trim().slice(0, 160), vision: String(values.visionModel || '').trim().slice(0, 160),
    deep: String(values.deepModel || '').trim().slice(0, 160)
  } };
  const previousAppearance = appearanceSettings(current.companionAppearance);
  next.companionAppearance = appearanceSettings({
    ...previousAppearance, ...values.companionAppearance, customImage: previousAppearance.customImage
  });
  if (values.companionImage !== undefined) {
    updateImage(values.companionImage);
    next.companionAppearance.customImage = values.companionImage !== null;
  }
  writeSettings(next);
  updateCompanion(next);
  return { saved: true };
});
const nativePath = name => app.isPackaged ? path.join(process.resourcesPath, name) : path.join(__dirname, '..', '..', 'native', name);
const inputGuard = createInputGuard({
  spawnHelper: () => process.platform === 'win32' ? spawn(nativePath('FluffyGuard.exe'), [], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] }) : null,
  onStop: () => agentWindow?.webContents.send('fluffy:agent:stop'),
  enabled: () => agentState.data.preferences.pauseOnInput !== false
});
const guardAlert = createAlertWindow({ BrowserWindow, screen, ipcMain, getCompanion: () => companionWindow, onAnswer: mutedKind => {
  if (mutedKind) saveGuard({ muted: { [mutedKind]: true } });
  scoldGuard.dismiss(); guardAlert.hide();
} });
const scoldGuard = createScoldGuard({
  spawnHelper: () => process.platform === 'win32' ? spawn(nativePath('FluffyWatch.exe'), [], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] }) : null,
  show: warning => void guardAlert.show(warning), hide: guardAlert.hide,
  enabled: () => process.platform === 'win32' && agentState.data.preferences.scoldGuard === true,
  muted: () => agentState.data.preferences.scoldGuardMuted || {}
});
function saveGuard({ enabled, muted } = {}) {
  const preferences = agentState.data.preferences, before = JSON.stringify([preferences.scoldGuard, preferences.scoldGuardMuted]);
  if (typeof enabled === 'boolean') preferences.scoldGuard = enabled;
  if (muted && typeof muted === 'object') preferences.scoldGuardMuted = Object.fromEntries(guardKinds.map(kind =>
    [kind, typeof muted[kind] === 'boolean' ? muted[kind] : preferences.scoldGuardMuted?.[kind] === true]));
  if (before !== JSON.stringify([preferences.scoldGuard, preferences.scoldGuardMuted])) agentState.save();
  scoldGuard.refresh();
  return { enabled: preferences.scoldGuard === true, muted: preferences.scoldGuardMuted || {}, status: process.platform === 'win32' ? scoldGuard.status() : 'unsupported' };
}
ipcMain.handle('fluffy:scold-guard:set', (_event, values) => saveGuard(values));
ipcMain.handle('fluffy:scold-guard:preview', () => scoldGuard.preview());
const cursorOverlay = createCursorOverlay({ BrowserWindow, screen, app, enabled: () => agentState.data.preferences.cursorOverlay !== false });
registerDesktop({ readSettings, modelKey, getWindows: () => ({ agentWindow, companionWindow }),
  showCursor: cursorOverlay.show, hideCursor: cursorOverlay.hide,
  inputGuard, getPreferences: () => agentState.data.preferences });
ipcMain.on('fluffy:guard:active', (event, active) => {
  if (event.sender !== agentWindow?.webContents) return;
  if (active) inputGuard.hold('task'); else inputGuard.release('task');
  scoldGuard.pause('task', active);
});
ipcMain.handle('fluffy:voice:realtime-connect', async (_event, sdp, language) => {
  let key = '';
  try { key = await providerKeys.read('openai'); } catch {}
  return connectRealtime({ sdp, language, key });
});
ipcMain.handle('fluffy:setup:check', () => checkSetup({
  settings: readSettings(), hasKey: provider => providerKeys.configured(provider), testModel: testSavedProvider,
  helperPaths: ['FluffyDesktop.exe', 'FluffyVoice.exe', 'FluffyOffice.exe', 'FluffyGuard.exe', 'FluffyWatch.exe', 'FluffyCare.exe'].map(nativePath),
  findBrowser: () => resolveBrowserExecutable('chrome').catch(() => resolveBrowserExecutable('edge')), speechLanguages: listSpeechLanguages, guardStatus: inputGuard.status,
  secureStorage: safeStorage.isEncryptionAvailable()
}));
const closeManagedBrowsers = registerBrowser({
  getUserDataPath: () => app.getPath('userData'),
  selectMediaResult: async (request, query, candidates) => {
    const { selectMediaResult } = require('./media-selection');
    const { requestModel } = require('../ai/model-client');
    const settings = readSettings(), key = await modelKey(settings);
    return selectMediaResult(request, query, candidates, (instructions, input) =>
      requestModel(settings, key, instructions, [{ role: 'user', content: input }], null, null,
        { responseFormat: 'json', reasoningEffort: 'none', maxOutputTokens: 256, deadlineMs: 12000 }));
  }
});
registerDocuments(() => agentWindow);
const windowsLink = createWindowsLink({ app, available: process.platform === 'win32' && app.isPackaged && !storeCopy });
ipcMain.handle('fluffy:windows-link:status', () => windowsLink.status());
ipcMain.handle('fluffy:windows-link:set', (_event, name, on) => windowsLink.set(String(name), on === true));
// Opened from the taskbar menu or from a file's right-click menu. Returns false when it was a plain start.
async function handleLaunch(argv) {
  const request = launchRequest(argv);
  if (!request) return false;
  if (request.type === 'talk') { showAgent(true); return true; }
  let payload = request;
  if (request.type === 'file') {
    try { payload = { type: 'file', ...await readDocument(request.path) }; }
    catch (error) { payload = { type: 'notice', text: error.code === 'ENOENT' ? 'That file is no longer there.' : String(error.message || 'The file could not be read.').slice(0, 200) }; }
  }
  showAgent();
  const tell = () => agentWindow?.webContents.send('fluffy:agent:opened-with', payload);
  if (agentWindow?.webContents.isLoading()) agentWindow.webContents.once('did-finish-load', tell); else tell();
  return true;
}
registerArtifacts(() => agentWindow);
registerWorkspace({ getChosenFolder });
registerOffice({ getWindow: () => agentWindow, getSettings: readSettings });
registerCompanionConfig({ getWindow: () => agentWindow, readSettings });
registerPlanner({ readSettings, modelKey, getMemoryContext: request => agentState.context(request), getSkills: () => agentState.data.skills, getConnectorNames, getPluginTools: () => plugins.list() });

async function dispatchMcpBridge(method, params = {}) {
  if (!params || typeof params !== 'object' || Array.isArray(params)) throw new Error('Invalid MCP bridge parameters.');
  if (method === 'tasks.submit') return mcpTasks.submit(params.prompt, params.mode === 'plan' ? 'plan' : 'ask');
  if (method === 'tasks.get') return mcpTasks.get(params.taskId) || { error: 'Unknown MCP task.' };
  if (method === 'tasks.list') return mcpTasks.list(params.limit);
  if (method === 'tasks.cancel') return mcpTasks.cancel(params.taskId) || { error: 'Unknown MCP task.' };
  if (method === 'skills.list') return agentState.data.skills.slice(0, 50).map(skill => ({
    name: String(skill.name || '').slice(0, 80), kind: skill.workflow?.kind || 'prompt', hasWorkflow: Boolean(skill.workflow)
  }));
  if (method === 'skills.run') {
    const name = String(params.name || '').trim().slice(0, 80);
    if (!name || /[\r\n]/.test(name)) throw new Error('Enter a saved skill name on one line.');
    const skill = agentState.data.skills.find(item => String(item.name || '').toLowerCase() === name.toLowerCase());
    if (!skill?.workflow) throw new Error('No saved workflow matches that skill name.');
    const inputs = params.inputs && typeof params.inputs === 'object' && !Array.isArray(params.inputs) ? params.inputs : {};
    const serialized = JSON.stringify(inputs);
    if (serialized.length > 4000) throw new Error('Skill inputs are limited to 4,000 characters.');
    return mcpTasks.submit('/skill ' + skill.name + ' -- ' + serialized, params.mode === 'plan' ? 'plan' : 'ask');
  }
  if (method === 'apps.search') return (await searchInstalledApps(String(params.query || '').slice(0, 120))).slice(0, 25);
  if (method === 'desktop.windows') {
    const sources = await desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width: 1, height: 1 } });
    return sources.filter(source => source.name && !/Fluffy Scold/i.test(source.name) && !isPasswordManager(source.name)).slice(0, 80)
      .map(source => ({ id: String(source.id).slice(0, 200), name: String(source.name).slice(0, 180) }));
  }
  if (method === 'desktop.capture-window') {
    showAgent();
    return captureApprovedMcpWindow({ windowId: params.windowId,
      getSources: async size => (await desktopCapturer.getSources({ types: ['window'], thumbnailSize: size })).filter(source => !isPasswordManager(source.name)),
      confirm: async name => {
        const approval = await dialog.showMessageBox(agentWindow, {
          type: 'question', title: 'Share an app screenshot with MCP',
          message: 'Allow the connected MCP client to receive a screenshot of “' + name + '”?',
          detail: 'Scold captures one fresh image of this exact app window, resizes it to at most 1024 × 640 pixels and returns it to the connected MCP client.',
          buttons: ['Share screenshot', 'Cancel'], defaultId: 1, cancelId: 1, noLink: true
        });
        return approval.response === 0;
      }, preparePreview });
  }
  if (method === 'app.shutdown' && process.env.SCOLD_MCP_SHUTDOWN_APP_ON_EXIT === '1') {
    setTimeout(() => { quitting = true; app.quit(); }, 150);
    return { stopped: true };
  }
  throw new Error('Unknown Scold bridge operation.');
}

// Problems that limit a feature without preventing Scold from being used.
const startupNotices = [];
function showStartupNotices() {
  if (!startupNotices.length) return;
  const text = startupNotices.join('\n');
  console.error('Scold startup: ' + text);
  tray?.setToolTip(('Scold: ' + startupNotices[0]).slice(0, 120));
  if (process.platform === 'win32') tray?.displayBalloon({ iconType: 'warning', title: 'Scold started with a problem', content: text.slice(0, 250) });
}

async function startMcpBridge() {
  if (mcpBridge) return;
  const bridge = createMcpBridgeServer({ endpoint: resolveMcpEndpoint(), dispatch: dispatchMcpBridge,
    token: mcpAccess.token, allowedScopes: mcpAccess.scopes });
  await bridge.listen();
  mcpBridge = bridge;
}

// Another Scold is already open. If it is a different copy, ask which one to use instead of silently showing the old one.
async function replaceOtherCopy() {
  await app.whenReady();
  // The other copy comes to the front by itself, so the question needs a window that stays above it.
  const above = new BrowserWindow({ width: 1, height: 1, frame: false, transparent: true, alwaysOnTop: true, skipTaskbar: true, center: true });
  const replace = await require('./other-copies').offerToReplace({ userData: app.getPath('userData'), executable: process.execPath, version: app.getVersion(),
    ask: async options => (await dialog.showMessageBox(above, options)).response });
  if (replace) app.relaunch();
}
if (!instance) {
  if (process.platform === 'win32' && app.isPackaged && !process.windowsStore && !packagedSmokePhase)
    replaceOtherCopy().catch(error => console.error('Another copy of Scold could not be checked: ' + error.message)).finally(() => app.exit(0));
  else app.quit();
} else {
  app.on('second-instance', (_event, argv) => { void handleLaunch(argv).then(done => { if (!done) showAgent(); }); });
  app.whenReady().then(async () => {
    if (packagedSmokePhase) {
      try {
        createAgentWindow();
        const window = agentWindow;
        if (!window) throw new Error('The installed agent window did not open.');
        await new Promise((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error('The installed agent window did not finish loading.')), 30000);
          window.webContents.once('did-finish-load', () => { clearTimeout(timer); resolve(); });
          window.webContents.once('did-fail-load', (_event, code) => { clearTimeout(timer); reject(new Error('The installed agent window failed to load (' + code + ').')); });
        });
        const fixtureKey = 'gsk_offline_install_smoke_only';
        const result = await window.webContents.executeJavaScript(`(async () => {
          const settings = await window.fluffy.getSettings();
          const hint = document.querySelector('#setup-hint');
          const expectedHintHidden = settings.provider === 'local' || settings.configuredProviders.includes(settings.provider);
          for (let attempt = 0; hint.hidden !== expectedHintHidden && attempt < 120; attempt++)
            await new Promise(resolve => setTimeout(resolve, 25));
          const before = window.fluffy.chatStore('getConversation', 'installer-smoke');
          const setupHintVisible = !hint.hidden;
          if (${JSON.stringify(packagedSmokePhase)} === 'first') {
            window.fluffy.chatStore('setConversation', 'installer-smoke', [{ role: 'user', content: 'Offline installer smoke fixture' }]);
            await window.fluffy.saveProviderKey('groq', ${JSON.stringify(fixtureKey)});
          }
          const after = window.fluffy.chatStore('getConversation', 'installer-smoke');
          const savedSettings = await window.fluffy.getSettings();
          return { provider: settings.provider, configuredBefore: settings.configuredProviders,
            configuredProviders: savedSettings.configuredProviders, setupHintVisible,
            before: before?.[0]?.content || null, after: after?.[0]?.content || null };
        })()`);
        if (result.provider !== 'groq' || !Array.isArray(result.configuredBefore) || !Array.isArray(result.configuredProviders) ||
            !result.configuredProviders.includes('groq') ||
            result.after !== 'Offline installer smoke fixture' ||
            (packagedSmokePhase === 'first' ? result.before !== null || result.setupHintVisible !== true || result.configuredBefore.includes('groq')
              : result.before !== 'Offline installer smoke fixture' || result.setupHintVisible !== false))
          throw new Error('Installed app first-run or persistence state did not match expectations.');
        if (await providerKeys.read('groq') !== fixtureKey)
          throw new Error('The placeholder provider key did not survive secure storage and restart.');
        const summary = { phase: packagedSmokePhase, passed: true,
          provider: result.provider, keyPersisted: result.configuredProviders.includes('groq'),
          conversationPersisted: result.after === 'Offline installer smoke fixture' };
        fs.writeFileSync(dataPath('packaged-smoke-result-' + packagedSmokePhase + '.json'), JSON.stringify(summary));
        console.log('SCOLD_INSTALLED_SMOKE ' + JSON.stringify(summary));
        app.quit();
      } catch (error) {
        console.error('SCOLD_INSTALLED_SMOKE_FAILED ' + String(error.message || error).slice(0, 240));
        app.exit(1);
      }
      return;
    }
    if (mcpSmokeProfileArgument) {
      createAgentWindow();
      const window = agentWindow;
      if (!window) throw new Error('The Scold window did not open for the MCP bridge smoke check.');
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('The Scold window did not finish loading for the MCP bridge smoke check.')), 30000);
        window.webContents.once('did-finish-load', () => { clearTimeout(timer); resolve(); });
        window.webContents.once('did-fail-load', (_event, code) => { clearTimeout(timer); reject(new Error('The Scold window failed to load (' + code + ').')); });
      });
      await startMcpBridge();
      return;
    }
    if (app.commandLine.hasSwitch('reset-local-data')) {
      // This one-time maintenance operation keeps settings.json and provider keys.
      // Clear renderer data first so old chats cannot be imported into a new database.
      await resetLocalData(app.getPath('userData'), session.defaultSession);
      showAgent();
    }
    if (app.commandLine.hasSwitch('clear-chat-history')) {
      // Explicit one-time maintenance command. Credentials and all non-chat data remain untouched.
      getChatStore().clearChats();
      showAgent(); // Removes the legacy renderer chat keys after the database is committed.
    }
    createTray(); createCompanion(); scoldGuard.refresh();
    // MCP is an optional integration. A busy pipe must not stop the app from opening.
    try { await startMcpBridge(); }
    catch (error) { startupNotices.push('MCP tools are unavailable: ' + String(error.message || error).slice(0, 160)); }
    if (agentState.damagedCopy) startupNotices.push('Saved memory and skills could not be read, so Scold started with empty ones. The damaged file was kept as ' + path.basename(agentState.damagedCopy) + '.');
    if (process.platform === 'win32') void warmAppCatalog().catch(() => {});
    if (app.isPackaged && !storeCopy) setTimeout(() => autoUpdater.checkForUpdates().catch(error =>
      agentWindow?.webContents.send('fluffy:updates:status', { text: 'Update check failed: ' + String(error.message || 'network error').slice(0, 180) })), 8000);
    const shortcuts = { 'Control+Shift+Space': ['open Scold', () => showAgent()], 'Control+Shift+D': ['start or stop voice', () => showAgent(true)],
      'Control+Shift+Backspace': ['stop a task', () => agentWindow?.webContents.send('fluffy:agent:stop')] };
    for (const [keys, [purpose, run]] of Object.entries(shortcuts)) {
      if (!globalShortcut.register(keys, run)) startupNotices.push('Another app uses ' + keys.replaceAll('Control', 'Ctrl') + ', so it will not ' + purpose + '. Use the tray menu instead.');
    }
    showStartupNotices();
    try { windowsLink.taskbar(); } catch {}
    void handleLaunch(process.argv);
  }).catch(error => {
    if (packagedSmokePhase || mcpSmokeProfileArgument) {
      console.error((packagedSmokePhase ? 'SCOLD_INSTALLED_SMOKE_FAILED ' : 'SCOLD_MCP_SMOKE_FAILED ') + String(error.message || error).slice(0, 240));
      app.exit(1);
      return;
    }
    dialog.showErrorBox('Scold could not finish starting', String(error.message || error));
    app.quit();
  });
  app.on('before-quit', () => { quitting = true; try { agentState.flushMetrics(); } catch {} });
  let browsersClosed = false;
  app.on('will-quit', event => {
    // Give the background browser a moment to close, or it would outlive Scold unseen.
    const closing = browsersClosed ? null : closeManagedBrowsers();
    browsersClosed = true;
    if (closing) {
      event.preventDefault();
      // Quit again from a later task: Electron ignores a request made while quitting.
      Promise.race([closing.catch(() => {}), new Promise(resolve => setTimeout(resolve, 2000))]).then(() => setTimeout(() => app.quit(), 0));
      return;
    }
    quickActions.stop(); pcControl.stop(); meetingAssistant.stop(); stopWindowsVoice(); stopSpeech(); inputGuard.stop(); scoldGuard.stop(); guardAlert.close(); globalShortcut.unregisterAll(); tray?.destroy(); chatStore?.close(); mcpBridge?.close().catch(() => {});
  });
  app.on('window-all-closed', () => {});
}

