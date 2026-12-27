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
// Every file of the app itself, so a new one is checked without being listed here.
const bundledApplicationFiles = ['mcp-host.js', ...fs.readdirSync(path.join(root, 'src'), { recursive: true, withFileTypes: true })
  .filter(item => item.isFile()).map(item => path.relative(root, path.join(item.parentPath, item.name)).replace(/\\/g, '/'))];
if (bundledApplicationFiles.length < 100) throw new Error('The app files were not found in src.');
for (const entry of bundledApplicationFiles) {
  if (!entries.has(entry)) throw new Error('Windows package is missing an application file: ' + entry);
  if (!asar.extractFile(archive, path.normalize(entry)).equals(fs.readFileSync(path.join(root, entry))))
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
