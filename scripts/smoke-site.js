'use strict';
// Run with node scripts/smoke-site.js.
const path = require('node:path');
if (!process.versions.electron) {
  const result = require('node:child_process').spawnSync(require('electron'), [__filename], {
    encoding: 'utf8', timeout: 30000, windowsHide: true
  });
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  process.exitCode = result.status === 0 && result.stdout.includes('SCOLD_SITE_OK') ? 0 : 1;
} else {
  const { app, BrowserWindow } = require('electron');
  app.setPath('userData', path.join(require('node:os').tmpdir(), 'scold-site-smoke-' + process.pid));
  app.whenReady().then(async () => {
    const win = new BrowserWindow({ show: false, width: 1200, height: 800,
      webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true } });
    const errors = [];
    win.webContents.on('did-fail-load', (_event, code, description) => errors.push(description + ' ' + code));
    await win.loadFile(process.argv[2] || path.join(__dirname, '..', 'docs', 'site', 'index.html'));
    const result = await win.webContents.executeJavaScript(`(async () => {
      document.querySelectorAll('img').forEach(img => { img.loading = 'eager'; });
      await Promise.all([...document.images].map(img => img.decode().catch(() => {})));
      const get = id => document.getElementById(id), wait = ms => new Promise(done => setTimeout(done, ms));
      const images = [...document.images].every(img => img.naturalWidth > 0);
      get('demo-no').click(); const refuse = get('demo-answer').textContent.includes('Not sent');
      get('demo-tabs').children[5].click(); await wait(3600); const demo = get('demo-answer').textContent.includes('85 minutes');
      get('demo-tabs').children[2].click(); await wait(2800); const tidy = get('demo-play').textContent === 'Tidy 22 items' && get('demo-no').textContent === 'Leave it';
      const film = scoldFilm; film.show(0, 9800); const seen = node => getComputedStyle(node).opacity === '1', sorted = document.querySelectorAll('.tick').length === 4 && [...document.querySelectorAll('.tick')].every(seen);
      film.show(1, 10400); const sent = seen(document.querySelector('.button.plain')) && !seen(document.querySelector('.button')) && get('film-pause').textContent === 'Play'; get('film-pause').click(); const playing = get('film-pause').textContent === 'Pause';
      scoldMeeting.show(0, 17500); const met = [...document.querySelectorAll('#call .row-item')].every(seen) && get('call-pause').textContent === 'Play';
      get('find').value = 'excel'; get('find').dispatchEvent(new Event('input')); const search = get('tasks').children.length === 1;
      get('find').value = 'zzz'; get('find').dispatchEvent(new Event('input')); const empty = !get('none').hidden;
      get('find').value = ''; get('chips').children[2].click(); const filter = [...get('tasks').children].every(row => row.textContent.includes('Email'));
      const links = [...document.querySelectorAll('a[href^="#"]')].every(link => document.querySelector(link.getAttribute('href')));
      return { images, refuse, demo, tidy, film: sorted && sent && playing, meeting: met, search, empty, filter, links };
    })()`);
    if (!Object.values(result).every(Boolean) || errors.length) throw Error(JSON.stringify({ result, errors }));
    win.setSize(500, 700);
    const mobile = await win.webContents.executeJavaScript(`(() => {
      const button = document.querySelector('#menu'); button.click();
      return button.getAttribute('aria-expanded') === 'true' && getComputedStyle(document.querySelector('#nav')).display !== 'none' && document.documentElement.scrollWidth <= innerWidth;
    })()`);
    if (!mobile) throw Error('Mobile navigation failed');
    console.log('SCOLD_SITE_OK ' + JSON.stringify({ ...result, mobile }));
    app.quit();
  }).catch(error => { console.error(error); app.exit(1); });
}
