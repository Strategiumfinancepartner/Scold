'use strict';
// Builds the Microsoft Store package. The three identity values come from Partner Center
// (Product management > Product identity). Without them the package is only for testing.
const { spawnSync } = require('node:child_process');
const fs = require('node:fs'), path = require('node:path');
const root = path.resolve(__dirname, '..');
// The Store does not accept a version that starts with 0, so 0.4.3 becomes 1.4.3.0 there.
function storeVersion(version) {
  const [major, minor, patch] = String(version).split('-')[0].split('.').map(Number);
  return [major + 1, minor, patch].join('.');
}
function storeConfig(pkg, env = process.env) {
  const given = [env.SCOLD_STORE_IDENTITY, env.SCOLD_STORE_PUBLISHER, env.SCOLD_STORE_PUBLISHER_NAME].map(value => String(value || '').trim());
  if (given.some(Boolean) && !given.every(Boolean)) throw new Error('Set all three: SCOLD_STORE_IDENTITY, SCOLD_STORE_PUBLISHER and SCOLD_STORE_PUBLISHER_NAME.');
  const [identityName, publisher, publisherDisplayName] = given.every(Boolean) ? given : ['Scold.TestBuild', 'CN=Scold Test', 'Scold test build'];
  if (!/^[A-Za-z0-9.-]{3,50}$/.test(identityName)) throw new Error('SCOLD_STORE_IDENTITY must be the Package/Identity/Name from Partner Center.');
  if (!/^CN=/.test(publisher)) throw new Error('SCOLD_STORE_PUBLISHER must be the Package/Identity/Publisher from Partner Center. It starts with CN=.');
  const { publish, artifactName, nsis, linux, mac, ...build } = pkg.build;
  return { ...build, publish: null, extraMetadata: { version: storeVersion(pkg.version) }, directories: { ...build.directories, output: 'dist/store' },
    win: { ...build.win, target: [{ target: 'appx', arch: ['x64'] }] },
    appx: { applicationId: 'Scold', identityName, publisher, publisherDisplayName, displayName: build.productName, backgroundColor: 'transparent', languages: ['en-US'],
      showNameOnTiles: false, capabilities: ['runFullTrust'], minVersion: '10.0.17763.0', maxVersionTested: '10.0.26100.0', artifactName: 'Scold-Store.${ext}' } };
}
if (require.main === module) {
  const config = storeConfig(JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))), file = path.join(root, 'dist', 'store-config.json');
  fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(config, null, 2));
  const done = spawnSync(process.execPath, [path.join(root, 'node_modules/electron-builder/cli.js'), '--win', '--config', file, '--publish', 'never'], { cwd: root, stdio: 'inherit' });
  if (done.status) process.exit(done.status || 1);
  console.log('Built dist/store/Scold-Store.appx as ' + config.appx.identityName + ' ' + config.extraMetadata.version + '.0' + (config.appx.identityName === 'Scold.TestBuild' ? '. Test identity: Partner Center will refuse this file.' : '. Upload this file to Partner Center.'));
}
module.exports = { storeConfig, storeVersion };
