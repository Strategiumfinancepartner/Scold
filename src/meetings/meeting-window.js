'use strict';
// The meeting's own browser window. It keeps a separate profile, so a sign-in made there
// by the user stays there, and Scold never sees or types a password.
const { BrowserController } = require('../main/browser');
const { meetingAudio, meetingSnapshot, meetingAct } = require('./meeting-page');
const { meetingProvider } = require('./meeting-candidates');
const signInPages = { google: 'https://accounts.google.com/', microsoft: 'https://login.microsoftonline.com/', zoom: 'https://zoom.us/signin' };
const flags = ['--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream', '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
  '--disable-backgrounding-occluded-windows', '--disable-features=CalculateNativeWinOcclusion', '--disable-external-intent-requests'];
function createMeetingWindow({ userDataPath, findBrowser, executable, extraArgs = [], allow = url => !!meetingProvider(url) || new URL(url).hostname === 'app.zoom.us' }) {
  let controller;
  async function ready() {
    const browser = executable ? 'chrome' : await findBrowser();
    controller ||= new BrowserController({ userDataPath: userDataPath(), profileName: 'browser-profile-meetings', extraArgs: [...flags, ...extraArgs], executable });
    await controller.ensure(browser);
    return controller;
  }
  const call = (fn, ...args) => controller.evaluate('(' + fn + ')(' + args.map(value => value === undefined ? 'undefined' : JSON.stringify(value)).join(',') + ')');
  async function freshTab() {
    const { targetId } = await controller.connection.send('Target.createTarget', { url: 'about:blank' });
    await controller.attach(targetId);
    return targetId;
  }
  return {
    async signIn(account) {
      if (!signInPages[account]) throw new Error('Choose Google, Microsoft or Zoom.');
      await ready(); await freshTab();
      await controller.connection.send('Page.navigate', { url: signInPages[account] }, controller.sessionId);
      return true;
    },
    async open({ url, label, onEvent }) {
      if (!allow(url)) throw new Error('This is not a supported meeting link.');
      await ready();
      const targetId = await freshTab(), { connection, sessionId } = controller;
      const off = connection.onEvent(message => {
        if (message.method !== 'Runtime.bindingCalled' || message.sessionId !== sessionId || message.params.name !== 'scoldMeetingEvent') return;
        let event; try { event = JSON.parse(message.params.payload); } catch { return; }
        onEvent(event);
      });
      await connection.send('Runtime.addBinding', { name: 'scoldMeetingEvent' }, sessionId);
      await connection.send('Page.addScriptToEvaluateOnNewDocument', { source: '(' + meetingAudio + ')(' + JSON.stringify(label) + ')' }, sessionId);
      const opened = await connection.send('Page.navigate', { url }, sessionId);
      if (opened.errorText) { off(); throw new Error('The meeting page could not be opened (' + opened.errorText + '). Check the connection.'); }
      const shared = action => 'window.__scoldMeeting' + action;
      return {
        look: () => call(meetingSnapshot),
        act: (index, value) => call(meetingAct, index, value),
        say: (id, data) => controller.evaluate(shared('.say(' + JSON.stringify(id) + ',' + JSON.stringify(data) + ')')),
        hush: () => controller.evaluate(shared('.hush()')),
        async close() { off(); await connection.send('Target.closeTarget', { targetId }); }
      };
    },
    controller: () => controller,
    stop() { const last = controller; controller = null; try { last?.connection?.send('Browser.close').catch(() => {}); } catch {} }
  };
}
module.exports = { createMeetingWindow };
