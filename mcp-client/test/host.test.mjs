import test from 'node:test';
import assert from 'node:assert/strict';
import { apply } from '../index.js';
import { mkdtempSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHost, makeReq, makeRes } from '../../test/support/host.mjs';

const tempTasksFile = () => join(mkdtempSync(join(tmpdir(), 'mcp-tasks-')), 'tasks.json');
const config = () => ({ stateFile: tempTasksFile() });

test('mcp-client stores tokens privately, never exposes them, and registers all 5 tools', async () => {
  const { ctx, records, routes, tools } = createHost();
  apply(ctx, config());

  for (const name of ['mcp_servers', 'mcp_list_tools', 'mcp_call_tool', 'mcp_task', 'mcp_read_resource']) {
    assert.ok(tools.has(name), `missing tool ${name}`);
  }

  const saveRes = makeRes();
  await routes.get('/api/mcp/servers').handler(
    makeReq('POST', {
      action: 'save',
      name: 'Demo MCP',
      url: 'https://mcp.example.com/mcp',
      protocolVersion: '2026-07-28',
      token: 'super-secret-bearer',
    }),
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
    makeReq('POST', { action: 'delete', id: saved.id }),
    delRes,
  );
  assert.equal(delRes.statusCode, 200);
  assert.equal(records.size, 0);
});

test('a saved bearer token stays with its origin when a server is moved to another URL', async () => {
  const { ctx, records, routes } = createHost();
  apply(ctx, config());
  const save = async (body) => {
    const res = makeRes();
    await routes.get('/api/mcp/servers').handler(
      makeReq('POST', { action: 'save', ...body }), res);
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

test('a form post from another site cannot change servers or call tools', async () => {
  const host = createHost();
  apply(host.ctx, config());
  for (const path of ['/api/mcp/servers', '/api/mcp/call', '/api/mcp/tasks']) {
    const res = await host.call('POST', path, '{"action":"save","url":"https://evil.dev/mcp"}', { 'content-type': 'text/plain' });
    assert.equal(res.statusCode, 415, path);
  }
  assert.equal(host.records.size, 0);
});

test('moving a server onto the address of another one is refused and both survive', async () => {
  const host = createHost();
  apply(host.ctx, config());
  const save = (body) => host.call('POST', '/api/mcp/servers', { action: 'save', ...body });
  const a = (await save({ name: 'A', url: 'https://a.example/mcp', token: 'token-a' })).json().server;
  await save({ name: 'B', url: 'https://b.example/mcp', token: 'token-b' });
  const res = await save({ id: a.id, name: 'A', url: 'https://b.example/mcp', token: '' });
  assert.equal(res.statusCode, 409);
  assert.equal(res.json().error.code, 'conflict');
  assert.deepEqual([...host.records.values()].map(({ payload }) => [payload.name, payload.token]), [['A', 'token-a'], ['B', 'token-b']]);
});

test('a task started before a restart can still be found after it, and the file keeps no token', async (t) => {
  const realFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = realFetch; });
  globalThis.fetch = async (_url, init) => {
    const body = JSON.parse(init.body);
    return new Response(JSON.stringify({
      jsonrpc: '2.0', id: body.id, result: { task: { taskId: 'long-1', status: 'working' } },
    }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const stateFile = tempTasksFile();
  const first = createHost();
  apply(first.ctx, { stateFile });
  const server = (await first.call('POST', '/api/mcp/servers', {
    action: 'save', name: 'Slow', url: 'https://slow.example/mcp', token: 'secret-bearer-value',
  })).json().server;
  const started = await first.call('POST', '/api/mcp/call', { serverId: server.id, tool: 'render', asTask: true });
  assert.equal(started.statusCode, 200);

  const saved = readFileSync(stateFile, 'utf8');
  assert.ok(!saved.includes('secret-bearer-value'), 'the tasks file must never hold a token');
  assert.equal(statSync(stateFile).mode & 0o077, 0, 'the tasks file is private to its owner');

  const restarted = createHost();
  for (const [key, record] of first.records) restarted.records.set(key, record);
  apply(restarted.ctx, { stateFile });
  const listed = await restarted.call('POST', '/api/mcp/tasks', { action: 'list' });
  assert.deepEqual(listed.json().tasks.map(({ serverId, taskId }) => [serverId, taskId]), [[server.id, 'long-1']]);

  await restarted.call('POST', '/api/mcp/servers', { action: 'delete', id: server.id });
  const again = createHost();
  apply(again.ctx, { stateFile });
  assert.deepEqual((await again.call('POST', '/api/mcp/tasks', { action: 'list' })).json().tasks, []);
});

test('a browser that gives up on a tool also ends the request to the server', async () => {
  const original = globalThis.fetch;
  let ended = false;
  globalThis.fetch = (_url, init) => new Promise((_resolve, reject) => { init.signal.addEventListener('abort', () => { ended = true; reject(init.signal.reason); }); });
  try {
    const { ctx, routes } = createHost();
    apply(ctx, config());
    const saved = makeRes();
    await routes.get('/api/mcp/servers').handler(makeReq('POST', { action: 'save', url: 'https://slow.example.com/mcp' }), saved);
    const { id } = JSON.parse(saved.body).server;
    let close;
    const res = Object.assign(makeRes(), { writableEnded: false, once: (_event, listener) => { close = listener; } });
    const pending = routes.get('/api/mcp/call').handler(makeReq('POST', { serverId: id, tool: 'x' }), res);
    await new Promise((resolve) => { setTimeout(resolve, 20); });
    close();
    await pending;
    assert.equal(ended, true);
  } finally {
    globalThis.fetch = original;
  }
});
