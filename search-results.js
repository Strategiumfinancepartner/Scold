'use strict';
// Orders web results by how well they match what was asked. The engine's own order breaks ties.
const common = new Set('the a an of for in on to and or is are was what who when where which how with from by at about me my i please find search open show best good official website site page'.split(' '));
const words = text => String(text || '').toLowerCase().normalize('NFKC').match(/[\p{L}\p{N}]+/gu) || [];
const stem = word => word.length > 4 ? word.replace(/(?:ing|ies|es|s)$/, '') : word;
function rankResults(query, results) {
  const wanted = [...new Set(words(query).filter(word => !common.has(word)).map(stem))], seen = new Set();
  const official = /\b(?:official|website|site|login|log in|home ?page)\b/i.test(query);
  return (Array.isArray(results) ? results : []).map((item, position) => {
    let host = '', path = '';
    try { const url = new URL(item.url); if (!/^https?:$/.test(url.protocol)) return null; host = url.hostname.replace(/^www\./, ''); path = url.pathname; } catch { return null; }
    if (!item.title || seen.has(host + path)) return null;
    seen.add(host + path);
    const title = new Set(words(item.title).map(stem)), text = new Set(words(item.text).map(stem)), site = host.toLowerCase();
    let score = 0;
    for (const word of wanted) score += title.has(word) ? 3 : text.has(word) ? 1.5 : 0;
    score = wanted.length ? score / (wanted.length * 3) : 0;
    if (wanted.some(word => word.length > 2 && site.split('.').slice(0, -1).some(part => part === word || part.replace(/-/g, '') === wanted.join('')))) score += official ? 0.6 : 0.2;
    return { title: String(item.title).slice(0, 160), url: item.url, text: String(item.text || '').slice(0, 240), score: Math.round((score + 0.5 / (position + 1)) * 100) / 100 };
  }).filter(Boolean).sort((a, b) => b.score - a.score).slice(0, 8);
}
// Runs in the results page. Paid results are left out.
const READ_RESULTS = `(() => {
  const paid = el => !!el.closest('#tads,#tadsb,#bottomads,[data-text-ad],.b_ad,.ads-ad');
  const rows = [...document.querySelectorAll('#search a:has(h3), #rso a:has(h3), li.b_algo h2 a')].filter(a => a.href && !paid(a));
  return rows.slice(0, 20).map(a => {
    const box = a.closest('li.b_algo, div.g, [data-hveid]') || a.parentElement;
    const title = (a.querySelector('h3')?.innerText || a.innerText || '').trim();
    return { title, url: a.href, text: (box?.innerText || '').replace(/\\s+/g, ' ').replace(title, '').trim().slice(0, 300) };
  });
})()`;
module.exports = { rankResults, READ_RESULTS };
