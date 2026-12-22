import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EXT_TASKS,
  EXT_UI,
  MCP_APP_MIME,
  McpClientError,
  SPEC_2025,
  MAX_ETAG_ENTRIES,
  SPEC_2026,
  createMcpClient,
  extractToolUiUri,
  normalizeServerUrl,
  parseRpcBody,
  validateUiResource,
} from '../protocol.js';

test('normalizeServerUrl accepts http/https and rejects other schemes', () => {
  assert.equal(normalizeServerUrl('https://mcp.example.com/rpc#frag'), 'https://mcp.example.com/rpc');
  assert.equal(normalizeServerUrl('http://localhost:8080/mcp'), 'http://localhost:8080/mcp');
  assert.throws(() => normalizeServerUrl('ftp://example.com'), McpClientError);
  assert.throws(() => normalizeServerUrl('not-a-url'), McpClientError);
});

test('stateless 2026-07-28 sends MCP-Protocol-Version, Mcp-Method, capabilities, and caches ETag', async () => {
  const calls = [];
  const fetchImpl = async (_url, init) => {
    calls.push(init);
    const body = JSON.parse(init.body);
    if (init.headers['if-none-match'] === '"v1"') {
      return new Response(null, { status: 304 });
    }
    return new Response(JSON.stringify({
      jsonrpc: '2.0',
      id: body.id,
      result: {
        tools: [{ name: 'chart', _meta: { ui: { resourceUri: 'ui://app/chart.html' } } }],
      },
    }), {
      status: 200,
      headers: { 'content-type': 'application/json', etag: '"v1"' },
    });
  };

  const client = createMcpClient({ fetchImpl });
  const server = {
    id: 'srv-1',
    url: 'https://mcp.example.com/mcp',
    protocolVersion: SPEC_2026,
    extensions: { tasks: true, ui: true },
    token: 'secret-token',
  };

  const first = await client.listTools(server);
  assert.equal(first.cached, false);
  assert.equal(first.tools[0].uiResourceUri, 'ui://app/chart.html');

  const reqHeaders = calls[0].headers;
  assert.equal(reqHeaders['mcp-protocol-version'], SPEC_2026);
  assert.equal(reqHeaders['mcp-method'], 'tools/list');
  assert.equal(reqHeaders['mcp-session-id'], undefined);
  assert.equal(reqHeaders.authorization, 'Bearer secret-token');

  const reqBody = JSON.parse(calls[0].body);
  assert.ok(reqBody.params._meta.capabilities.extensions[EXT_TASKS]);
  assert.ok(reqBody.params._meta.capabilities.extensions[EXT_UI]);

  const second = await client.listTools(server);
  assert.equal(second.cached, true);
  assert.equal(calls[1].headers['if-none-match'], '"v1"');
});

test('legacy 2025-11-25 runs initialize handshake and forwards Mcp-Session-Id', async () => {
  const methods = [];
  const seenSessions = [];
  const fetchImpl = async (_url, init) => {
    const body = JSON.parse(init.body);
    methods.push(body.method);
    seenSessions.push(init.headers['mcp-session-id'] || null);
    if (body.method === 'initialize') {
      return new Response(JSON.stringify({ jsonrpc: '2.0', id: body.id, result: { protocolVersion: SPEC_2025 } }), {
        status: 200,
        headers: { 'content-type': 'application/json', 'mcp-session-id': 'sess-abc' },
      });
    }
    if (body.method === 'notifications/initialized') {
      return new Response('', { status: 202 });
    }
    return new Response(JSON.stringify({ jsonrpc: '2.0', id: body.id, result: { tools: [] } }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  };

  const client = createMcpClient({ fetchImpl });
  const server = { id: 'legacy-1', url: 'https://legacy.example.com/mcp', protocolVersion: SPEC_2025 };
  await client.listTools(server);
  assert.deepEqual(methods, ['initialize', 'notifications/initialized', 'tools/list']);
  assert.equal(seenSessions[2], 'sess-abc');
});

test('SSE response parsing extracts matching JSON-RPC message', () => {
  const sse = [
    'event: message',
    'data: {"jsonrpc":"2.0","method":"notifications/progress","params":{"progress":1}}',
    '',
    'event: message',
    'data: {"jsonrpc":"2.0","id":7,"result":{"ok":true}}',
  ].join('\n');
  const parsed = parseRpcBody(sse, 'text/event-stream', 7);
  assert.deepEqual(parsed.result, { ok: true });
});

test('Tasks extension lifecycle (tasks/get, tasks/update, tasks/cancel) and -32021 error', async () => {
  const fetchImpl = async (_url, init) => {
    const body = JSON.parse(init.body);
    if (body.method === 'tools/call') {
      return new Response(JSON.stringify({
        jsonrpc: '2.0',
        id: body.id,
        result: { task: { taskId: 't-1', status: 'input_required', statusMessage: 'Need approval' } },
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    if (body.method === 'tasks/get') {
      return new Response(JSON.stringify({
        jsonrpc: '2.0',
        id: body.id,
        result: { task: { taskId: 't-1', status: 'working' } },
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    if (body.method === 'tasks/update') {
      return new Response(JSON.stringify({
        jsonrpc: '2.0',
        id: body.id,
        result: { task: { taskId: 't-1', status: 'completed', result: { done: true } } },
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    if (body.method === 'tasks/cancel') {
      return new Response(JSON.stringify({
        jsonrpc: '2.0',
        id: body.id,
        error: { code: -32021, message: 'Tasks extension not declared' },
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    throw new Error('unexpected method ' + body.method);
  };

  const client = createMcpClient({ fetchImpl });
  const server = { id: 't-srv', url: 'https://mcp.example.com/mcp', protocolVersion: SPEC_2026 };
  const called = await client.callTool(server, 'long_job', {}, { asTask: true });
  assert.equal(called.isTask, true);
  assert.equal(called.task.status, 'input_required');

  const polled = await client.getTask(server, 't-1');
  assert.equal(polled.status, 'working');

  const updated = await client.updateTask(server, 't-1', { approved: true });
  assert.equal(updated.status, 'completed');

  await assert.rejects(() => client.cancelTask(server, 't-1'), (err) => {
    assert.equal(err.code, 'extension_required');
    assert.equal(err.rpcCode, -32021);
    return true;
  });
});

test('MCP Apps helpers validate ui:// URI and text/html;profile=mcp-app MIME type', () => {
  assert.equal(extractToolUiUri({ _meta: { ui: { resourceUri: 'ui://x/y.html' } } }), 'ui://x/y.html');
  assert.equal(extractToolUiUri({ _meta: { 'ui/resourceUri': 'ui://legacy/view.html' } }), 'ui://legacy/view.html');
  assert.equal(extractToolUiUri({ _meta: { ui: { resourceUri: 'https://evil.com' } } }), null);

  const valid = validateUiResource('ui://x/y.html', { mimeType: MCP_APP_MIME, text: '<h1>Hi</h1>' });
  assert.equal(valid.html, '<h1>Hi</h1>');
  assert.throws(() => validateUiResource('https://evil.com', { mimeType: MCP_APP_MIME, text: '<h1>Hi</h1>' }), McpClientError);
  assert.throws(() => validateUiResource('ui://x/y.html', { mimeType: 'text/html', text: '<h1>Hi</h1>' }), McpClientError);
});

test('ETag cache stays bounded and evicts the least recently used entry', async () => {
  const conditional = [];
  const fetchImpl = async (_url, init) => {
    const body = JSON.parse(init.body);
    if (init.headers['if-none-match']) {
      conditional.push(body.params.uri);
      return new Response(null, { status: 304 });
    }
    return new Response(JSON.stringify({ jsonrpc: '2.0', id: body.id, result: { contents: [] } }), {
      status: 200,
      headers: { 'content-type': 'application/json', etag: `"${body.params.uri}"` },
    });
  };
  const client = createMcpClient({ fetchImpl });
  const server = { id: 'srv', url: 'https://mcp.example.com/mcp', protocolVersion: SPEC_2026 };
  for (let i = 0; i < MAX_ETAG_ENTRIES; i += 1) await client.readResource(server, `res://item/${i}`);
  assert.deepEqual(conditional, []);
  // a 304 revalidation marks item/0 as recently used, so the next insert evicts item/1 instead
  await client.readResource(server, 'res://item/0');
  await client.readResource(server, `res://item/${MAX_ETAG_ENTRIES}`);
  await client.readResource(server, 'res://item/1');
  await client.readResource(server, 'res://item/0');
  assert.deepEqual(conditional, ['res://item/0', 'res://item/0']);
});

test('the request timeout also covers a response body that never finishes', async () => {
  const fetchImpl = async (_url, init) => new Response(new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode(': keepalive\n\n'));
      init.signal.addEventListener('abort', () => controller.error(init.signal.reason));
    },
  }), { status: 200, headers: { 'content-type': 'text/event-stream' } });
  const client = createMcpClient({ fetchImpl, timeoutMs: 50 });
  const server = { id: 's1', url: 'https://mcp.example.com/mcp', protocolVersion: SPEC_2026, extensions: {} };
  await assert.rejects(client.listTools(server), (error) => error instanceof McpClientError && error.code === 'timeout');
});

test('legacy 2025-11-25 starts a new session when the server answers 404 for an expired one', async () => {
  const live = new Set();
  let next = 0;
  const seen = [];
  const fetchImpl = async (_url, init) => {
    const body = JSON.parse(init.body);
    const session = init.headers['mcp-session-id'];
    seen.push(`${body.method}:${session ?? '-'}`);
    if (body.method === 'initialize') {
      const id = `s${++next}`;
      live.add(id);
      return new Response(JSON.stringify({ jsonrpc: '2.0', id: body.id, result: {} }), {
        status: 200, headers: { 'content-type': 'application/json', 'mcp-session-id': id },
      });
    }
    if (!live.has(session)) return new Response('{}', { status: 404 });
    if (body.id === undefined) return new Response(null, { status: 202 });
    return new Response(JSON.stringify({ jsonrpc: '2.0', id: body.id, result: { tools: [{ name: 'echo' }] } }), {
      status: 200, headers: { 'content-type': 'application/json' },
    });
  };
  const client = createMcpClient({ fetchImpl });
  const server = { id: 'legacy', url: 'https://mcp.example.com/mcp', protocolVersion: SPEC_2025, extensions: {} };
  assert.equal((await client.listTools(server)).tools.length, 1);
  live.clear(); // the server restarted and forgot every session
  assert.equal((await client.listTools(server)).tools.length, 1);
  assert.deepEqual(seen.filter((entry) => entry.startsWith('tools/list')), ['tools/list:s1', 'tools/list:s1', 'tools/list:s2']);
});

test('a legacy server that never answers the initialized notification does not hang the call', async () => {
  const fetchImpl = async (_url, init) => {
    const body = JSON.parse(init.body);
    if (body.id === undefined) {
      return new Promise((_resolve, reject) => init.signal?.addEventListener('abort', () => reject(init.signal.reason)));
    }
    return new Response(JSON.stringify({ jsonrpc: '2.0', id: body.id, result: { tools: [{ name: 'echo' }] } }), {
      status: 200, headers: { 'content-type': 'application/json' },
    });
  };
  const client = createMcpClient({ fetchImpl, timeoutMs: 50 });
  const server = { id: 'legacy', url: 'https://mcp.example.com/mcp', protocolVersion: SPEC_2025, extensions: {} };
  const outcome = await Promise.race([
    client.listTools(server),
    new Promise((resolve) => setTimeout(resolve, 2000, 'hung')),
  ]);
  assert.equal(outcome.tools?.length, 1);
});
