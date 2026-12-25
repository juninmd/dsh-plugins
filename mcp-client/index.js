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
  RECORD_ID_PATTERN, createHostKit, grantPayload, readGrants, sameOrigin,
} from './host-kit.js';
import {
  McpClientError, SCOPE, SPEC_2026, SUPPORTED_VERSIONS,
  createMcpClient, normalizeExtensions, normalizeServerUrl,
  normalizeVersion, serverIdFor,
} from './protocol.js';
import { createTaskStore, defaultTasksFile } from './task-store.js';

export const name = 'mcp-client';
export const inject = ['webServer', 'connection', 'credentials', 'tools'];

const UPSTREAM_FAILURES = [
  'timeout', 'network', 'http_error', 'invalid_json', 'invalid_sse', 'empty_response', 'rpc_error', 'session_expired',
];

export function apply(ctx, config = {}) {
  const credentials = ctx.credentials;
  const mcp = createMcpClient();
  const tasks = createTaskStore({
    file: typeof config.stateFile === 'string' && config.stateFile !== '' ? config.stateFile : defaultTasksFile(),
  });
  if (tasks.loadError) ctx.logger?.warn?.('mcp-client: could not read %s, starting empty: %s', tasks.file, tasks.loadError.message);
  const kit = createHostKit(ctx, {
    plugin: name,
    knownErrors: [McpClientError],
    statuses: {
      not_found: 404,
      conflict: 409,
      unauthorized: 422,
      forbidden: 422,
      ...Object.fromEntries(UPSTREAM_FAILURES.map((code) => [code, 502])),
    },
    maxBodyBytes: 128 * 1024,
  });

  function parseServer(p) {
    if (p === null || typeof p.url !== 'string') return null;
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

  async function readServer(id) {
    return parseServer(grantPayload(await credentials.readRecord(`${SCOPE}/${id}`)));
  }

  async function readAllServers() {
    const list = await readGrants(credentials, SCOPE, parseServer);
    return list.sort((a, b) => a.name.localeCompare(b.name));
  }

  async function getServerOrThrow(serverId) {
    if (typeof serverId !== 'string' || !RECORD_ID_PATTERN.test(serverId)) {
      throw new McpClientError('invalid_server_id', 'Provide a valid serverId.');
    }
    const server = await readServer(serverId);
    if (!server) throw new McpClientError('not_found', `MCP server "${serverId}" was not found.`);
    return { ...server, id: serverId };
  }

  /** Tracking is a convenience: a disk error must not fail the MCP call that already happened. */
  function keepTasks(change) {
    try {
      change();
    } catch (error) {
      ctx.logger?.warn?.('mcp-client: could not save tracked tasks to %s: %s', tasks.file, error.message);
    }
  }

  function trackTask(task) {
    if (!task || !task.taskId) return task;
    keepTasks(() => tasks.track(task));
    return task;
  }

  /** One task operation, shared by the panel route and the agent tool. */
  async function runTaskAction({ action, serverId, taskId: rawTaskId, input }, options = {}) {
    if (action === 'list') return { ok: true, tasks: tasks.list() };
    const server = await getServerOrThrow(serverId);
    const taskId = typeof rawTaskId === 'string' ? rawTaskId.trim() : '';
    if (!taskId) throw new McpClientError('invalid_task_id', 'Provide a taskId.');
    let task;
    if (action === 'get') task = await mcp.getTask(server, taskId, options);
    else if (action === 'update') task = await mcp.updateTask(server, taskId, input, options);
    else if (action === 'cancel') task = await mcp.cancelTask(server, taskId, options);
    else throw new McpClientError('bad_request', 'action must be list, get, update, or cancel.');
    trackTask(task);
    return { ok: true, task };
  }

  async function runTool({ serverId, tool, arguments: args, asTask }, options = {}) {
    const server = await getServerOrThrow(serverId);
    const toolName = typeof tool === 'string' ? tool.trim() : '';
    if (!toolName) throw new McpClientError('invalid_tool', 'Provide a tool name.');
    const outcome = await mcp.callTool(server, toolName, args, { ...options, asTask: asTask === true });
    if (outcome.isTask) trackTask(outcome.task);
    return { ok: true, ...outcome };
  }

  async function discoverTools(serverId, options = {}) {
    const server = await getServerOrThrow(serverId);
    return { ok: true, serverId: server.id, ...await mcp.listTools(server, options) };
  }

  /** `ui://` resources are MCP Apps, which get their own validation. */
  async function readResource(serverId, uri, options = {}) {
    const server = await getServerOrThrow(serverId);
    const read = String(uri).startsWith('ui://') ? mcp.readUiApp : mcp.readResource;
    return { ok: true, ...await read(server, uri, options) };
  }

  /** Drop what is kept in memory for a server that no longer exists under this id. */
  function forgetServer(id) {
    mcp.invalidateCache(id);
    keepTasks(() => tasks.forgetServer(id));
  }

  async function saveServer(body) {
    const url = normalizeServerUrl(body.url);
    const protocolVersion = normalizeVersion(body.protocolVersion);
    const extensions = normalizeExtensions(body.extensions);
    const nextId = serverIdFor(url);
    const requestedId = typeof body.id === 'string' && RECORD_ID_PATTERN.test(body.id) ? body.id : null;
    if (requestedId && requestedId !== nextId && await readServer(nextId)) {
      throw new McpClientError('conflict', 'A server with this address already exists.');
    }
    const prev = await readServer(requestedId ?? nextId);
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
      forgetServer(requestedId);
    }
    mcp.invalidateCache(nextId);
    return publicServer(payload);
  }

  async function deleteServer(body) {
    const id = typeof body.id === 'string' && RECORD_ID_PATTERN.test(body.id) ? body.id : '';
    if (!id) throw new McpClientError('invalid_server_id', 'Provide a valid server id.');
    await credentials.deleteRecord(`${SCOPE}/${id}`);
    forgetServer(id);
    return { ok: true };
  }

  async function testServer(body) {
    const server = await getServerOrThrow(body.id);
    const { tools, cached, incomplete = false } = await mcp.listTools(server);
    return {
      ok: true,
      server: publicServer(server),
      toolCount: tools.length,
      appToolCount: tools.filter((t) => Boolean(t.uiResourceUri)).length,
      cached,
      incomplete,
    };
  }

  /** Aborts when the browser gives up on the request, so a cancelled tool does not keep the server busy. */
  function signalOf(res) {
    const gone = new AbortController();
    res.once?.('close', () => { if (!res.writableEnded) gone.abort(); });
    return gone.signal;
  }

  kit.route('/api/mcp/servers', {
    GET: async () => ({ ok: true, versions: SUPPORTED_VERSIONS, servers: (await readAllServers()).map(publicServer) }),
    POST: async ({ body }) => {
      if (body.action === 'save') return { ok: true, server: await saveServer(body) };
      if (body.action === 'delete') return deleteServer(body);
      if (body.action === 'test') return testServer(body);
      throw new McpClientError('bad_request', 'action must be save, delete, or test.');
    },
  });

  kit.route('/api/mcp/tools', { GET: ({ url }) => discoverTools(url.searchParams.get('serverId')) });

  kit.route('/api/mcp/call', { POST: ({ body, res }) => runTool(body, { signal: signalOf(res) }) });

  kit.route('/api/mcp/resources', {
    GET: async ({ url }) => {
      const serverId = url.searchParams.get('serverId');
      const uri = url.searchParams.get('uri');
      if (uri) return readResource(serverId, uri);
      return { ok: true, ...await mcp.listResources(await getServerOrThrow(serverId)) };
    },
  });

  kit.route('/api/mcp/tasks', {
    GET: () => runTaskAction({ action: 'list' }),
    POST: ({ body }) => runTaskAction(body),
  });

  kit.tool({
    name: 'mcp_servers',
    description: 'List configured MCP servers, their protocol version (2026-07-28 stateless or 2025-11-25 legacy), '
      + 'and enabled extensions (Tasks, MCP Apps). Tokens are never included.',
    concurrent: true,
    async execute() {
      const list = await readAllServers();
      return { ok: true, servers: list.map(publicServer) };
    },
  });

  kit.tool({
    name: 'mcp_list_tools',
    description: 'Discover tools exposed by a configured MCP server, including any MCP App ui:// resourceUri metadata.',
    properties: { serverId: { type: 'string' } },
    required: ['serverId'],
    concurrent: true,
    execute: (args, exec) => discoverTools(args.serverId, { signal: exec.signal }),
  });

  kit.tool({
    name: 'mcp_call_tool',
    description: 'Invoke a tool on a configured MCP server. Set asTask=true to request asynchronous execution via '
      + 'the io.modelcontextprotocol/tasks (SEP-2663) extension.',
    properties: {
      serverId: { type: 'string' },
      tool: { type: 'string' },
      arguments: { type: 'object' },
      asTask: { type: 'boolean' },
    },
    required: ['serverId', 'tool'],
    execute: (args, exec) => runTool(args, { signal: exec.signal }),
  });

  kit.tool({
    name: 'mcp_task',
    description: 'Manage long-running MCP Tasks (SEP-2663): list tracked tasks, poll status (get), submit input '
      + 'for input_required tasks (update), or cooperatively cancel (cancel).',
    properties: {
      action: { type: 'string', enum: ['list', 'get', 'update', 'cancel'] },
      serverId: { type: 'string' },
      taskId: { type: 'string' },
      input: {},
    },
    required: ['action'],
    execute: (args, exec) => runTaskAction(args, { signal: exec.signal }),
  });

  kit.tool({
    name: 'mcp_read_resource',
    description: 'Read a resource or ui:// MCP App template (SEP-1865) from a configured MCP server.',
    properties: {
      serverId: { type: 'string' },
      uri: { type: 'string' },
    },
    required: ['serverId', 'uri'],
    concurrent: true,
    execute: (args, exec) => readResource(args.serverId, args.uri, { signal: exec.signal }),
  });
}
