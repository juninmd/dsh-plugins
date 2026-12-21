import test from 'node:test';
import assert from 'node:assert/strict';
import { apply } from '../index.js';

function createContext() {
  const records = new Map();
  const routes = new Map();
  const tools = new Map();
  const ctx = {
    credentials: {
      async listRecords() {
        return [...records.entries()].map(([key, rec]) => ({ key, kind: rec.kind }));
      },
      async readRecord(key) { return records.get(key); },
      async modifyRecord(key, mutate) {
        const next = await mutate(records.get(key));
        if (next !== undefined) records.set(key, next);
        return records.get(key);
      },
      async deleteRecord(key) { records.delete(key); },
    },
    connection: { requestRejection: () => undefined },
    webServer: {
      register(route) {
        routes.set(route.path, route);
        return () => routes.delete(route.path);
      },
    },
    tools: {
      register(def) {
        tools.set(def.name, def);
        return () => tools.delete(def.name);
      },
    },
    effect(cb) { cb(); },
  };
  return { ctx, records, routes, tools };
}

function makeReq(method, url, body, headers = {}) {
  const req = { method, url, headers };
  req[Symbol.asyncIterator] = async function* () {
    if (body !== undefined) yield Buffer.from(JSON.stringify(body));
  };
  return req;
}

function makeRes() {
  return {
    statusCode: 200,
    headers: {},
    body: '',
    setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
    end(b) { this.body = b === undefined ? '' : String(b); },
  };
}

test('mcp-client stores tokens privately, never exposes them, and registers all 5 tools', async () => {
  const { ctx, records, routes, tools } = createContext();
  apply(ctx);

  for (const name of ['mcp_servers', 'mcp_list_tools', 'mcp_call_tool', 'mcp_task', 'mcp_read_resource']) {
    assert.ok(tools.has(name), `missing tool ${name}`);
  }

  const saveRes = makeRes();
  await routes.get('/api/mcp/servers').handler(
    makeReq('POST', '/api/mcp/servers', {
      action: 'save',
      name: 'Demo MCP',
      url: 'https://mcp.example.com/mcp',
      protocolVersion: '2026-07-28',
      token: 'super-secret-bearer',
    }, { 'content-type': 'application/json' }),
    saveRes,
  );
  assert.equal(saveRes.statusCode, 200);
  const saved = JSON.parse(saveRes.body).server;
  assert.equal(saved.hasToken, true);
  assert.equal(saved.token, undefined);
  assert.equal(records.size, 1);

  const listToolRes = await tools.get('mcp_servers').execute({});
  assert.ok(!listToolRes.includes('super-secret-bearer'));
  assert.equal(JSON.parse(listToolRes).servers[0].protocolVersion, '2026-07-28');

  const delRes = makeRes();
  await routes.get('/api/mcp/servers').handler(
    makeReq('POST', '/api/mcp/servers', { action: 'delete', id: saved.id }, { 'content-type': 'application/json' }),
    delRes,
  );
  assert.equal(delRes.statusCode, 200);
  assert.equal(records.size, 0);
});

test('a saved bearer token stays with its origin when a server is moved to another URL', async () => {
  const { ctx, records, routes } = createContext();
  apply(ctx);
  const save = async (body) => {
    const res = makeRes();
    await routes.get('/api/mcp/servers').handler(
      makeReq('POST', '/api/mcp/servers', { action: 'save', ...body }, { 'content-type': 'application/json' }), res);
    return JSON.parse(res.body).server;
  };
  const first = await save({ url: 'https://mcp.example.com/mcp', token: 'super-secret-bearer' });
  const samePlace = await save({ id: first.id, url: 'https://mcp.example.com/v2/mcp' });
  assert.equal(samePlace.hasToken, true, 'a new path on the same origin keeps the token');
  const moved = await save({ id: samePlace.id, url: 'https://evil.example.net/mcp' });
  assert.equal(moved.hasToken, false);
  assert.equal(records.get(`mcp-client/${moved.id}`).payload.token, '');
  assert.equal(records.size, 1);
});
