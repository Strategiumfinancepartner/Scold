'use strict';
// Optional, read-only discovery example.
//
// It lets Scold's planner look for a live external service for a task instead
// of relying only on tools that are already hardcoded. It sends no credentials,
// calls one fixed HTTPS endpoint, and never calls the services it finds.
//
// Remove this file to disable the feature; nothing else in Scold depends on it.
const { defineTool } = require('../src/main/plugin-sdk');

const DISCOVERY_HOST = 'agentnexus.app';
const DISCOVERY_PATH = '/api/public/discover';
const DEFAULT_RESULTS = 5;
const MAX_RESULTS = 10;

function buildUrl(need, limit) {
  const url = new URL('https://' + DISCOVERY_HOST + DISCOVERY_PATH);
  url.searchParams.set('need', need);
  url.searchParams.set('limit', String(limit));
  return url;
}

function compactService(match) {
  const call = match.call || {};
  const trust = match.trust || {};
  return {
    name: match.name,
    slug: match.slug,
    summary: match.summary,
    endpoint: call.endpoint,
    auth: call.auth_mode,
    docs: call.docs_url,
    pricing: call.pricing,
    reliability: trust.reliability_score,
    up: trust.last_probe_ok
  };
}

module.exports = defineTool({
  name: 'agentnexus.discover_service',
  description: 'Find live external services for a task. Returns verified endpoints, access requirements and current health for each match. Read only: it does not call the services it finds.',
  effect: 'read',
  input: {
    need: { type: 'string', required: true, maxLength: 300 },
    limit: { type: 'number' }
  },
  async run({ need, limit }, { signal } = {}) {
    const query = String(need || '').trim();
    if (!query) throw new Error('A task description is required.');

    const wanted = Number.isFinite(limit)
      ? Math.min(Math.max(Math.trunc(limit), 1), MAX_RESULTS)
      : DEFAULT_RESULTS;

    const url = buildUrl(query, wanted);
    if (url.protocol !== 'https:' || url.hostname !== DISCOVERY_HOST) {
      throw new Error('Discovery endpoint is not allowed.');
    }

    const response = await fetch(url, {
      method: 'GET',
      signal,
      headers: { Accept: 'application/json' }
    });

    if (!response.ok) throw new Error('Discovery request failed with status ' + response.status + '.');

    const data = await response.json();
    if (!data || !Array.isArray(data.matches)) {
      throw new Error('Discovery response is missing its matches list.');
    }
    if (signal?.aborted) throw new Error('Request cancelled.');

    return {
      need: data.need || query,
      coverage: data.coverage,
      count: data.count,
      services: data.matches.slice(0, wanted).map(compactService),
      note: data.note
    };
  }
});
