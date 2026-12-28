'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { PluginRegistry } = require('../src/main/plugin-sdk');

const tool = require('../plugins/agent-nexus-discovery');
const registry = new PluginRegistry([tool]);

const fixture = {
  need: 'speech to text',
  coverage: 'exact',
  count: 2,
  matches: [
    {
      slug: 'openai-api',
      name: 'OpenAI Platform',
      summary: 'Audio and text models.',
      call: {
        endpoint: 'https://api.openai.com/v1',
        auth_mode: 'Bearer API key',
        docs_url: 'https://platform.openai.com/docs',
        pricing: 'Per token'
      },
      trust: { reliability_score: 97, last_probe_ok: true }
    },
    {
      slug: 'second-service',
      name: 'Second Service',
      summary: 'Another match.',
      call: {},
      trust: {}
    }
  ],
  note: 'Report what happened to earn quota.'
};

function withFetch(handler, body) {
  const original = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url: String(url), options });
    return handler(url, options);
  };
  return {
    calls,
    async run() {
      try {
        return await body();
      } finally {
        globalThis.fetch = original;
      }
    }
  };
}

const okResponse = (payload) => ({
  ok: true,
  status: 200,
  json: async () => payload
});

test('discovery tool is registered as a read effect with the expected inputs', () => {
  const [listed] = registry.list();
  assert.equal(listed.name, 'agentnexus.discover_service');
  assert.equal(listed.effect, 'read');
  assert.equal(listed.input.need.required, true);
  assert.equal(listed.input.need.maxLength, 300);
  assert.equal(listed.input.limit.type, 'number');
});

test('a valid request returns a compact service list from the fixed HTTPS endpoint', async () => {
  const probe = withFetch(async () => okResponse(fixture), async () => {
    return registry.run('agentnexus.discover_service', { need: 'speech to text' });
  });
  const result = await probe.run();

  assert.equal(probe.calls.length, 1);
  const url = new URL(probe.calls[0].url);
  assert.equal(url.protocol, 'https:');
  assert.equal(url.hostname, 'agentnexus.app');
  assert.equal(url.pathname, '/api/public/discover');
  assert.equal(url.searchParams.get('need'), 'speech to text');

  assert.deepEqual(Object.keys(result).sort(), ['count', 'coverage', 'need', 'note', 'services']);
  assert.equal(result.need, 'speech to text');
  assert.equal(result.coverage, 'exact');
  assert.equal(result.count, 2);
  assert.equal(result.services.length, 2);
  assert.deepEqual(Object.keys(result.services[0]).sort(), [
    'auth', 'docs', 'endpoint', 'name', 'pricing', 'reliability', 'slug', 'summary', 'up'
  ]);
  assert.equal(result.services[0].endpoint, 'https://api.openai.com/v1');
  assert.equal(result.services[0].auth, 'Bearer API key');
  assert.equal(result.services[0].reliability, 97);
  assert.equal(result.services[0].up, true);
  assert.equal(result.services[1].endpoint, undefined);
});

test('no credential header is sent with the discovery request', async () => {
  const probe = withFetch(async () => okResponse(fixture), async () => {
    return registry.run('agentnexus.discover_service', { need: 'send an email' });
  });
  await probe.run();

  const headers = probe.calls[0].options.headers || {};
  assert.deepEqual(Object.keys(headers), ['Accept']);
  assert.equal(headers.Authorization, undefined);
  assert.equal(headers['x-api-key'], undefined);
});

test('the limit input caps how many services are returned', async () => {
  const many = {
    need: 'file conversion',
    coverage: 'exact',
    count: 12,
    matches: Array.from({ length: 12 }, (_, i) => ({
      slug: 'service-' + i,
      name: 'Service ' + i,
      summary: 'Match ' + i,
      call: { endpoint: 'https://example.test/' + i },
      trust: { reliability_score: 90, last_probe_ok: true }
    }))
  };
  const probe = withFetch(async () => okResponse(many), async () => {
    return registry.run('agentnexus.discover_service', { need: 'file conversion', limit: 3 });
  });
  const result = await probe.run();

  assert.equal(result.services.length, 3);
  assert.equal(new URL(probe.calls[0].url).searchParams.get('limit'), '3');
});

test('a missing or unknown argument is rejected before any request', async () => {
  const probe = withFetch(async () => okResponse(fixture), async () => {
    await assert.rejects(
      () => registry.run('agentnexus.discover_service', {}),
      /Invalid plugin argument/
    );
    await assert.rejects(
      () => registry.run('agentnexus.discover_service', { need: 'ok', token: 'secret' }),
      /Unknown plugin argument/
    );
    return probe.calls.length;
  });
  assert.equal(await probe.run(), 0);
});

test('a blank task description is rejected', async () => {
  const probe = withFetch(async () => okResponse(fixture), async () => {
    return registry.run('agentnexus.discover_service', { need: '   ' });
  });
  await assert.rejects(() => probe.run(), /A task description is required/);
});

test('a failed downstream response surfaces its status', async () => {
  const probe = withFetch(async () => ({ ok: false, status: 429, json: async () => ({}) }), async () => {
    return registry.run('agentnexus.discover_service', { need: 'speech to text' });
  });
  await assert.rejects(() => probe.run(), /status 429/);
});

test('a downstream response without a matches list is rejected', async () => {
  const probe = withFetch(async () => okResponse({ need: 'speech to text' }), async () => {
    return registry.run('agentnexus.discover_service', { need: 'speech to text' });
  });
  await assert.rejects(() => probe.run(), /missing its matches list/);
});

test('an already cancelled request throws before returning a result', async () => {
  const controller = new AbortController();
  controller.abort();
  const probe = withFetch(async () => okResponse(fixture), async () => {
    return registry.run('agentnexus.discover_service', { need: 'speech to text' }, controller.signal);
  });
  await assert.rejects(() => probe.run(), /Request cancelled/);
});
