'use strict';
// Finds model servers that already run on this PC, so no address or model name has to be typed.
// It only ever asks this computer.
const servers = [
  { name: 'Ollama', base: 'http://127.0.0.1:11434' },
  { name: 'LM Studio', base: 'http://127.0.0.1:1234' }
];
const seesByName = /(?:^|[/:_-])(?:llava|bakllava|moondream|minicpm-?v|gemma-?[34]|pixtral|granite.*vision|mistral-small3|llama-?(?:3\.2-vision|4))|(?:-|\d|\b)vl(?:\b|[:-])|vision/i;

async function read(request, url, body) {
  const response = await request(url, { method: body ? 'POST' : 'GET', redirect: 'error', signal: AbortSignal.timeout(2500), ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) });
  if (!response.ok) throw new Error('HTTP ' + response.status);
  return response.json();
}
async function ollama(request, base) {
  const { models = [] } = await read(request, base + '/api/tags');
  return Promise.all(models.slice(0, 30).map(async item => {
    const id = String(item.name || item.model || ''), about = await read(request, base + '/api/show', { model: id }).catch(() => ({}));
    const can = Array.isArray(about.capabilities) ? about.capabilities : null;
    return { id, sizeGb: Math.round((Number(item.size) || 0) / 1e8) / 10, vision: can ? can.includes('vision') : seesByName.test(id), chat: can ? can.includes('completion') : !/embed/i.test(id) };
  }));
}
async function lmStudio(request, base) {
  try {
    const { data = [] } = await read(request, base + '/api/v0/models');
    return data.slice(0, 30).map(item => ({ id: String(item.id || ''), sizeGb: 0, vision: item.type === 'vlm', chat: ['vlm', 'llm'].includes(item.type), loaded: item.state === 'loaded' }));
  } catch {
    const { data = [] } = await read(request, base + '/v1/models');
    return data.slice(0, 30).map(item => ({ id: String(item.id || ''), sizeGb: 0, vision: seesByName.test(String(item.id)), chat: !/embed/i.test(String(item.id)) }));
  }
}
// A model that can read pictures comes first, because desktop tasks need one. Then one that fits in memory.
function recommend(found, memoryGb) {
  const all = found.flatMap(server => server.models.map(model => ({ ...model, server: server.name, base: server.base })));
  const fits = model => !model.sizeGb || !memoryGb || model.sizeGb <= memoryGb * 0.6;
  const best = all.sort((a, b) => fits(b) - fits(a) || b.vision - a.vision || !!b.loaded - !!a.loaded || b.sizeGb - a.sizeGb)[0];
  if (!best) return null;
  return { ...best, note: !fits(best) ? 'This model may be too large for this PC and answer very slowly.'
    : best.vision ? best.id + ' can read pictures, so it works for chat and for tasks in your apps.' : best.id + ' cannot read pictures. Chat, files and browser tasks work, but tasks in your apps need a model that can.' };
}
async function findLocalModels({ request = fetch, memoryGb = 0 } = {}) {
  const found = (await Promise.all(servers.map(async server => {
    try { return { ...server, models: (await (server.name === 'Ollama' ? ollama : lmStudio)(request, server.base)).filter(model => model.id && model.chat) }; }
    catch { return null; }
  }))).filter(Boolean);
  const recommended = recommend(found, memoryGb), pull = memoryGb >= 15 ? 'qwen3-vl:8b' : 'gemma3:4b';
  return { servers: found.map(server => ({ name: server.name, base: server.base + '/v1', models: server.models.map(({ id, vision, sizeGb }) => ({ id, vision, sizeGb })) })),
    recommended: recommended ? { server: recommended.server, base: recommended.base + '/v1', model: recommended.id, vision: recommended.vision, note: recommended.note } : null,
    help: recommended ? '' : found.length ? found[0].name + ' is running but has no model yet. ' + (found[0].name === 'Ollama' ? 'Open a terminal and run: ollama pull ' + pull : 'Download one in LM Studio, then look again.')
      : 'No local model server is running. Install Ollama from ollama.com, open it, then run: ollama pull ' + pull + '. LM Studio works too, with its local server switched on.' };
}
module.exports = { findLocalModels, recommend };
