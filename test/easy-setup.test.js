'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), vm = require('node:vm'), fs = require('node:fs'), path = require('node:path');
const { findLocalModels } = require('../src/ai/local-models');
const { explainConnection } = require('../src/ai/connection-diagnosis');
const { noteSession, describeTrials, checkMeeting } = require('../src/meetings/meeting-readiness');
const answer = value => ({ ok: true, status: 200, json: async () => value });

test('a running Ollama is found on this PC only and a model that reads pictures is recommended', async () => {
  const asked = [];
  const request = async (url, options = {}) => {
    asked.push(new URL(url).hostname);
    if (url.endsWith('11434/api/tags')) return answer({ models: [{ name: 'llama3.1:8b', size: 4.9e9 }, { name: 'qwen3-vl:4b', size: 3.3e9 }, { name: 'huge-vl:90b', size: 55e9 }, { name: 'nomic-embed-text', size: 3e8 }] });
    if (url.endsWith('/api/show')) { const { model } = JSON.parse(options.body); return answer({ capabilities: /embed/.test(model) ? ['embedding'] : /vl/.test(model) ? ['completion', 'vision'] : ['completion'] }); }
    throw Object.assign(new Error('fetch failed'), { code: 'ECONNREFUSED' });
  };
  const found = await findLocalModels({ request, memoryGb: 16 });
  assert.deepEqual([...new Set(asked)], ['127.0.0.1']);
  assert.deepEqual(found.servers[0].models.map(model => model.id), ['llama3.1:8b', 'qwen3-vl:4b', 'huge-vl:90b']);
  assert.equal(found.recommended.model, 'qwen3-vl:4b'); assert.equal(found.recommended.base, 'http://127.0.0.1:11434/v1');
});

test('without a server or a model the next step is named', async () => {
  const none = await findLocalModels({ request: async () => { throw Error('fetch failed'); }, memoryGb: 8 });
  assert.match(none.help, /Install Ollama.*ollama pull gemma3:4b/); assert.equal(none.recommended, null);
  assert.match((await findLocalModels({ request: async url => { if (url.includes('11434')) return answer({ models: [] }); throw Error('x'); }, memoryGb: 32 })).help, /no model yet.*qwen3-vl:8b/);
  const text = await findLocalModels({ request: async url => { if (url.endsWith('/api/v0/models')) return answer({ data: [{ id: 'phi', type: 'llm', state: 'loaded' }] }); throw Error('x'); } });
  assert.match(text.recommended.note, /cannot read pictures/);
});

test('connection errors say what to do', () => {
  for (const [text, provider, kind] of [['Groq rejected the API key or its permissions (HTTP 401).', 'groq', 'key'], ['HTTP 429', 'gemini', 'limit'], ['model not found (HTTP 404)', 'openai', 'model'],
    ['fetch failed', 'local', 'local'], ['getaddrinfo ENOTFOUND api.groq.com', 'groq', 'network'], ['unable to verify the first certificate', 'openai', 'proxy'], ['The request timed out', 'local', 'slow'], ['HTTP 503', 'gemini', 'busy']]) {
    const why = explainConnection(Error(text), provider); assert.equal(why.kind, kind, text); assert.ok(why.fix);
  }
  assert.match(explainConnection('fetch failed', 'local').fix, /Ollama or LM Studio/);
  assert.equal(explainConnection('odd').problem, 'odd');
});

test('a service counts as tried only for what really happened in a call', async () => {
  assert.match(describeTrials({})[0].text, /not tried in a real call/);
  assert.equal(noteSession({}, { provider: 'zoom', state: 'waiting', lines: [] }), null);
  let trials = noteSession({}, { provider: 'zoom', state: 'in-call', lines: [{ who: 'scold' }] }, 5);
  assert.deepEqual(trials, { zoom: { joined: 5 } }, 'its own introduction is not an answer');
  assert.equal(noteSession(trials, { provider: 'zoom', state: 'in-call', lines: [{ who: 'scold' }] }), null);
  trials = noteSession(trials, { provider: 'zoom', state: 'in-call', lines: [{ who: 'meeting' }, { who: 'scold' }] }, 6);
  assert.match(describeTrials(trials)[2].text, /joined, heard people, answered in a real call on this PC\. The rest/);
  const check = await checkMeeting({ findBrowser: async () => { throw Error('none'); }, destination: { hears: '' }, hasVoice: async () => { throw Error('no voice'); }, trials });
  assert.equal(check.ready, false); assert.equal(check.checks.filter(item => item.state === 'fix').length, 3);
});

test('independent reads run side by side while browser steps take turns', async () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'src/tasks/agent-tools.js'), 'utf8');
  const part = source.match(/const browserActionTypes[\s\S]*?(?=\/\/ "Act and report" still)/)[0], log = [];
  const slow = name => async () => { log.push('+' + name); await new Promise(resolve => setTimeout(resolve, 20)); log.push('-' + name); if (name === 'file') throw Error('missing'); return name; };
  const context = vm.createContext({ describeAgentStep: () => '', window: { fluffy: { findApps: slow('apps'), readFolderFile: slow('file'), connectors: slow('mail') } }, runBrowserAction: action => slow(action.type)() });
  vm.runInContext(part, context);
  const run = { acceptEarly: true, mode: 'act', early: [] };
  const steps = [{ tool: 'find_apps', args: {} }, { tool: 'read_folder_file', args: {} }, { tool: 'connector_read', args: {} }, { tool: 'browser_navigate', args: {} }, { tool: 'browser_read_page', args: {} }, { tool: 'find_apps', args: { query: 'b' } }];
  steps.forEach((step, index) => context.startEarlyStep(run, { index, step }));
  const results = await Promise.allSettled(run.early.map(item => item.promise));
  assert.deepEqual(log.slice(0, 4).sort(), ['+apps', '+file', '+mail', '+navigate']);
  assert.ok(log.indexOf('-navigate') < log.indexOf('+read'));
  assert.deepEqual(results.map(item => item.status), ['fulfilled', 'rejected', 'fulfilled', 'fulfilled', 'fulfilled', 'fulfilled'], 'one failed read does not stop the others');
});
