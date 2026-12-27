const presets = {
  openai: { base: 'https://api.openai.com/v1', mode: 'responses', model: 'gpt-6-luna' },
  anthropic: { base: 'https://api.anthropic.com/v1', mode: 'messages', model: 'claude-sonnet-5-6' },
  gemini: { base: 'https://generativelanguage.googleapis.com/v1beta', mode: 'generate-content', model: 'gemini-3.8-flash' },
  groq: { base: 'https://api.groq.com/openai/v1', mode: 'chat-completions', model: 'qwen/qwen3.8-27b' },
  compatible: { base: 'https://openrouter.ai/api/v1', mode: 'chat-completions', model: '' },
  local: { base: 'http://127.0.0.1:11434/v1', mode: 'chat-completions', model: '' }
};
const { readModelStream } = require('./model-stream');
const { tuningFor, outputLimit, mentionsTuning, refuseTuning } = require('./model-tuning');
const { usageFromResponse } = require('./quality-metrics');
const { ProviderHealth, isTemporaryFailure } = require('./provider-health');
const { isDailyLimit, tokensIn, fitMessages, ModelSwitcher, retryAfterMs, label, modelName, keyName } = require('./model-switching');
const { keyId } = require('../main/provider-keys');
const providerHealth = new ProviderHealth();
let switcher = new ModelSwitcher();
let modelObserver = null;
let fallbackKeyProvider = null;
let configuredProviders = () => [];
function setModelObserver(observer) { modelObserver = observer; }
let savedKeys = async () => [];
function setFallbackKeyProvider(provider, configured = () => [], keys = async () => [], store = null) {
  fallbackKeyProvider = provider; configuredProviders = configured; savedKeys = keys; switcher = new ModelSwitcher({ store });
}

const MAX_RETRIES = 2;
const REQUEST_TIMEOUT_MS = 90000;
// Online models usually begin a short streamed answer within 1 to 3 seconds. One that stays silent this long is stuck, so ask again.
const SILENT_MS = 8000;
const quickAnswer = (provider, options) => !!options.onDelta && ['none', 'low'].includes(options.reasoningEffort) && !['local', 'compatible'].includes(provider);
const RETRYABLE_STATUS = new Set([408, 429, 500, 502, 503, 504, 529]);
const RATE_LIMIT_HEADERS = {
  retryAfter: 'retry-after',
  requestLimit: 'x-ratelimit-limit-requests',
  requestRemaining: 'x-ratelimit-remaining-requests',
  requestReset: 'x-ratelimit-reset-requests',
  tokenLimit: 'x-ratelimit-limit-tokens',
  tokenRemaining: 'x-ratelimit-remaining-tokens',
  tokenReset: 'x-ratelimit-reset-tokens'
};

// Groq's free plan counts tokens per minute, and one request may not be larger than that. The real
// number for this key comes with every answer; until then, assume the usual free limit.
let groqTokens = 8000;
const groqTokenLimit = () => groqTokens;
function learnGroqLimit(value) { const limit = Number(value); if (Number.isFinite(limit) && limit >= 1000) groqTokens = limit; }
function rateLimitHeaders(response) {
  const result = {};
  for (const [key, header] of Object.entries(RATE_LIMIT_HEADERS)) {
    let value = '';
    try { value = String(response?.headers?.get?.(header) || '').trim(); } catch {}
    if (value && value.length <= 64 && /^[\w .:-]+$/.test(value)) result[key] = value;
  }
  return result;
}

function providerConfig(settings = {}) {
  const provider = Object.hasOwn(presets, settings.provider) ? settings.provider : 'openai';
  const preset = presets[provider];
  const base = ['anthropic', 'gemini'].includes(provider)
    ? preset.base
    : String(settings.apiBase || preset.base).replace(/\/+$/, '').replace(/\/(responses|chat\/completions)$/, '');
  const mode = provider === 'anthropic' ? 'messages'
    : provider === 'gemini' ? 'generate-content'
      : ['groq', 'local', 'compatible'].includes(provider) || settings.apiMode === 'chat-completions'
        ? 'chat-completions' : 'responses';
  return { provider, base, mode, model: String(settings.model || preset.model).trim() };
}

// The order in which models are tried, and until when each one rests. For Settings.
function switchingOrder(settings) {
  const now = Date.now(), seen = new Map(), config = providerConfig(settings);
  const all = new ModelSwitcher().routes({ ...settings, autoSwitch: true }, config, presets, configuredProviders());
  for (const route of all) if (route.provider !== config.provider || configuredProviders().includes(route.provider)) {
    // With several keys a model rests only when all of its keys do; that is not known here, so only full rests show.
    const until = switcher.restOf(route);
    seen.set(label(route), until > now ? until : 0);
  }
  return [...seen].map(([name, until]) => ({ name, until }));
}
// Every service that may receive a request, for the places that ask before sharing.
function providerDestinations(settings) {
  const config = providerConfig(settings), first = providerDestination(settings);
  const routes = settings.autoSwitch ? new ModelSwitcher().routes(settings, config, presets, configuredProviders()).map(route => new URL(route.base).host)
    : presets[settings.fallbackProvider] ? [new URL(presets[settings.fallbackProvider].base).host] : [];
  return [...new Set([first, ...routes])].join(', ');
}
function providerDestination(settings) {
  return new URL(providerConfig(settings).base).host;
}

function retryDelay(response, attempt) {
  const value = response?.headers?.get?.('retry-after');
  if (value) {
    const seconds = Number(value);
    const dateDelay = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(value) - Date.now();
    if (Number.isFinite(dateDelay) && dateDelay > 0) return Math.min(15000, dateDelay);
  }
  const base = Math.min(8000, 1000 * (2 ** attempt));
  return Math.round(base * (0.8 + Math.random() * 0.4));
}

async function shortGroqRateLimitDelay(response) {
  let wait = null;
  const header = response.headers?.get?.('retry-after');
  if (header && /^\d+(\.\d+)?$/.test(header)) wait = Number(header) * 1000;
  if (wait == null && typeof response.clone === 'function') {
    const data = await response.clone().json().catch(() => ({}));
    const message = String(data?.error?.message || '');
    const limit = Number(message.match(/\bLimit\s+(\d+)/i)?.[1]);
    const requested = Number(message.match(/\bRequested\s+(\d+)/i)?.[1]);
    if (limit && requested > limit) return null;
    const retry = message.match(/try again in ([\d.]+)(ms|s)\b/i);
    if (retry) wait = Number(retry[1]) * (retry[2].toLowerCase() === 's' ? 1000 : 1);
  }
  return Number.isFinite(wait) && wait >= 0 && wait <= 6000 ? Math.ceil(wait) + 100 : null;
}

function formatProviderError(provider, status, data = {}) {
  const message = String(data?.error?.message || data?.message || '').trim();
  const detail = message || 'The provider did not return an explanation.';
  const normalized = detail.toLowerCase();
  const name = provider === 'gemini' ? 'Gemini' : String(provider || 'AI provider');
  if (status === 503 || status === 529 || /currently experiencing high demand|model is overloaded|temporarily overloaded/.test(normalized)) {
    return name + ' is temporarily at capacity (HTTP ' + status + '). The request did not complete. Check the current task progress before retrying with a fresh preview or choosing another provider in Settings.';
  }
  if (status === 429) {
    if (provider === 'groq' && /per minute|\bTPM\b|\bRPM\b/i.test(detail)) return 'Groq’s limit per minute is used up (HTTP 429). Your daily limit can still be fine. Wait a minute, or add a free Gemini key in Settings so that Scold can switch by itself. Provider message: ' + detail;
    return name + ' returned HTTP 429 (rate or quota limit). Check the current task progress and provider usage before retrying. Provider message: ' + detail;
  }
  if (status === 401 || status === 403) {
    return name + ' rejected the API key or its permissions (HTTP ' + status + '). Check the key and project access in Settings. ' + detail;
  }
  return detail + ' (HTTP ' + status + ').';
}

function abortableDelay(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new Error('Request cancelled.'));
    const timer = setTimeout(done, ms);
    function done() {
      signal?.removeEventListener('abort', aborted);
      resolve();
    }
    function aborted() {
      clearTimeout(timer);
      signal?.removeEventListener('abort', aborted);
      reject(new Error('Request cancelled.'));
    }
    signal?.addEventListener('abort', aborted, { once: true });
  });
}

function modelFetch(endpoint, options) {
  // Electron's network stack uses the Windows system proxy and reuses its session.
  if (process.versions.electron && process.type === 'browser') {
    const { app, net } = require('electron');
    if (app?.isReady() && net?.fetch) return net.fetch(endpoint, { ...options, credentials: 'omit' });
  }
  return globalThis.fetch(endpoint, options);
}

async function fetchWithRetry(endpoint, options, signal, interactiveGroq = false, onAttempt = null, preferFallback = false, timeoutMs = REQUEST_TIMEOUT_MS, silentMs = 0) {
  const retries = interactiveGroq ? 1 : MAX_RETRIES;
  for (let attempt = 0; attempt <= retries; attempt++) {
    onAttempt?.({ attempt, phase: 'start' });
    if (signal?.aborted) throw new Error('Request cancelled.');
    const controller = new AbortController();
    const forwardAbort = () => controller.abort();
    signal?.addEventListener('abort', forwardAbort, { once: true });
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, silentMs && attempt === 0 ? Math.min(silentMs, timeoutMs) : timeoutMs);
    try {
      const requestSignal = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal;
      const response = await modelFetch(endpoint, { ...options, signal: requestSignal });
      onAttempt?.({ attempt, phase: 'response', status: response.status, rateLimits: rateLimitHeaders(response) });
      if (response.ok || !RETRYABLE_STATUS.has(response.status) || attempt === retries || preferFallback) return response;
      let delay = retryDelay(response, attempt);
      // Retry one short, explicitly reported wait. Longer or unknown waits are
      // surfaced immediately and cancellation also interrupts the wait.
      if (!interactiveGroq && response.status === 429) {
        const wait = retryAfterMs(response, await response.clone?.().json().catch(() => ({})));
        if (wait > 15000) return response;
        delay = Math.max(delay, wait);
      }
      if (interactiveGroq && response.status === 429) {
        delay = await shortGroqRateLimitDelay(response);
        if (delay == null) return response;
      }
      onAttempt?.({ attempt, phase: 'retry', status: response.status, waitMs: delay });
      try { await response.body?.cancel(); } catch {}
      await abortableDelay(delay, signal);
    } catch (error) {
      onAttempt?.({ attempt, phase: 'transport-error', kind: signal?.aborted ? 'cancelled' : timedOut ? 'timeout' : 'network' });
      if (signal?.aborted) throw new Error('Request cancelled.');
      if (timedOut && silentMs && attempt === 0) continue;
      if (preferFallback) throw new Error(timedOut ? 'The model provider timed out.' : 'Could not reach the model provider: ' + (error.message || 'network error'));
      if (timedOut && attempt === retries) {
        throw new Error('The model provider timed out after 90 seconds. Retry the task or switch providers.');
      }
      if (!timedOut && attempt === retries) {
        throw new Error('Could not reach the model provider: ' + (error.message || 'network error'));
      }
      await abortableDelay(interactiveGroq ? 500 : Math.min(8000, 1000 * (2 ** attempt)), signal);
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', forwardAbort);
    }
  }
  throw new Error('The model provider could not complete the request.');
}

async function requestModelCore(settings, key, instructions, messages, image = null, signal = null, options = {}) {
  const { provider, base, mode, model } = providerConfig(settings);
  if (!model) throw new Error('Choose a model in Settings first.');
  if (provider !== 'local' && !key) throw new Error('Add an API key for the selected provider in Settings.');
  const root = base.endsWith('/v1') ? base : `${base}/v1`;
  const headers = { 'Content-Type': 'application/json' };
  // Qwen's Groq on-demand tier can reserve the requested output budget against
  // its output-token rate limit. Bound calls that do not need a larger reply.
  const maxOutput = Number.isInteger(options.maxOutputTokens) && options.maxOutputTokens > 0
    ? options.maxOutputTokens : provider === 'groq' ? 512 : null;
  const tuning = tuningFor(provider, model, options.reasoningEffort, base === presets.openai.base && mode === 'responses');
  const limit = outputLimit(tuning, maxOutput);
  let endpoint, body;
  const turns = [];
  for (const item of messages) {
    const role = item.role === 'assistant' ? 'assistant' : 'user';
    const content = String(item.content || '');
    if (!turns.length && role === 'assistant') continue;
    if (turns.at(-1)?.role === role) turns.at(-1).content += `\n\n${content}`;
    else turns.push({ role, content });
  }
  if (!turns.length || turns.at(-1).role !== 'user') throw new Error('A user request is required.');
  const match = image && String(image).match(/^data:(image\/(?:png|jpeg|webp));base64,(.+)$/s);
  if (image && !match) throw new Error('The window preview has an unsupported image format.');
  if (provider === 'anthropic') {
    endpoint = `${base}/messages`;
    headers['x-api-key'] = key;
    headers['anthropic-version'] = '2023-06-01';
    const converted = turns.map(item => ({ role: item.role, content: item.content }));
    if (match) {
      const last = converted.at(-1);
      last.content = [{ type: 'text', text: last.content }, { type: 'image', source: { type: 'base64', media_type: match[1], data: match[2] } }];
    }
    // The instructions repeat on every step, so let the provider reuse them.
    body = { model, max_tokens: limit || (tuning.thinks ? 16000 : 4096),
      system: [{ type: 'text', text: instructions, cache_control: { type: 'ephemeral' } }], messages: converted, ...tuning.body };
  } else if (provider === 'gemini') {
    endpoint = `${base}/models/${encodeURIComponent(model.replace(/^models\//, ''))}:generateContent`;
    headers['x-goog-api-key'] = key;
    const contents = turns.map(item => ({ role: item.role === 'assistant' ? 'model' : 'user', parts: [{ text: item.content }] }));
    if (match) contents.at(-1).parts.push({ inlineData: { mimeType: match[1], data: match[2] } });
    body = { systemInstruction: { parts: [{ text: instructions }] }, contents };
    if (options.responseFormat === 'json' || maxOutput || tuning.body.thinkingConfig) body.generationConfig = {
      ...tuning.body,
      ...(options.responseFormat === 'json' ? { responseMimeType: 'application/json' } : {}),
      ...(limit ? { maxOutputTokens: limit } : {})
    };
  } else {
    endpoint = mode === 'responses' ? `${root}/responses` : `${root}/chat/completions`;
    if (key) headers.Authorization = `Bearer ${key}`;
    const converted = turns.map(item => ({ ...item }));
    if (match) {
      const last = converted.at(-1);
      last.content = mode === 'responses'
        ? [{ type: 'input_text', text: last.content }, { type: 'input_image', image_url: image }]
        : [{ type: 'text', text: last.content }, { type: 'image_url', image_url: { url: image } }];
    }
    body = mode === 'responses'
      ? { model, instructions, input: converted }
      : { model, messages: [{ role: 'system', content: instructions }, ...converted] };
    if (maxOutput) body[mode === 'responses' ? 'max_output_tokens' : 'max_tokens'] = limit;
    Object.assign(body, tuning.body);
    if (provider === 'groq' && mode === 'chat-completions') {
      if (options.responseFormat === 'json') body.response_format = { type: 'json_object' };
      // These options belong to Qwen 3.8. Other Groq models have different controls.
      if (model === 'qwen/qwen3.8-27b' && ['none', 'low', 'medium', 'high'].includes(options.reasoningEffort)) {
        body.reasoning_effort = options.reasoningEffort;
        body.reasoning_format = 'hidden';
      }
    }
  }

  const streaming = typeof options.onDelta === 'function';
  if (streaming && provider === 'gemini') endpoint = endpoint.replace(/:generateContent$/, ':streamGenerateContent?alt=sse');
  else if (streaming) {
    body.stream = true;
    if (provider === 'groq') body.stream_options = { include_usage: true };
  }
  const priorAttempts = options._attemptCount || 0;
  const response = await fetchWithRetry(endpoint, { method: 'POST', headers, body: JSON.stringify(body) }, signal, provider === 'groq', event => {
    if (event.phase === 'start') {
      options._attemptCount = priorAttempts + event.attempt + 1;
      if (options._trace) options._trace.calls++;
    } else if (event.phase === 'response') {
      if (provider === 'groq' && base === presets.groq.base) { learnGroqLimit(event.rateLimits?.tokenLimit); options._onLimits?.(event.rateLimits); }
      options._trace?.httpStatuses.push(event.status);
      options._trace?.responseDetails.push({ status: event.status, rateLimits: event.rateLimits || {} });
    }
    else if (event.phase === 'retry') options._trace?.retryWaitMs.push(event.waitMs || 0);
    else if (event.phase === 'transport-error') options._trace?.transportErrors.push(event.kind);
  }, options._switching || Boolean(settings.fallbackProvider && settings.fallbackProvider !== provider), options._switching || REQUEST_TIMEOUT_MS, options._moreRoutes || !quickAnswer(provider, options) ? 0 : options._silentMs || SILENT_MS);
  if (streaming && response.ok && response.body?.getReader) {
    try {
      return await readModelStream(response.body, options.onDelta, data => {
        const usage = usageFromResponse(data);
        options._trace.inputTokens += usage.inputTokens;
        options._trace.outputTokens += usage.outputTokens;
        if (usage.cost != null) options._trace.cost = (options._trace.cost || 0) + usage.cost;
      });
    }
    catch (error) {
      // Streaming is an optional display optimization. Retry once without it
      // (some compatible and local servers do not stream) before any plan is executed, while honoring cancellation and deadlines.
      if (error.code === 'MODEL_STREAM_ERROR' && !signal?.aborted) {
        const retryOptions = { ...options, onDelta: undefined };
        try { return await requestModelCore(settings, key, instructions, messages, image, signal, retryOptions); }
        finally { options._attemptCount = retryOptions._attemptCount; }
      }
      throw error;
    }
  }
  const data = await response.json().catch(() => ({}));
  if (options._trace && response.ok) {
    const usage = usageFromResponse(data);
    options._trace.inputTokens += usage.inputTokens;
    options._trace.outputTokens += usage.outputTokens;
    if (usage.cost != null) options._trace.cost = (options._trace.cost || 0) + usage.cost;
  }
  // A model that does not accept the thinking control still gets the request, once, without it.
  if (response.status === 400 && Object.keys(tuning.body).length && mentionsTuning(data?.error?.message) && !signal?.aborted) {
    refuseTuning(tuning.key);
    return requestModelCore(settings, key, instructions, messages, image, signal, options);
  }
  if (!response.ok) {
    const error = new Error(formatProviderError(provider, response.status, data));
    error.status = response.status; error.retryAfterMs = retryAfterMs(response, data);
    error.daily = response.status === 429 && isDailyLimit(data);
    if (provider === 'groq') {
      const detail = String(data?.error?.message || ''), limit = detail.match(/tokens per minute[^:]*: Limit (\d+)/i)?.[1];
      if (limit) learnGroqLimit(limit);
      error.tooLarge = response.status === 413 || !!limit && Number(detail.match(/Requested (\d+)/i)?.[1]) > Number(limit);
    }
    if (provider === 'groq' && response.status === 400 &&
        (data?.error?.code === 'json_validate_failed' || /failed to validate json/i.test(String(data?.error?.message || '')))) {
      error.code = 'MODEL_JSON_INVALID';
    }
    throw error;
  }
  const output = data.output_text || data.choices?.[0]?.message?.content ||
    (data.content || []).filter(item => item.type === 'text').map(item => item.text).join('\n') ||
    (data.candidates?.[0]?.content?.parts || []).filter(item => !item.thought).map(item => item.text || '').join('\n') ||
    (data.output || []).flatMap(item => item.content || []).filter(item => item.type === 'output_text').map(item => item.text).join('\n');
  if (!output && data.stop_reason === 'refusal') throw new Error('The model declined this request. Rephrase it or choose another model in Settings.');
  if (!output) throw new Error('The model returned no text. Check the model and its input capabilities.');
  return output;
}

async function requestModel(settings, key, instructions, messages, image = null, signal = null, options = {}) {
  const started = Date.now();
  const trace = { calls: 0, inputTokens: 0, outputTokens: 0, cost: null, provider: settings.provider,
    httpStatuses: [], responseDetails: [], retryWaitMs: [], transportErrors: [] };
  options = { ...options, _trace: trace };
  const target = settings.autoSwitch ? '' : String(settings.fallbackProvider || '');
  const canFallback = Boolean(target && target !== settings.provider && presets[target] && fallbackKeyProvider);
  const healthKey = JSON.stringify(providerConfig(settings));
  let success = false;
  try {
    const own = options.onlyThisKey || !fallbackKeyProvider ? [key] : await keysFor(settings.provider, key);
    // Groq's free limits are small and counted per model, so its second model helps out even when
    // switching is off. The text stays with Groq.
    const siblings = (settings.provider === 'groq' || settings.sameService) && !settings.roleModels?.[settings.provider]?.deep && providerConfig(settings).base === presets[settings.provider].base;
    if ((settings.autoSwitch || siblings && !canFallback) && fallbackKeyProvider && !options.onlyThisKey) {
      const result = await requestWithSwitching(settings, own, instructions, messages, image, signal, options, trace);
      success = true;
      return result;
    }
    let primaryError;
    if (!canFallback || providerHealth.available(healthKey)) {
      try {
        const result = own.length > 1
          ? await requestWithSwitching({ ...settings, autoSwitch: false }, own, instructions, messages, image, signal, options, trace)
          : await requestModelWithDeadline(settings, key, instructions, messages, image, signal, options);
        providerHealth.success(healthKey);
        success = true;
        return result;
      } catch (error) {
        primaryError = error;
        if (signal?.aborted || !isTemporaryFailure(error) || !canFallback) throw error;
        providerHealth.failure(healthKey);
      }
    } else primaryError = new Error('The primary provider is temporarily unavailable.');
    const next = presets[target];
    const fallback = { ...settings, provider: target, model: next.model, apiBase: next.base, apiMode: next.mode, fallbackProvider: '' };
    const fallbackKey = await fallbackKeyProvider(target);
    if (!fallbackKey && target !== 'local') throw primaryError;
    const result = await requestModelWithDeadline(fallback, fallbackKey, instructions, messages, image, signal,
      { ...options, _attemptCount: 0 });
    success = true;
    trace.provider = target;
    options.onProviderFallback?.(target);
    return result;
  } finally {
    try { modelObserver?.({ provider: trace.provider, task: options.task || 'model',
      taskId: String(options.taskId || '').slice(0,100), ms: Date.now() - started, success,
      calls: trace.calls, retries: Math.max(0, trace.calls - 1), cost: trace.cost,
      costComplete: success && trace.calls === 1 && trace.cost != null,
      httpStatuses: trace.httpStatuses, responseDetails: trace.responseDetails,
      retryWaitMs: trace.retryWaitMs, transportErrors: trace.transportErrors,
      inputTokens: trace.inputTokens, outputTokens: trace.outputTokens }); } catch {}
  }
}
// Short yes-or-no checks. A provider's small model does them well, which saves the main model's daily limit for plans.
const lightTasks = new Set(['risk-decision', 'tool-verification']);
// The key the caller read comes first, then the others saved for that provider.
async function keysFor(provider, first) {
  let saved = [];
  try { saved = await savedKeys(provider); } catch {}
  return [...new Set([first, ...saved])].filter(value => value || provider === 'local');
}
async function requestWithSwitching(settings, own, instructions, messages, image, signal, options, trace) {
  const config = providerConfig(settings), configured = settings.autoSwitch ? configuredProviders() : [], keys = {};
  for (const provider of new Set([config.provider, ...configured])) {
    let list = own;
    if (provider !== config.provider) {
      try { list = await keysFor(provider, await fallbackKeyProvider(provider)); } catch { list = []; }
    }
    keys[provider] = list.map(value => ({ id: value && keyId(value), value }));
  }
  const routes = switcher.routes(settings.autoSwitch ? settings : { ...settings, siblings: true }, config, presets, configured, keys, { image: !!image, light: lightTasks.has(options.task), hard: options.hard === true }), failures = [], skip = new Set();
  if (!routes.length) throw new Error('Add an API key for the selected provider in Settings.');
  let shown = false;
  for (const [index, route] of routes.entries()) {
    if (signal?.aborted) throw new Error('Request cancelled.');
    if (skip.has(modelName(route)) || skip.has(keyName(route))) continue;
    const last = index === routes.length - 1, short = options.maxOutputTokens <= 1024 || options.onDelta;
    const attempt = { ...options, _attemptCount: 0,
      // A silent model should not hold everything up while another is ready.
      _moreRoutes: !last, _switching: last ? REQUEST_TIMEOUT_MS : quickAnswer(route.provider, options) ? /flash-lite/.test(route.model) ? 5000 : SILENT_MS : short ? 15000 : 45000,
      // Groq reserves its limit from this number, and its small default cuts plans short.
      ...(route.provider === 'groq' && !options.maxOutputTokens ? { maxOutputTokens: 1536 } : {}),
      // Never mix the text of two models in one visible reply.
      onDelta: options.onDelta && !shown ? (...parts) => { shown = true; return options.onDelta(...parts); } : undefined };
    let sent = messages;
    if (route.provider === 'groq' && route.base === presets.groq.base) {
      attempt._onLimits = limits => switcher.learn(route, limits);
      // A long request made for Gemini still has to fit Groq's small limit.
      const fixed = tokensIn(instructions) + (attempt.maxOutputTokens || 0) + (tuningFor('groq', route.model).headroom || 0) + 300;
      sent = fitMessages(messages, groqTokenLimit() - fixed);
      const wait = switcher.waitFor(route, Math.min(groqTokenLimit(), fixed + sent.reduce((sum, item) => sum + tokensIn(item.content), 0)));
      if (wait && !last) {
        failures.push({ route, reason: 'limit', error: Object.assign(new Error('Groq’s limit per minute is used up (HTTP 429).'), { status: 429, retryAfterMs: wait }) });
        continue;
      }
    }
    try {
      const result = await requestModelWithDeadline({ ...settings, autoSwitch: false, fallbackProvider: '', provider: route.provider, model: route.model,
        apiBase: route.base, apiMode: route.mode }, route.key, instructions, sent, image, signal, attempt);
      trace.provider = route.provider;
      if (failures.length && (route.provider !== config.provider || route.model !== config.model)) options.onProviderFallback?.(label(route));
      return result;
    } catch (error) {
      const reason = signal?.aborted ? '' : switcher.failed(route, error, { image: !!image });
      if (!reason) throw error;
      if (reason === 'key') skip.add(keyName(route)); else if (reason === 'model') skip.add(modelName(route));
      failures.push({ route, error, reason });
    }
  }
  // Everything else is used up, but one service only stayed silent or was busy: ask that one once more.
  const quiet = item => [500, 502, 503, 504, 529].includes(item.error.status) || /could not reach|timed out|did not respond/i.test(item.error.message);
  if (failures.length > 1 && failures.some(quiet) && failures.some(item => item.reason === 'limit') && !options._waited && !shown) {
    for (const item of failures.filter(quiet)) switcher.resting.delete(modelName(item.route));
    await abortableDelay(500, signal);
    return requestWithSwitching(settings, own, instructions, messages, image, signal, { ...options, _waited: true }, trace);
  }
  // A limit per minute refills soon. Waiting a few seconds beats giving up.
  const wait = Math.min(...failures.filter(item => item.reason === 'limit' && item.error.retryAfterMs > 0).map(item => item.error.retryAfterMs));
  if (wait <= 25000 && !options._waited && !shown) {
    options.onWaiting?.(wait);
    await abortableDelay(wait + 250, signal);
    return requestWithSwitching(settings, own, instructions, messages, image, signal, { ...options, _waited: true }, trace);
  }
  if (failures.length === 1) throw failures[0].error;
  const lines = failures.map(item => label(item.route) + ': ' + (item.reason === 'limit' ? 'limit reached' : item.reason === 'key' ? 'the key was not accepted'
    : item.error.status ? 'HTTP ' + item.error.status : 'no answer'));
  throw new Error('None of your connected AI models could answer. ' + [...new Set(lines)].join('; ') +
    '. Wait a minute, or add another key in Settings.' + (failures.some(item => item.reason === 'limit') ? ' (HTTP 429)' : ''));
}
async function requestModelWithDeadline(settings, key, instructions, messages, image = null, signal = null, options = {}) {
  const deadline = Number(options.deadlineMs);
  if (!Number.isFinite(deadline) || deadline <= 0) return requestModelCore(settings, key, instructions, messages, image, signal, options);
  if (signal?.aborted) throw new Error('Request cancelled.');
  const controller = new AbortController();
  let expired = false;
  const abort = () => controller.abort();
  signal?.addEventListener('abort', abort, { once: true });
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      expired = true;
      controller.abort();
      reject(new Error('The model did not respond within ' + Math.round(deadline / 1000) + ' seconds. Retry or choose another model in Settings.'));
    }, deadline);
  });
  try {
    return await Promise.race([requestModelCore(settings, key, instructions, messages, image, controller.signal, options), timeout]);
  } catch (error) {
    if (expired) throw new Error('The model did not respond within ' + Math.round(deadline / 1000) + ' seconds. Retry or choose another model in Settings.');
    throw error;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}

// Open the connection while the person is still typing or speaking. Sends no request, key or text.
let warmed = { origin: '', at: 0 };
function warmConnection(settings, session, now = Date.now()) {
  const config = providerConfig(settings), first = settings.autoSwitch ? switcher.routes(settings, config, presets, configuredProviders())[0] : null;
  const origin = new URL((first || config).base).origin;
  if (!origin.startsWith('https:') || (warmed.origin === origin && now - warmed.at < 20000)) return false;
  warmed = { origin, at: now };
  session.preconnect({ url: origin, numSockets: 1 });
  return true;
}

module.exports = { switchingOrder, groqTokenLimit, modelFetch, warmConnection, presets, providerConfig, providerDestination, providerDestinations, requestModel, setModelObserver, setFallbackKeyProvider,
  formatProviderError, MAX_RETRIES, REQUEST_TIMEOUT_MS };
