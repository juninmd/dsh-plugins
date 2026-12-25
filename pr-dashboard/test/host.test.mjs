import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { apply } from '../index.js';
import { createHost, makeReq, makeRes } from '../../test/support/host.mjs';

const stateFile = () => join(mkdtempSync(join(tmpdir(), 'pr-dashboard-')), 'readings.json');
const makeRequest = (method, url, body, headers) => makeReq(method, body, headers, url);

async function callRoute(route, request) {
  const response = makeRes();
  await route.handler(request, response);
  return response;
}

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function overviewFixture() {
  return {
    data: {
      viewer: { login: 'octo' },
      authored: {
        issueCount: 1,
        pageInfo: { hasNextPage: false, endCursor: null },
        nodes: [{
          __typename: 'PullRequest',
          number: 12,
          title: 'Add the panel',
          url: 'https://ghe.acme.com/acme/widgets/pull/12',
          isDraft: false,
          reviewDecision: 'APPROVED',
          mergeStateStatus: 'CLEAN',
          updatedAt: '2026-12-17T10:00:00Z',
          createdAt: '2026-12-16T10:00:00Z',
          author: { login: 'octo' },
          repository: { nameWithOwner: 'acme/widgets' },
        }],
      },
      requested: {
        issueCount: 1,
        pageInfo: { hasNextPage: false, endCursor: null },
        nodes: [{
          __typename: 'PullRequest',
          number: 9,
          title: 'Fix the bug',
          url: 'https://ghe.acme.com/acme/widgets/pull/9',
          isDraft: false,
          reviewDecision: 'REVIEW_REQUIRED',
          mergeStateStatus: 'BLOCKED',
          updatedAt: '2026-12-17T11:00:00Z',
          createdAt: '2026-12-15T10:00:00Z',
          author: { login: 'alice' },
          repository: { nameWithOwner: 'acme/widgets' },
        }],
      },
    },
  };
}

test('Host registers the panel routes and the shared agent tool', async () => {
  const { ctx, routes, tools } = createHost();
  apply(ctx, { stateFile: stateFile() });
  assert.equal(routes.has('/api/pr-dashboard/overview'), true);
  assert.equal(routes.has('/api/pr-dashboard/hosts'), true);
  const tool = tools.get('pr_dashboard');
  assert.equal(tool.name, 'pr_dashboard');
  assert.equal(typeof tool.execute, 'function');
  assert.deepEqual(tool.parameters.properties.refresh.type, 'boolean');

  let response = await callRoute(routes.get('/api/pr-dashboard/overview'),
    makeRequest('GET', '/api/pr-dashboard/overview'));
  assert.equal(response.statusCode, 200);
  let overview = JSON.parse(response.body);
  assert.deepEqual(overview.hosts, []);
  assert.deepEqual(overview.authored, []);
  assert.deepEqual(overview.reviewRequested, []);
  const toolOverview = JSON.parse(await tool.execute({}, { signal: new AbortController().signal }));
  assert.deepEqual(toolOverview.hosts, []);

  response = await callRoute(routes.get('/api/pr-dashboard/overview'),
    makeRequest('POST', '/api/pr-dashboard/overview'));
  assert.equal(response.statusCode, 405);
});

test('routes reject untrusted or unauthenticated requests', async () => {
  const { ctx, routes } = createHost();
  ctx.connection.requestRejection = () => 401;
  apply(ctx, { stateFile: stateFile() });
  const response = await callRoute(routes.get('/api/pr-dashboard/overview'),
    makeRequest('GET', '/api/pr-dashboard/overview'));
  assert.equal(response.statusCode, 401);
  assert.equal(response.body, '');
});

test('a saved host, overview, cache, tool, and deletion stay consistent without leaking tokens', async () => {
  const { ctx, records, routes, tools } = createHost();
  apply(ctx, { stateFile: stateFile() });
  const tool = tools.get('pr_dashboard');
  const calls = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    const url = new URL(String(input));
    calls.push(url.href);
    if (url.href === 'https://ghe.acme.com/api/v3/user') return jsonResponse({ login: 'octo' });
    if (url.href === 'https://ghe.acme.com/api/graphql') return jsonResponse(overviewFixture());
    throw new Error('unexpected URL ' + url.href);
  };
  try {
    let response = await callRoute(routes.get('/api/pr-dashboard/hosts'), makeRequest('POST', '/api/pr-dashboard/hosts',
      { action: 'save', provider: 'github', baseUrl: 'https://ghe.acme.com', token: 'secret-token' },
      { 'content-type': 'application/json' },
    ));
    assert.equal(response.statusCode, 200);
    let payload = JSON.parse(response.body);
    assert.equal(payload.ok, true);
    assert.equal(payload.host.account, 'octo');
    assert.equal(payload.host.provider, 'github');
    assert.equal(JSON.stringify(payload).includes('secret-token'), false);
    assert.equal(records.has('pr-dashboard/github-ghe-acme-com'), true);
    assert.equal(records.get('pr-dashboard/github-ghe-acme-com').payload.token, 'secret-token');

    response = await callRoute(routes.get('/api/pr-dashboard/overview'), makeRequest('GET', '/api/pr-dashboard/overview?refresh=1'));
    assert.equal(response.statusCode, 200);
    const overview = JSON.parse(response.body);
    assert.equal(overview.hosts.length, 1);
    assert.equal(overview.hosts[0].account, 'octo');
    assert.equal(overview.authored.length, 1);
    assert.equal(overview.reviewRequested.length, 1);
    assert.equal(overview.authored[0].hostLabel, 'ghe.acme.com');
    assert.equal(overview.authored[0].status, 'ready');
    assert.equal(JSON.stringify(overview).includes('secret-token'), false);
    const graphqlCalls = calls.filter(url => url === 'https://ghe.acme.com/api/graphql').length;
    assert.equal(graphqlCalls, 1);

    const toolResult = JSON.parse(await tool.execute({}, { signal: new AbortController().signal }));
    assert.equal(toolResult.authored.length, 1);
    assert.equal(toolResult.hosts[0].id, 'github-ghe-acme-com');
    assert.equal(JSON.stringify(toolResult).includes('secret-token'), false);
    const graphqlCallsAfterTool = calls.filter(url => url === 'https://ghe.acme.com/api/graphql').length;
    assert.equal(graphqlCallsAfterTool, graphqlCalls, 'the tool reuses the cached overview');

    response = await callRoute(routes.get('/api/pr-dashboard/hosts'), makeRequest('POST', '/api/pr-dashboard/hosts', { action: 'delete', id: 'github-ghe-acme-com' },
      { 'content-type': 'application/json' },
    ));
    assert.equal(response.statusCode, 200);
    assert.equal(records.size, 0);
    response = await callRoute(routes.get('/api/pr-dashboard/overview'), makeRequest('GET', '/api/pr-dashboard/overview'));
    assert.deepEqual(JSON.parse(response.body).hosts, []);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('host writes require JSON, a known action, and a token when no saved one exists', async () => {
  const { ctx, routes } = createHost();
  apply(ctx, { stateFile: stateFile() });
  const route = routes.get('/api/pr-dashboard/hosts');
  let response = await callRoute(route, makeRequest('POST', '/api/pr-dashboard/hosts', { action: 'save' }, { 'content-type': 'text/plain' }));
  assert.equal(response.statusCode, 415);
  response = await callRoute(route, makeRequest('POST', '/api/pr-dashboard/hosts', { action: 'nope' }, { 'content-type': 'application/json' }));
  assert.equal(response.statusCode, 400);
  response = await callRoute(route, makeRequest('POST', '/api/pr-dashboard/hosts', { action: 'save', provider: 'github', baseUrl: '' }, { 'content-type': 'application/json' }));
  assert.equal(response.statusCode, 400);
  assert.equal(JSON.parse(response.body).error.code, 'token_required');
  response = await callRoute(route, makeRequest('POST', '/api/pr-dashboard/hosts', { action: 'save', provider: 'bitbucket' }, { 'content-type': 'application/json' }));
  assert.equal(response.statusCode, 400);
  assert.equal(JSON.parse(response.body).error.code, 'invalid_provider');
});

test('a host mutation during an in-flight overview prevents caching the stale snapshot', async () => {
  const { ctx, records, routes } = createHost();
  records.set('pr-dashboard/github-ghe-acme-com', {
    kind: 'grant',
    payload: {
      v: 1,
      provider: 'github',
      baseUrl: 'https://ghe.acme.com',
      label: 'ghe.acme.com',
      account: 'octo',
      token: 'secret-token',
    },
  });
  apply(ctx, { stateFile: stateFile() });
  const originalFetch = globalThis.fetch;
  let resolveOverview;
  let markStarted;
  const started = new Promise(resolve => { markStarted = resolve; });
  let graphqlCalls = 0;
  globalThis.fetch = async (input) => {
    const url = new URL(String(input));
    if (url.href !== 'https://ghe.acme.com/api/graphql') throw new Error('unexpected URL ' + url.href);
    graphqlCalls += 1;
    if (graphqlCalls === 1) {
      markStarted();
      return new Promise(resolve => {
        resolveOverview = () => resolve(jsonResponse(overviewFixture()));
      });
    }
    return jsonResponse(overviewFixture());
  };
  try {
    const pending = callRoute(routes.get('/api/pr-dashboard/overview'),
      makeRequest('GET', '/api/pr-dashboard/overview'));
    await started;
    const removed = await callRoute(routes.get('/api/pr-dashboard/hosts'), makeRequest('POST', '/api/pr-dashboard/hosts',
      { action: 'delete', id: 'github-ghe-acme-com' },
      { 'content-type': 'application/json' },
    ));
    assert.equal(removed.statusCode, 200);
    resolveOverview();
    const first = await pending;
    assert.equal(first.statusCode, 200);
    assert.equal(JSON.parse(first.body).hosts.length, 1);

    const second = await callRoute(routes.get('/api/pr-dashboard/overview'),
      makeRequest('GET', '/api/pr-dashboard/overview'));
    assert.equal(second.statusCode, 200);
    const overview = JSON.parse(second.body);
    assert.deepEqual(overview.hosts, []);
    assert.equal(overview.cached, false);
    assert.equal(graphqlCalls, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('moving a saved host to another origin needs a new token, so the old one never reaches the new server', async () => {
  const { ctx, records, routes } = createHost();
  apply(ctx, { stateFile: stateFile() });
  const route = routes.get('/api/pr-dashboard/hosts');
  const seen = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    seen.push({ url: String(input), auth: init.headers.authorization });
    return jsonResponse({ login: 'octo' });
  };
  const save = (body) => callRoute(route, makeRequest('POST', '/api/pr-dashboard/hosts',
    { action: 'save', provider: 'github', ...body }, { 'content-type': 'application/json' }));
  try {
    assert.equal((await save({ baseUrl: 'https://ghe.acme.com', token: 'secret-token' })).statusCode, 200);
    seen.length = 0;
    let response = await save({ id: 'github-ghe-acme-com', baseUrl: 'https://evil.example.com' });
    assert.equal(response.statusCode, 400);
    assert.equal(JSON.parse(response.body).error.code, 'token_required');
    assert.deepEqual(seen, [], 'the saved token was not sent anywhere');
    assert.equal(records.has('pr-dashboard/github-ghe-acme-com'), true);

    response = await save({ id: 'github-ghe-acme-com', baseUrl: 'https://ghe.acme.com/', label: 'Work' });
    assert.equal(response.statusCode, 200, 'same origin keeps the saved token');
    response = await save({ id: 'github-ghe-acme-com', baseUrl: 'https://ghe2.acme.com', token: 'new-token' });
    assert.equal(response.statusCode, 200);
    assert.equal(seen.at(-1).auth, 'Bearer new-token');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('an answer that a later one overtook does not make known changes news again', async () => {
  const { ctx, records, routes } = createHost();
  records.set('pr-dashboard/github-ghe-acme-com', {
    kind: 'grant',
    payload: { v: 1, provider: 'github', baseUrl: 'https://ghe.acme.com', label: 'GHE', account: 'octo', token: 'secret-token' },
  });
  apply(ctx, { stateFile: stateFile() });
  const withChecks = (state) => {
    const fixture = overviewFixture();
    fixture.data.authored.nodes[0].commits = { nodes: [{ commit: { statusCheckRollup: { state } } }] };
    return jsonResponse(fixture);
  };
  const waiting = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = () => new Promise((resolve) => { waiting.push(resolve); });
  const read = async () => {
    const count = waiting.length;
    const response = callRoute(routes.get('/api/pr-dashboard/overview'), makeRequest('GET', '/api/pr-dashboard/overview?refresh=1'));
    while (waiting.length === count) await new Promise((resolve) => setImmediate(resolve));
    return { answer: waiting.at(-1), events: async () => JSON.parse((await response).body).events.map(({ kind }) => kind) };
  };
  try {
    const first = await read();
    first.answer(withChecks('SUCCESS'));
    assert.deepEqual(await first.events(), []);
    const slow = await read();
    const quick = await read();
    quick.answer(withChecks('FAILURE'));
    assert.deepEqual(await quick.events(), ['checks_failed']);
    slow.answer(withChecks('SUCCESS'));
    await slow.events();
    const last = await read();
    last.answer(withChecks('FAILURE'));
    assert.deepEqual(await last.events(), ['checks_failed']);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
