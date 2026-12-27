'use strict';
// Scold Guard's decisions. Plain rules on this PC: no model, no network.
const { domainToUnicode } = require('node:url');

// Names people sign in to, and other endings the real owner uses.
const names = {
  PayPal: ['paypal', 'com'], Google: ['google', 'com'], Gmail: ['gmail', 'com'], Microsoft: ['microsoft', 'com'], Outlook: ['outlook', 'com'],
  'Office 365': ['office365', 'com'], Apple: ['apple', 'com'], iCloud: ['icloud', 'com'], Amazon: ['amazon', 'com', 'jobs', 'work', 'dev'], Facebook: ['facebook', 'com'],
  Instagram: ['instagram', 'com'], WhatsApp: ['whatsapp', 'com'], Netflix: ['netflix', 'com'], eBay: ['ebay', 'com'], LinkedIn: ['linkedin', 'com'],
  Dropbox: ['dropbox', 'com'], Coinbase: ['coinbase', 'com'], Binance: ['binance', 'com', 'us'], Steam: ['steam', 'com'], Discord: ['discord', 'com', 'gg'], Roblox: ['roblox', 'com'],
  Chase: ['chase', 'com'], 'Wells Fargo': ['wellsfargo', 'com'], 'Bank of America': ['bankofamerica', 'com'], Citibank: ['citibank', 'com'], HSBC: ['hsbc', 'com'],
  Barclays: ['barclays', 'com'], Lloyds: ['lloydsbank', 'com'], NatWest: ['natwest', 'com'], Santander: ['santander', 'com'], Revolut: ['revolut', 'com'],
  'Meezan Bank': ['meezanbank', 'com'], HBL: ['hbl', 'com'], JazzCash: ['jazzcash', 'com'], Easypaisa: ['easypaisa', 'com'], SadaPay: ['sadapay', 'com'], NayaPay: ['nayapay', 'com'],
  'HDFC Bank': ['hdfcbank', 'com'], 'ICICI Bank': ['icicibank', 'com'], 'Axis Bank': ['axisbank', 'com'], Paytm: ['paytm', 'com'], PhonePe: ['phonepe', 'com']
};
const brands = Object.entries(names).map(([name, [key, ...endings]]) => ({ name, key, endings }));
const money = new Set(['paypal', 'coinbase', 'binance', 'chase', 'wellsfargo', 'bankofamerica', 'citibank', 'hsbc', 'barclays', 'lloydsbank', 'natwest', 'santander', 'revolut',
  'meezanbank', 'hbl', 'jazzcash', 'easypaisa', 'sadapay', 'nayapay', 'hdfcbank', 'icicibank', 'axisbank', 'paytm', 'phonepe', 'ubldigital', 'wise', 'venmo', 'zellepay',
  'cash', 'skrill', 'payoneer', 'capitalone', 'usbank', 'monzo', 'starlingbank', 'onlinesbi', 'kraken', 'bankalfalah']);
// Real sites and ordinary words that are one letter away from a name above.
const neighbours = new Set(['paypay', 'finance', 'revolt', 'amazons', 'amazona', 'discard', 'discords', 'goggle', 'chaser', 'stream', 'streams']);
const everyday = new Set(['apple', 'chase', 'steam', 'discord', 'outlook', 'amazon']);
const signIn = ['login', 'logon', 'signin', 'signon', 'sign', 'secure', 'security', 'verify', 'verification', 'account', 'accounts', 'auth', 'support', 'update', 'billing', 'wallet', 'unlock', 'confirm', 'service', 'id'];

const lookalikes = { а: 'a', е: 'e', о: 'o', р: 'p', с: 'c', х: 'x', у: 'y', і: 'i', ӏ: 'l', ѕ: 's', ԁ: 'd', ո: 'n', α: 'a', ο: 'o', ρ: 'p', ν: 'v', ı: 'i', 0: 'o', 1: 'l', 3: 'e', 4: 'a', 5: 's', '@': 'a' };
const plain = text => [...text.normalize('NFKD').replace(/\p{M}/gu, '')].map(letter => lookalikes[letter] || letter).join('').replace(/rn/g, 'm').replace(/vv/g, 'w');

function hostOf(address) {
  const text = String(address || '').trim();
  if (!text || /\s/.test(text) || /^(?!https?:)[a-z][a-z0-9+.-]*:(?!\d)/i.test(text)) return '';
  try { return new URL(/^https?:\/\//i.test(text) ? text : 'https://' + text).hostname.toLowerCase().replace(/\.$/, ''); } catch { return ''; }
}
// Splits a host into the part its owner chose, the ending, and what comes before.
function split(host) {
  const parts = String(host).split('.');
  if (parts.length < 2 || /^[\d.]+$/.test(host) || host.includes(':')) return null;
  const last = parts.at(-1), second = parts.at(-2);
  const wide = parts.length > 2 && (last.length === 2 && /^(?:co|com|net|org|gov|gob|ac|edu|bank|or|ne)$/.test(second)) ? 2 : 1;
  return { label: parts.at(-1 - wide), ending: parts.slice(-wide).join('.'), before: parts.slice(0, -1 - wide) };
}
function owns(brand, site) {
  return site.label === brand.key && (brand.endings.includes(site.ending) || /^(?:[a-z]{2}|(?:co|com|bank)\.[a-z]{2}|bank)$/.test(site.ending));
}
function oneEdit(a, b) {
  if (a === b || Math.abs(a.length - b.length) > 1) return false;
  let i = 0; while (i < a.length && a[i] === b[i]) i++;
  if (a.slice(i + 1) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i) || a.slice(i) === b.slice(i + 1)) return true;
  return a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2);
}
// "paypal-login" and "securepaypal" are a name plus a sign-in word.
function namePlusSignIn(label, key) {
  const parts = label.split('-');
  if (parts.includes(key)) return parts.some(part => part !== key && signIn.includes(part));
  return parts.some(part => part.startsWith(key) && signIn.includes(part.slice(key.length)) || part.endsWith(key) && signIn.includes(part.slice(0, -key.length)));
}
// The name a site pretends to be, or null. Only meaningful with a password box.
function imitates(host) {
  const site = split(host);
  if (!site || brands.some(brand => owns(brand, site))) return null;
  const shown = domainToUnicode(site.label) || site.label, label = plain(shown);
  for (const brand of brands) {
    const { key } = brand;
    if (label === key && shown !== key) return brand;
    if (key.length >= 6 && !everyday.has(key) && !neighbours.has(shown) && shown !== key && oneEdit(label, key)) return brand;
    if (namePlusSignIn(label, key)) return brand;
    // paypal.com.example.net and paypal-login.example.net. A plain
    // "microsoft.example.net" is often a company's own sign-in page.
    if (site.before.some((part, index) => plain(part) === key && (/^(?:com|net|org|co)$/.test(site.before[index + 1] || '') || shown === 'com') ||
      new RegExp('(?:^|-)' + key + '-(?:com|net|co)(?:-|$)').test(part) || namePlusSignIn(part, key))) return brand;
  }
  return null;
}
function isMoneySite(host) {
  const site = split(host);
  return !!site && (money.has(site.label) || /(?:^|\.)bank(?:\.|$)/.test(site.ending) || /^(?:net|online|my)?bank|bank(?:ing|online)?$/.test(site.label));
}
function isWebMail(host) {
  return /^(?:mail\.google\.com|outlook\.(?:live|office|office365)\.com|outlook\.cloud\.microsoft|mail\.yahoo\.com|mail\.proton\.me|mail\.zoho\.com)$/.test(host);
}

const promises = [
  /\b(?:i(?:['’]ve| have| am|['’]m)?|we(?:['’]ve| have)?) (?:also )?attach(?:ed|ing)?\b(?! (?:to|great|much|importance))/i,
  /\b(?:please )?(?:find|see|check|review|open) (?:the |my |our |your )?(?:attached|attachment|enclosed)\b/i,
  /\battached (?:is|are|you(?:['’]ll| will)|please|the|my|our|file|files|document|documents|pdf|invoice|report|cv|resume|photo|photos|here|herewith|below)\b/i,
  /\b(?:is|are) (?:attached|enclosed)\b(?! (?:to|at|by|with)\b)/i, /\bin the attach(?:ment|ed)\b/i, /\battach kar (?:diya|di|raha|rahi|rahe)\b/i,
  /\b(?:adjunto|adjunta|adjuntos) (?:el|la|los|las|encontrar|mi|un|una)\b|\b(?:archivo|documento) adjunto\b/i, /\bci-joint|\bpièces? jointes?\b/i,
  /\b(?:im anhang|anbei|angehängt)\b/i, /\bem anexo\b|\bsegue anexo\b/i, /منسلک|مرفق/, /संलग्न|अटैच/
];
// Only the person's own words count, not the conversation quoted below them.
function ownWords(text) {
  const kept = [];
  for (const line of String(text || '').split(/\r\n|\r|\n/)) {
    if (/^\s*(?:On .{5,200} wrote:|From:\s|-{3,}\s*(?:Original|Forwarded) message|_{8,})/i.test(line)) break;
    if (!/^\s*>/.test(line)) kept.push(line);
  }
  return kept.join('\n');
}
function promisesAttachment(text) {
  return ownWords(text).split(/[.!?\n]+/).some(sentence => promises.some(pattern => pattern.test(sentence)) &&
    !/\b(?:no|not|isn['’]t|aren['’]t|without|nothing|forgot|later|yesterday|earlier|previous|last)\b/i.test(sentence) && !/\bwill attach|\bif\b/i.test(sentence));
}
module.exports = { hostOf, imitates, isMoneySite, isWebMail, promisesAttachment };
