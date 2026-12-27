'use strict';
// Creates one portable HTML file of the website, without changing the published site.
const fs = require('node:fs'), path = require('node:path');
const site = path.join(__dirname, '..', 'docs', 'site'), output = process.argv[2];
if (!output) throw new Error('Pass an output HTML path.');
const read = file => fs.readFileSync(path.join(site, file), 'utf8');
let html = read('index.html').replace('<link rel="stylesheet" href="site.css">', () => '<style>' + read('site.css') + '</style>')
  .replace(/<script src="(site|film)\.js"><\/script>/g, (_all, name) => '<script>' + read(name + '.js') + '</script>');
html = html.replace(/(src|href)="([\w-]+\.(png|gif|webp))"/g, (_all, name, file, type) => name + '="data:image/' + type + ';base64,' + fs.readFileSync(path.join(site, file)).toString('base64') + '"');
fs.writeFileSync(path.resolve(output), html);
