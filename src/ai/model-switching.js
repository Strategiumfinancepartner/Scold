'use strict';
// Switching between saved keys, models and providers. Most services count limits per
// model and account, so a used-up model rests only for the key that used it up.
const backupModels = {
  gemini: ['gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.1-flash-lite'],
  groq: ['qwen/qwen3.8-27b', 'openai/gpt-oss-120b'],
  openai: ['gpt-6-luna'],
  anthropic: ['claude-sonnet-5-6', 'claude-haiku-5-5']
};
// "Make free limits last": everyday requests start with the light Gemini model and then Groq. Hard ones
// start with the strongest model, so that its small daily limit goes to the tasks that need it.
const everyday = ['gemini:gemini-3.1-flash-lite', 'groq:qwen/qwen3.8-27b', 'groq:openai/gpt-oss-120b', 'gemini:gemini-3.7-flash', 'gemini:gemini-3.8-flash'];
const demanding = ['gemini:gemini-3.8-flash', 'gemini:gemini-3.7-flash', 'groq:qwen/qwen3.8-27b', 'gemini:gemini-3.1-flash-lite', 'groq:openai/gpt-oss-120b'];
const savesLimits = (settings, config) => settings.autoSwitch === true && settings.modelUse !== 'best' && ['gemini', 'groq'].includes(config.provider) && (backupModels[config.provider].includes(config.model));
const lightModels = { gemini: 'gemini-3.1-flash-lite', anthropic: 'claude-haiku-5-5' };
const names = { openai: 'OpenAI', anthropic: 'Anthropic', gemini: 'Gemini', groq: 'Groq', compatible: 'your compatible service', local: 'the local model' };
const label = route => (names[route.provider] || route.provider) + ' · ' + route.model;

const modelName = route => route.provider + ':' + route.model;
const keyName = route => route.provider + '#' + (route.keyId || '');

class ModelSwitcher {
  // `store` keeps long rests over a restart, so a model that is used up for the day is not asked again.
  constructor({ now = Date.now, store = null } = {}) {
    this.now = now; this.store = store; this.resting = new Map(); this.blind = new Set(); this.room = new Map();
    try { for (const [name, until] of Object.entries(store?.read() || {})) if (Number(until) > now() && until - now() <= 86400000) this.resting.set(name, Number(until)); } catch {}
  }
  rest(name, ms) {
    this.resting.set(name, this.now() + ms);
    if (ms < 60000 || !this.store) return;
    try { this.store.write(Object.fromEntries([...this.resting].filter(([, until]) => until - this.now() >= 60000))); } catch {}
  }
  // Groq reports how many tokens are left this minute. A request that cannot fit is not sent.
  learn(route, limits = {}) {
    const left = Number(limits.tokenRemaining), ms = resetMs(limits.tokenReset);
    if (Number.isFinite(left) && limits.tokenRemaining && ms) this.room.set(modelName(route) + '#' + (route.keyId || ''), { left, until: this.now() + ms });
  }
  // When a model can answer again: the earliest of the keys that were used with it.
  restOf(route) {
    const prefix = modelName(route) + '#', keys = [...this.resting].filter(([name]) => name.startsWith(prefix)).map(([, until]) => until);
    return Math.max(this.resting.get(modelName(route)) || 0, keys.length ? Math.min(...keys) : 0);
  }
  waitFor(route, tokens) {
    const room = this.room.get(modelName(route) + '#' + (route.keyId || ''));
    return room && room.until > this.now() && room.left < tokens ? room.until - this.now() : 0;
  }
  until(route) {
    return Math.max(...[modelName(route), keyName(route), modelName(route) + '#' + (route.keyId || '')].map(name => this.resting.get(name) || 0));
  }
  // The chosen model with each of its keys, then its siblings, then other providers with
  // saved keys. Without automatic switching only the keys of the chosen model take turns.
  routes(settings, config, presets, configured = [], keys = {}, { image = false, light = false, hard = false } = {}) {
    const list = [], add = (provider, model, base, mode) => {
      if (!model || list.some(item => item.provider === provider && item.model === model)) return;
      for (const item of keys[provider] || [{ id: '' }]) list.push({ provider, model, base, mode, keyId: item.id, key: item.value });
    };
    add(config.provider, config.model, config.base, config.mode);
    const others = settings.siblings ? [config.provider] : settings.autoSwitch === false ? [] : [config.provider, settings.fallbackProvider, 'gemini', 'groq', 'openai', 'anthropic'];
    for (const provider of new Set(others)) {
      const preset = presets[provider];
      if (!preset || !backupModels[provider]) continue;
      // A custom address may not have these models, and its key belongs to that address.
      if (provider === config.provider ? config.base !== preset.base : !configured.includes(provider)) continue;
      const remembered = provider === config.provider ? '' : settings.providerModels?.[provider];
      for (const model of [remembered, ...backupModels[provider]]) add(provider, model, preset.base, preset.mode);
    }
    // Only when the person uses one of the usual models; a model of their own choice does everything.
    const place = savesLimits(settings, config) && (hard ? demanding : everyday);
    if (place) list.sort((a, b) => (place.indexOf(modelName(a)) + 1 || 99) - (place.indexOf(modelName(b)) + 1 || 99));
    const small = place ? '' : lightModels[config.provider], chosen = item => item.provider === config.provider;
    if (light && small && small !== config.model && backupModels[config.provider].includes(config.model) && list.some(item => chosen(item) && item.model === small))
      list.sort((a, b) => (chosen(b) && b.model === small) - (chosen(a) && a.model === small));
    const now = this.now(), ready = list.filter(route => this.until(route) <= now && !(image && this.blind.has(modelName(route))));
    // When everything rests, try whichever recovers first instead of refusing outright.
    return ready.length ? ready : list.sort((a, b) => this.until(a) - this.until(b)).slice(0, 2);
  }
  // Says what to leave out next: 'key' (this key), 'limit' (this model with this key),
  // 'model' (this model with any key), or '' when no other route would do better.
  failed(route, error, { image = false } = {}) {
    const message = String(error?.message || ''), status = error?.status || Number(message.match(/HTTP (\d{3})/)?.[1]) || 0;
    if (error?.code === 'MODEL_JSON_INVALID') return '';
    const rest = (name, ms) => this.rest(name, ms);
    if ([401, 402, 403].includes(status) || status === 400 && /api key/i.test(message)) { rest(keyName(route), 600000); return 'key'; }
    // An OpenAI account without credit cannot use any of its models. Google words a daily limit the
    // same way, but there the other models still work.
    if (status === 429 && route.provider === 'openai' && /insufficient_quota|billing details/i.test(message)) { rest(keyName(route), 3600000); return 'key'; }
    if (status === 429) {
      const wait = error.daily ? Math.min(86400000, error.retryAfterMs || (route.provider === 'gemini' ? untilPacificMidnight(this.now()) : 600000))
        : Math.min(3600000, Math.max(5000, error.retryAfterMs || 30000));
      rest(modelName(route) + '#' + (route.keyId || ''), wait);
      return 'limit';
    }
    if (status === 404 || status === 400 && /model.*(?:not found|decommissioned|not supported|does not exist)/i.test(message)) rest(modelName(route), 3600000);
    else if ([408, 500, 502, 503, 504, 529].includes(status) || /could not reach|timed out|did not respond/i.test(message)) rest(modelName(route), 45000);
    // Models differ in image support and in how long a request they accept.
    else if (!(status === 413 || status === 400 && (image || /too large|token|context/i.test(message)) || /returned no text/i.test(message))) return '';
    // A model that cannot read pictures is not sent another one.
    if (image && status === 400) this.blind.add(modelName(route));
    return 'model';
  }
}
// "7.66s", "1m2.5s" and "450ms", as Groq writes them.
function resetMs(value) {
  const part = String(value || '').match(/^(?:(\d+)h)?(?:(\d+)m(?!s))?(?:([\d.]+)(ms|s))?$/);
  return part ? ((Number(part[1]) || 0) * 3600 + (Number(part[2]) || 0) * 60) * 1000 + (Number(part[3]) || 0) * (part[4] === 'ms' ? 1 : 1000) : 0;
}
// Google's daily limits start again at midnight in California.
function untilPacificMidnight(now) {
  const time = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hourCycle: 'h23', hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(now).map(item => [item.type, Number(item.value)]));
  return 86400000 - (time.hour * 3600 + time.minute * 60 + time.second) * 1000;
}
const isDailyLimit = data => /per.?day|\b[RT]PD\b/i.test(JSON.stringify(data?.error || ''));
// Roughly how many tokens a text needs. Urdu, Hindi and similar scripts need more than English.
const tokensIn = text => { const value = String(text || ''), other = (value.match(/[^\x00-\u024f]/g) || []).length; return Math.ceil((value.length - other) / 3.3 + other / 1.5); };
// Makes a request fit a small limit: older messages go first, then the middle of the longest one.
function fitMessages(messages, room) {
  const size = list => list.reduce((sum, item) => sum + tokensIn(item.content), 0), kept = messages.map(item => ({ ...item }));
  while (kept.length > 1 && size(kept) > room) kept.shift();
  const last = kept[0], needed = tokensIn(last?.content);
  if (last && needed > room && room > 300) {
    const keep = Math.floor(last.content.length * room / needed) - 40, head = Math.floor(keep * .6);
    last.content = last.content.slice(0, head) + '\n[Shortened to fit this model]\n' + last.content.slice(-(keep - head));
  }
  return kept;
}
// Google and Groq say when a used-up limit resets.
function retryAfterMs(response, data) {
  const header = Number(response?.headers?.get?.('retry-after'));
  if (Number.isFinite(header) && header > 0) return header * 1000;
  const detail = Number.parseFloat((Array.isArray(data?.error?.details) ? data.error.details : []).find(item => item?.retryDelay)?.retryDelay);
  if (Number.isFinite(detail) && detail > 0) return detail * 1000;
  const told = String(data?.error?.message || '').match(/try again in (?:(\d+)h)?(?:(\d+)m(?!s))?(?:([\d.]+)(ms|s))?/i);
  return told ? ((Number(told[1]) || 0) * 3600 + (Number(told[2]) || 0) * 60) * 1000 + (Number(told[3]) || 0) * (told[4] === 'ms' ? 1 : 1000) : 0;
}
module.exports = { isDailyLimit, tokensIn, fitMessages, ModelSwitcher, retryAfterMs, label, modelName, keyName, backupModels };
