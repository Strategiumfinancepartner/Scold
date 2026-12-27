'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID, createHash } = require('node:crypto');
const { renameWithRetry } = require('./rename-retry');

const MAX_KEYS = 10;
// Most specific first. Keys without a known beginning belong to the chosen provider.
const beginnings = [[/^sk-ant-/, 'anthropic'], [/^sk-or-/, 'compatible'], [/^gsk_/, 'groq'], [/^AIza/, 'gemini'], [/^sk-(?:proj|svcacct|admin)-/, 'openai']];
const providerOf = key => beginnings.find(([pattern]) => pattern.test(key))?.[1] || '';
const keyId = key => createHash('sha256').update(key).digest('hex').slice(0, 12);
const keyHint = key => key.length < 16 ? '••••' : key.slice(0, 4) + '…' + key.slice(-4);
const splitKeys = value => [...new Set(String(value || '').split(/[\s,;]+/).filter(Boolean))];

// Keep provider keys outside renderer storage and chat databases. A provider can hold
// several; the newest is used first and the others take over when it is used up.
class ProviderKeys {
  constructor(directory, secureStorage, providers) {
    this.directory = directory;
    this.secureStorage = secureStorage;
    this.providers = providers;
    this.pending = new Map();
  }
  file(provider) {
    if (provider === 'local' || !Object.hasOwn(this.providers, provider)) throw new Error('Unknown key provider.');
    return path.join(this.directory, 'provider-' + provider + '.bin');
  }
  configured(provider) { return fs.existsSync(this.file(provider)); }
  async change(provider, update) {
    const file = this.file(provider), previous = this.pending.get(provider) || Promise.resolve();
    const operation = previous.catch(() => {}).then(async () => {
      let current = [];
      // A damaged file must not stop a new key from being saved.
      try { current = await this.decrypt(file); } catch {}
      const keys = update(current);
      if (!keys.length) return fs.promises.rm(file, { force: true });
      // A single key keeps the older format, which earlier versions can also read.
      const encrypted = await this.secureStorage.encryptStringAsync(keys.length === 1 ? keys[0] : JSON.stringify({ keys }));
      await fs.promises.mkdir(this.directory, { recursive: true });
      const temporary = file + '.' + randomUUID() + '.tmp';
      try {
        await fs.promises.writeFile(temporary, encrypted, { mode: 0o600 });
        await renameWithRetry(temporary, file);
      } finally { await fs.promises.rm(temporary, { force: true }).catch(() => {}); }
    });
    this.pending.set(provider, operation);
    try { await operation; }
    finally { if (this.pending.get(provider) === operation) this.pending.delete(provider); }
  }
  async save(provider, value) {
    this.file(provider);
    const added = splitKeys(value);
    if (!added.length) throw new Error('Enter an API key to save.');
    // Leaving the field halfway through typing saves a beginning; the full key replaces it.
    await this.change(provider, current => [...added, ...current.filter(key => !added.some(item => item.startsWith(key)))].slice(0, MAX_KEYS));
  }
  // Saves pasted keys, each with the provider it belongs to. Returns those providers.
  async add(provider, value) {
    const groups = new Map(), known = id => Object.hasOwn(this.providers, id);
    for (const key of splitKeys(value)) {
      // A custom address may use keys that look like another service's.
      const found = provider === 'compatible' ? null : beginnings.find(([pattern, id]) => pattern.test(key) && known(id))?.[1];
      groups.set(found || provider, [...(groups.get(found || provider) || []), key]);
    }
    if (!groups.size) throw new Error('Enter an API key to save.');
    for (const [id, keys] of groups) await this.save(id, keys.join('\n'));
    return [...groups.keys()];
  }
  async remove(provider, id) { await this.change(provider, current => current.filter(key => keyId(key) !== id)); }
  async decrypt(file) {
    if (!fs.existsSync(file)) return [];
    const text = (await this.secureStorage.decryptStringAsync(await fs.promises.readFile(file))).result;
    if (!text.startsWith('{')) return [text];
    return JSON.parse(text).keys;
  }
  async readAll(provider) {
    if (provider === 'local') return [''];
    const file = this.file(provider);
    await this.pending.get(provider);
    if (!fs.existsSync(file)) throw new Error('Add an API key for the selected provider in Settings.');
    try { return await this.decrypt(file); }
    catch { throw new Error('The saved API key could not be read by Windows. Open Settings and save it again.'); }
  }
  async read(provider) { return (await this.readAll(provider))[0]; }
  // For Settings: enough to tell keys apart, never the key itself.
  async describe() {
    const result = [];
    for (const provider of Object.keys(this.providers)) {
      if (provider === 'local' || !this.configured(provider)) continue;
      try { for (const key of await this.readAll(provider)) result.push({ provider, id: keyId(key), hint: keyHint(key) }); }
      catch { result.push({ provider, id: '', hint: 'could not be read, save it again' }); }
    }
    return result;
  }
}
module.exports = { ProviderKeys, keyId, keyHint, providerOf, splitKeys, MAX_KEYS };
