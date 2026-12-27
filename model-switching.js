'use strict';
// Switching between saved keys, models and providers. Most services count limits per
// model and account, so a used-up model rests only for the key that used it up.
const backupModels = {
  gemini: ['gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.1-flash-lite'],
  groq: ['qwen/qwen3.8-27b', 'openai/gpt-oss-120b'],
  openai: ['gpt-6-luna'],
  anthropic: ['claude-sonnet-5-6', 'claude-haiku-5-5']
};
const names = { openai: 'OpenAI', anthropic: 'Anthropic', gemini: 'Gemini', groq: 'Groq', compatible: 'your compatible service', local: 'the local model' };
const label = route => (names[route.provider] || route.provider) + ' · ' + route.model;

const modelName = route => route.provider + ':' + route.model;
const keyName = route => route.provider + '#' + (route.keyId || '');

class ModelSwitcher {
  constructor({ now = Date.now } = {}) { this.now = now; this.resting = new Map(); }
  until(route) {
    return Math.max(...[modelName(route), keyName(route), modelName(route) + '#' + (route.keyId || '')].map(name => this.resting.get(name) || 0));
  }
  // The chosen model with each of its keys, then its siblings, then other providers with
  // saved keys. Without automatic switching only the keys of the chosen model take turns.
  routes(settings, config, presets, configured = [], keys = {}) {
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
    const now = this.now(), ready = list.filter(route => this.until(route) <= now);
    // When everything rests, try whichever recovers first instead of refusing outright.
    return ready.length ? ready : list.sort((a, b) => this.until(a) - this.until(b)).slice(0, 2);
  }
  // Says what to leave out next: 'key' (this key), 'limit' (this model with this key),
  // 'model' (this model with any key), or '' when no other route would do better.
  failed(route, error, { image = false } = {}) {
    const message = String(error?.message || ''), status = error?.status || Number(message.match(/HTTP (\d{3})/)?.[1]) || 0;
    if (error?.code === 'MODEL_JSON_INVALID') return '';
    const rest = (name, ms) => this.resting.set(name, this.now() + ms);
    if ([401, 402, 403].includes(status) || status === 400 && /api key/i.test(message)) { rest(keyName(route), 600000); return 'key'; }
    if (status === 429) {
      rest(modelName(route) + '#' + (route.keyId || ''), Math.min(3600000, Math.max(5000, error.retryAfterMs || 30000)));
      return 'limit';
    }
    if (status === 404 || status === 400 && /model.*(?:not found|decommissioned|not supported|does not exist)/i.test(message)) rest(modelName(route), 3600000);
    else if ([408, 500, 502, 503, 504, 529].includes(status) || /could not reach|timed out|did not respond/i.test(message)) rest(modelName(route), 45000);
    // Models differ in image support and in how long a request they accept.
    else if (!(status === 413 || status === 400 && (image || /too large|token|context/i.test(message)) || /returned no text/i.test(message))) return '';
    return 'model';
  }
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
module.exports = { ModelSwitcher, retryAfterMs, label, modelName, keyName, backupModels };
