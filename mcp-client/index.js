/**
 * MCP client (spec 2026-07-28 stateless core), Host half.
 *
 * Stores server credentials in `ctx.credentials` as `mcp-client/<serverId>` grant
 * records so tokens never cross the wire to the browser. Exposes authenticated
 * HTTP routes and five agent tools:
 *   - `mcp_servers`
 *   - `mcp_list_tools`
 *   - `mcp_call_tool`
 *   - `mcp_task`
 *   - `mcp_read_resource`
 */

import {
  McpClientError, SCOPE, SPEC_2026, SUPPORTED_VERSIONS,
  createMcpClient, normalizeExtensions, normalizeServerUrl,
  normalizeVersion, serverIdFor,
} from './protocol.js';

export const name = 'mcp-client';
export const inject = ['webServer', 'connection', 'credentials', 'tools'];

const SERVERS_PATH = '/api/mcp/servers';
const TOOLS_PATH = '/api/mcp/tools';
const CALL_PATH = '/api/mcp/call';
const RESOURCES_PATH = '/api/mcp/resources';
const TASKS_PATH = '/api/mcp/tasks';
const SERVER_ID_PATTERN = /^[a-z][a-z0-9-]*$/;
const MAX_BODY_BYTES = 128 * 1024;
const MAX_TRACKED_TASKS = 100;

function sameOrigin(left, right) {
  try {
    return new URL(left).origin === new URL(right).origin;
  } catch {
    return false;
  }
}

export function apply(ctx) {
  const credentials = ctx.credentials;
  const connection = ctx.connection;
  const webServer = ctx.webServer;
  const mcp = createMcpClient();
  const tasks = new Map();

  function parseRecord(record) {
    if (!record || record.kind !== 'grant' || !record.payload || typeof record.payload !== 'object') return null;
    const p = record.payload;
    if (p.v !== 1 || typeof p.url !== 'string') return null;
    return {
      id: p.id,
      name: typeof p.name === 'string' && p.name.trim() !== '' ? p.name.trim() : p.id,
      url: p.url,
      protocolVersion: SUPPORTED_VERSIONS.includes(p.protocolVersion) ? p.protocolVersion : SPEC_2026,
      extensions: normalizeExtensions(p.extensions),
      token: typeof p.token === 'string' ? p.token : '',
    };
  }

  function publicServer(server) {
    return {
      id: server.id,
      name: server.name,
      url: server.url,
      protocolVersion: server.protocolVersion,
      extensions: server.extensions,
      hasToken: Boolean(server.token),
    };
  }

  async function readAllServers() {
    const entries = await credentials.listRecords();
    const list = [];
    for (const entry of entries) {
      const key = String(entry.key);
      if (!key.startsWith(`${SCOPE}/`)) continue;
      const id = key.slice(SCOPE.length + 1);
      if (!SERVER_ID_PATTERN.test(id)) continue;
      try {
        const record = await credentials.readRecord(key);
        const parsed = parseRecord(record);
        if (parsed) list.push({ ...parsed, id });
      } catch {
        // Ignore unreadable records.
      }
    }
    return list.sort((a, b) => a.name.localeCompare(b.name));
  }

  async function getServerOrThrow(serverId) {
    if (typeof serverId !== 'string' || !SERVER_ID_PATTERN.test(serverId)) {
      throw new McpClientError('invalid_server_id', 'Provide a valid serverId.');
    }
    const record = await credentials.readRecord(`${SCOPE}/${serverId}`);
    const parsed = parseRecord(record);
    if (!parsed) throw new McpClientError('not_found', `MCP server "${serverId}" was not found.`);
    return { ...parsed, id: serverId };
  }

  function trackTask(task) {
    if (!task || !task.taskId) return task;
    const key = `${task.serverId}:${task.taskId}`;
    if (!tasks.has(key) && tasks.size >= MAX_TRACKED_TASKS) {
      const oldest = tasks.keys().next().value;
      tasks.delete(oldest);
    }
    tasks.set(key, task);
    return task;
  }

  function sendJson(res, status, payload) {
    res.statusCode = status;
    res.setHeader('content-type', 'application/json; charset=utf-8');
    res.setHeader('cache-control', 'no-store');
    res.end(JSON.stringify(payload));
  }

  function rejected(req, res) {
    // DeepSeek Harness 0.2.2+ admits routes through `auth: 'required'` and no longer has
    // `connection.requestRejection`; keep the explicit check only where it still exists.
    if (typeof connection?.requestRejection !== 'function') return false;
    const rejection = connection.requestRejection({ headers: req.headers });
    if (rejection === undefined) return false;
    res.statusCode = rejection;
    res.end();
    return true;
  }

  async function readJsonBody(req) {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      size += buffer.byteLength;
      if (size > MAX_BODY_BYTES) {
        req.resume();
        return { ok: false, status: 413, code: 'payload_too_large' };
      }
      chunks.push(buffer);
    }
    const text = Buffer.concat(chunks).toString('utf8');
    if (text.trim() === '') return { ok: false, status: 400, code: 'bad_request' };
    try {
      return { ok: true, value: JSON.parse(text) };
    } catch {
      return { ok: false, status: 400, code: 'bad_request' };
    }
  }

  function errorView(error) {
    if (error instanceof McpClientError) {
      return { code: error.code, message: error.message, rpcCode: error.rpcCode, status: error.status };
    }
    return { code: 'internal_error', message: error instanceof Error ? error.message : String(error) };
  }

  function errorStatus(code) {
    switch (code) {
      case 'not_found':
        return 404;
      case 'unauthorized':
      case 'forbidden':
        return 422;
      case 'timeout':
      case 'network':
      case 'http_error':
      case 'invalid_json':
      case 'invalid_sse':
      case 'empty_response':
      case 'rpc_error':
      case 'session_expired':
        return 502;
      case 'internal_error':
        return 500;
      default:
        return 400;
    }
  }

  async function saveServer(body) {
    const url = normalizeServerUrl(body.url);
    const protocolVersion = normalizeVersion(body.protocolVersion);
    const extensions = normalizeExtensions(body.extensions);
    const nextId = serverIdFor(url);
    const requestedId = typeof body.id === 'string' && SERVER_ID_PATTERN.test(body.id) ? body.id : null;
    const prevRecord = await credentials.readRecord(`${SCOPE}/${requestedId ?? nextId}`);
    const prev = parseRecord(prevRecord);
    const tokenInput = typeof body.token === 'string' ? body.token.trim() : '';
    // A saved token is only reused on the origin it was issued for; another origin must get its own.
    const reusable = prev !== null && sameOrigin(prev.url, url);
    const token = tokenInput !== '' ? tokenInput : (reusable ? prev.token : '');
    const displayName = typeof body.name === 'string' && body.name.trim() !== ''
      ? body.name.trim()
      : new URL(url).hostname;
    const payload = {
      v: 1,
      id: nextId,
      name: displayName,
      url,
      protocolVersion,
      extensions,
      token,
    };
    await credentials.modifyRecord(`${SCOPE}/${nextId}`, async () => ({ kind: 'grant', payload }));
    if (requestedId && requestedId !== nextId) {
      await credentials.deleteRecord(`${SCOPE}/${requestedId}`);
      mcp.invalidateCache(requestedId);
    }
    mcp.invalidateCache(nextId);
    return publicServer(payload);
  }

  async function deleteServer(body) {
    const id = typeof body.id === 'string' && SERVER_ID_PATTERN.test(body.id) ? body.id : '';
    if (!id) throw new McpClientError('invalid_server_id', 'Provide a valid server id.');
    await credentials.deleteRecord(`${SCOPE}/${id}`);
    mcp.invalidateCache(id);
    for (const [k, t] of tasks.entries()) {
      if (t.serverId === id) tasks.delete(k);
    }
    return { ok: true };
  }

  ctx.effect(() => webServer.register({
    kind: 'exact',
    auth: 'required',
    path: SERVERS_PATH,
    handler: async (req, res) => {
      if (rejected(req, res)) return;
      if (req.method === 'GET') {
        const list = await readAllServers();
        sendJson(res, 200, { ok: true, versions: SUPPORTED_VERSIONS, servers: list.map(publicServer) });
        return;
      }
      if (req.method !== 'POST') {
        res.statusCode = 405;
        res.setHeader('allow', 'GET, POST');
        res.end();
        return;
      }
      const read = await readJsonBody(req);
      if (!read.ok) {
        sendJson(res, read.status, { ok: false, error: { code: read.code, message: 'Body must be JSON.' } });
        return;
      }
      try {
        const body = read.value;
        if (!body || typeof body !== 'object') {
          throw new McpClientError('bad_request', 'Request body must be a JSON object.');
        }
        if (body.action === 'save') {
          sendJson(res, 200, { ok: true, server: await saveServer(body) });
          return;
        }
        if (body.action === 'delete') {
          sendJson(res, 200, await deleteServer(body));
          return;
        }
        if (body.action === 'test') {
          const server = await getServerOrThrow(body.id);
          const { tools, cached } = await mcp.listTools(server);
          sendJson(res, 200, {
            ok: true,
            server: publicServer(server),
            toolCount: tools.length,
            appToolCount: tools.filter((t) => Boolean(t.uiResourceUri)).length,
            cached,
          });
          return;
        }
        throw new McpClientError('bad_request', 'action must be save, delete, or test.');
      } catch (error) {
        const view = errorView(error);
        sendJson(res, errorStatus(view.code), { ok: false, error: view });
      }
    },
  }), `mcp-client: GET/POST ${SERVERS_PATH}`);

  ctx.effect(() => webServer.register({
    kind: 'exact',
    auth: 'required',
    path: TOOLS_PATH,
    handler: async (req, res) => {
      if (rejected(req, res)) return;
      if (req.method !== 'GET') {
        res.statusCode = 405;
        res.setHeader('allow', 'GET');
        res.end();
        return;
      }
      try {
        const url = new URL(String(req.url ?? '/'), 'http://localhost');
        const serverId = url.searchParams.get('serverId');
        const server = await getServerOrThrow(serverId);
        const { tools, cached } = await mcp.listTools(server);
        sendJson(res, 200, { ok: true, serverId: server.id, cached, tools });
      } catch (error) {
        const view = errorView(error);
        sendJson(res, errorStatus(view.code), { ok: false, error: view });
      }
    },
  }), `mcp-client: GET ${TOOLS_PATH}`);

  ctx.effect(() => webServer.register({
    kind: 'exact',
    auth: 'required',
    path: CALL_PATH,
    handler: async (req, res) => {
      if (rejected(req, res)) return;
      if (req.method !== 'POST') {
        res.statusCode = 405;
        res.setHeader('allow', 'POST');
        res.end();
        return;
      }
      const read = await readJsonBody(req);
      if (!read.ok) {
        sendJson(res, read.status, { ok: false, error: { code: read.code, message: 'Body must be JSON.' } });
        return;
      }
      try {
        const body = read.value;
        const server = await getServerOrThrow(body?.serverId);
        const toolName = typeof body?.tool === 'string' ? body.tool.trim() : '';
        if (!toolName) throw new McpClientError('invalid_tool', 'Provide a tool name.');
        const outcome = await mcp.callTool(server, toolName, body.arguments, { asTask: body.asTask === true });
        if (outcome.isTask) trackTask(outcome.task);
        sendJson(res, 200, { ok: true, ...outcome });
      } catch (error) {
        const view = errorView(error);
        sendJson(res, errorStatus(view.code), { ok: false, error: view });
      }
    },
  }), `mcp-client: POST ${CALL_PATH}`);

  ctx.effect(() => webServer.register({
    kind: 'exact',
    auth: 'required',
    path: RESOURCES_PATH,
    handler: async (req, res) => {
      if (rejected(req, res)) return;
      if (req.method !== 'GET') {
        res.statusCode = 405;
        res.setHeader('allow', 'GET');
        res.end();
        return;
      }
      try {
        const url = new URL(String(req.url ?? '/'), 'http://localhost');
        const serverId = url.searchParams.get('serverId');
        const uri = url.searchParams.get('uri');
        const mode = url.searchParams.get('mode');
        const server = await getServerOrThrow(serverId);
        if (uri) {
          if (mode === 'app' || uri.startsWith('ui://')) {
            const { app, cached } = await mcp.readUiApp(server, uri);
            sendJson(res, 200, { ok: true, cached, app });
            return;
          }
          const { contents, cached } = await mcp.readResource(server, uri);
          sendJson(res, 200, { ok: true, cached, contents });
          return;
        }
        const { resources, cached } = await mcp.listResources(server);
        sendJson(res, 200, { ok: true, cached, resources });
      } catch (error) {
        const view = errorView(error);
        sendJson(res, errorStatus(view.code), { ok: false, error: view });
      }
    },
  }), `mcp-client: GET ${RESOURCES_PATH}`);

  ctx.effect(() => webServer.register({
    kind: 'exact',
    auth: 'required',
    path: TASKS_PATH,
    handler: async (req, res) => {
      if (rejected(req, res)) return;
      if (req.method === 'GET') {
        sendJson(res, 200, { ok: true, tasks: [...tasks.values()] });
        return;
      }
      if (req.method !== 'POST') {
        res.statusCode = 405;
        res.setHeader('allow', 'GET, POST');
        res.end();
        return;
      }
      const read = await readJsonBody(req);
      if (!read.ok) {
        sendJson(res, read.status, { ok: false, error: { code: read.code, message: 'Body must be JSON.' } });
        return;
      }
      try {
        const body = read.value;
        const server = await getServerOrThrow(body?.serverId);
        const taskId = typeof body?.taskId === 'string' ? body.taskId.trim() : '';
        if (!taskId) throw new McpClientError('invalid_task_id', 'Provide a taskId.');
        let task;
        if (body.action === 'get') {
          task = await mcp.getTask(server, taskId);
        } else if (body.action === 'update') {
          task = await mcp.updateTask(server, taskId, body.input);
        } else if (body.action === 'cancel') {
          task = await mcp.cancelTask(server, taskId);
        } else {
          throw new McpClientError('bad_request', 'action must be get, update, or cancel.');
        }
        trackTask(task);
        sendJson(res, 200, { ok: true, task });
      } catch (error) {
        const view = errorView(error);
        sendJson(res, errorStatus(view.code), { ok: false, error: view });
      }
    },
  }), `mcp-client: GET/POST ${TASKS_PATH}`);

  // Agent tools
  ctx.effect(() => ctx.tools.register({
    name: 'mcp_servers',
    description: 'List configured MCP servers, their protocol version (2026-07-28 stateless or 2025-11-25 legacy), '
      + 'and enabled extensions (Tasks, MCP Apps). Tokens are never included.',
    parameters: { type: 'object', properties: {}, additionalProperties: false },
    output: { schema: { type: 'string' }, render: (_a, v) => [{ type: 'text', text: v }] },
    isConcurrencySafe: () => true,
    async execute() {
      const list = await readAllServers();
      return JSON.stringify({ ok: true, servers: list.map(publicServer) });
    },
  }), 'mcp-client: mcp_servers tool');

  ctx.effect(() => ctx.tools.register({
    name: 'mcp_list_tools',
    description: 'Discover tools exposed by a configured MCP server, including any MCP App ui:// resourceUri metadata.',
    parameters: {
      type: 'object',
      properties: { serverId: { type: 'string' } },
      required: ['serverId'],
      additionalProperties: false,
    },
    output: { schema: { type: 'string' }, render: (_a, v) => [{ type: 'text', text: v }] },
    isConcurrencySafe: () => true,
    async execute(args, exec) {
      const server = await getServerOrThrow(args.serverId);
      const result = await mcp.listTools(server, { signal: exec.signal });
      return JSON.stringify({ ok: true, serverId: server.id, ...result });
    },
  }), 'mcp-client: mcp_list_tools tool');

  ctx.effect(() => ctx.tools.register({
    name: 'mcp_call_tool',
    description: 'Invoke a tool on a configured MCP server. Set asTask=true to request asynchronous execution via '
      + 'the io.modelcontextprotocol/tasks (SEP-2663) extension.',
    parameters: {
      type: 'object',
      properties: {
        serverId: { type: 'string' },
        tool: { type: 'string' },
        arguments: { type: 'object' },
        asTask: { type: 'boolean' },
      },
      required: ['serverId', 'tool'],
      additionalProperties: false,
    },
    output: { schema: { type: 'string' }, render: (_a, v) => [{ type: 'text', text: v }] },
    isConcurrencySafe: () => false,
    async execute(args, exec) {
      const server = await getServerOrThrow(args.serverId);
      const outcome = await mcp.callTool(server, args.tool, args.arguments, {
        asTask: args.asTask === true,
        signal: exec.signal,
      });
      if (outcome.isTask) trackTask(outcome.task);
      return JSON.stringify({ ok: true, ...outcome });
    },
  }), 'mcp-client: mcp_call_tool tool');

  ctx.effect(() => ctx.tools.register({
    name: 'mcp_task',
    description: 'Manage long-running MCP Tasks (SEP-2663): list tracked tasks, poll status (get), submit input '
      + 'for input_required tasks (update), or cooperatively cancel (cancel).',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list', 'get', 'update', 'cancel'] },
        serverId: { type: 'string' },
        taskId: { type: 'string' },
        input: {},
      },
      required: ['action'],
      additionalProperties: false,
    },
    output: { schema: { type: 'string' }, render: (_a, v) => [{ type: 'text', text: v }] },
    isConcurrencySafe: () => false,
    async execute(args, exec) {
      if (args.action === 'list') {
        return JSON.stringify({ ok: true, tasks: [...tasks.values()] });
      }
      const server = await getServerOrThrow(args.serverId);
      let task;
      if (args.action === 'get') task = await mcp.getTask(server, args.taskId, { signal: exec.signal });
      else if (args.action === 'update') task = await mcp.updateTask(server, args.taskId, args.input, { signal: exec.signal });
      else if (args.action === 'cancel') task = await mcp.cancelTask(server, args.taskId, { signal: exec.signal });
      else throw new McpClientError('bad_request', 'action must be list, get, update, or cancel.');
      trackTask(task);
      return JSON.stringify({ ok: true, task });
    },
  }), 'mcp-client: mcp_task tool');

  ctx.effect(() => ctx.tools.register({
    name: 'mcp_read_resource',
    description: 'Read a resource or ui:// MCP App template (SEP-1865) from a configured MCP server.',
    parameters: {
      type: 'object',
      properties: {
        serverId: { type: 'string' },
        uri: { type: 'string' },
      },
      required: ['serverId', 'uri'],
      additionalProperties: false,
    },
    output: { schema: { type: 'string' }, render: (_a, v) => [{ type: 'text', text: v }] },
    isConcurrencySafe: () => true,
    async execute(args, exec) {
      const server = await getServerOrThrow(args.serverId);
      if (String(args.uri).startsWith('ui://')) {
        const result = await mcp.readUiApp(server, args.uri, { signal: exec.signal });
        return JSON.stringify({ ok: true, ...result });
      }
      const result = await mcp.readResource(server, args.uri, { signal: exec.signal });
      return JSON.stringify({ ok: true, ...result });
    },
  }), 'mcp-client: mcp_read_resource tool');
}
