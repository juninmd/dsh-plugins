/**
 * Model Context Protocol (MCP) client engine.
 *
 * Primary target: MCP 2026-07-28 stateless core:
 *   - Sends `MCP-Protocol-Version: 2026-07-28` and `Mcp-Method: <method>` on every HTTP request
 *   - No mandatory `initialize` handshake or `Mcp-Session-Id` header
 *   - Supports formal Extensions framework:
 *       - `io.modelcontextprotocol/tasks` (SEP-2663: tasks/get, tasks/update, tasks/cancel)
 *       - `io.modelcontextprotocol/ui` (SEP-1865: MCP Apps with ui:// + text/html;profile=mcp-app)
 *   - Supports HTTP ETag / If-None-Match caching for cacheable read methods
 *   - Parses both JSON and Streamable HTTP SSE (`text/event-stream`) responses
 *
 * Also supports legacy `2025-11-25` mode (per-server setting) with `initialize` + `Mcp-Session-Id`.
 */

import crypto from 'node:crypto';
import { fetchWithDeadline } from './host-kit.js';

export const SCOPE = 'mcp-client';
export const SPEC_2026 = '2026-07-28';
export const SPEC_2025 = '2025-11-25';
export const SUPPORTED_VERSIONS = [SPEC_2026, SPEC_2025];

export const EXT_TASKS = 'io.modelcontextprotocol/tasks';
export const EXT_UI = 'io.modelcontextprotocol/ui';
export const MCP_APP_MIME = 'text/html;profile=mcp-app';

export const DEFAULT_TIMEOUT_MS = 20_000;
/** A tool may do real work: a build, a report, a slow query. */
export const CALL_TIMEOUT_MS = 240_000;
/** A server that never stops answering `nextCursor` must not hold the list forever. */
export const MAX_LIST_PAGES = 50;
/** All the pages together may take as long as this many slow requests. */
const LIST_ROUNDS = 3;
/** ETag entries kept across all servers; `resources/read` keys grow with every distinct URI. */
export const MAX_ETAG_ENTRIES = 256;
export const CACHEABLE_METHODS = new Set([
  'tools/list',
  'resources/list',
  'resources/read',
  'prompts/list',
]);

export const TASK_STATUSES = new Set([
  'working',
  'input_required',
  'completed',
  'failed',
  'cancelled',
]);

export class McpClientError extends Error {
  constructor(code, message, { rpcCode = null, status = null, reason } = {}) {
    super(message);
    this.name = 'McpClientError';
    this.code = code;
    this.rpcCode = rpcCode;
    this.status = status;
    this.reason = reason;
  }
}

export function normalizeServerUrl(raw) {
  if (typeof raw !== 'string') {
    throw new McpClientError('invalid_url', 'Enter a valid HTTP or HTTPS MCP server URL.');
  }
  const trimmed = raw.trim();
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new McpClientError('invalid_url', 'Enter a valid HTTP or HTTPS MCP server URL.');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new McpClientError('invalid_url', 'MCP server URL must use http:// or https://.');
  }
  parsed.hash = '';
  return parsed.toString();
}

export function normalizeVersion(raw) {
  if (raw === undefined || raw === null || String(raw).trim() === '') return SPEC_2026;
  const v = String(raw).trim();
  if (!SUPPORTED_VERSIONS.includes(v)) {
    throw new McpClientError('invalid_version', `Unsupported MCP protocol version "${v}".`);
  }
  return v;
}

export function normalizeExtensions(raw) {
  const input = raw && typeof raw === 'object' ? raw : {};
  return {
    tasks: input.tasks !== false,
    ui: input.ui !== false,
  };
}

export function serverIdFor(endpointUrl) {
  const digest = crypto.createHash('sha256').update(endpointUrl).digest('hex').slice(0, 12);
  let host = 'server';
  try {
    host = new URL(endpointUrl).hostname.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24) || 'server';
  } catch {
    host = 'server';
  }
  if (!/^[a-z]/.test(host)) host = `s-${host}`;
  return `${host}-${digest}`;
}

export function buildClientCapabilities(extensions) {
  const caps = {};
  const ext = normalizeExtensions(extensions);
  const declared = {};
  if (ext.tasks) declared[EXT_TASKS] = {};
  if (ext.ui) declared[EXT_UI] = { mimeTypes: [MCP_APP_MIME] };
  if (Object.keys(declared).length > 0) {
    caps.extensions = declared;
  }
  return caps;
}

export function extractToolUiUri(tool) {
  if (!tool || typeof tool !== 'object') return null;
  const meta = tool._meta;
  if (!meta || typeof meta !== 'object') return null;
  // Standard SEP-1865 key: _meta.ui.resourceUri
  if (meta.ui && typeof meta.ui === 'object' && typeof meta.ui.resourceUri === 'string') {
    const uri = meta.ui.resourceUri.trim();
    if (uri.startsWith('ui://')) return uri;
  }
  // Early draft compatibility: _meta['ui/resourceUri']
  if (typeof meta['ui/resourceUri'] === 'string') {
    const uri = meta['ui/resourceUri'].trim();
    if (uri.startsWith('ui://')) return uri;
  }
  return null;
}

export function validateUiResource(uri, contentItem) {
  if (typeof uri !== 'string' || !uri.startsWith('ui://')) {
    throw new McpClientError('invalid_ui_uri', 'MCP App resource URI must start with ui://.');
  }
  if (!contentItem || typeof contentItem !== 'object') {
    throw new McpClientError('invalid_ui_resource', 'MCP App resource content is missing.');
  }
  const mime = typeof contentItem.mimeType === 'string'
    ? contentItem.mimeType.split(';').map((s) => s.trim().toLowerCase()).join(';')
    : '';
  if (mime !== MCP_APP_MIME) {
    throw new McpClientError('invalid_ui_mime', `MCP App mimeType must be "${MCP_APP_MIME}" (got "${contentItem.mimeType || ''}").`);
  }
  if (typeof contentItem.text !== 'string') {
    throw new McpClientError('invalid_ui_resource', 'MCP App resource must provide HTML text content.');
  }
  return {
    uri,
    mimeType: MCP_APP_MIME,
    html: contentItem.text,
    csp: contentItem._meta?.ui?.csp ?? null,
    permissions: contentItem._meta?.ui?.permissions ?? null,
  };
}

/**
 * Parse a JSON-RPC response from either JSON text or an SSE stream body.
 */
export function parseRpcBody(text, contentType, expectedId) {
  const ct = String(contentType ?? '').toLowerCase();
  const trimmed = String(text ?? '').trim();
  if (trimmed === '') {
    throw new McpClientError('empty_response', 'MCP server returned an empty response.');
  }

  if (ct.includes('text/event-stream')) {
    let fallback = null;
    let pos = 0;
    const len = trimmed.length;
    while (pos < len) {
      let end = trimmed.indexOf('\n', pos);
      if (end === -1) end = len;
      const lineEnd = end > pos && trimmed.charCodeAt(end - 1) === 13 ? end - 1 : end;
      let start = pos;
      while (start < lineEnd && trimmed.charCodeAt(start) <= 32) start += 1;
      pos = end + 1;
      if (trimmed.startsWith('data:', start)) {
        const chunk = trimmed.slice(start + 5, lineEnd).trim();
        if (chunk === '' || chunk === '[DONE]') continue;
        let msg;
        try {
          msg = JSON.parse(chunk);
        } catch {
          continue;
        }
        if (!msg || typeof msg !== 'object') continue;
        if (msg.id === expectedId) return msg;
        if ('result' in msg || 'error' in msg) fallback = msg;
      }
    }
    if (fallback) return fallback;
    throw new McpClientError('invalid_sse', 'No JSON-RPC response found in event stream.');
  }

  try {
    return JSON.parse(trimmed);
  } catch {
    throw new McpClientError('invalid_json', 'MCP server did not return valid JSON.');
  }
}

export function normalizeTaskRecord(raw, serverId) {
  const obj = raw && typeof raw === 'object' ? raw : {};
  const taskObj = obj.task && typeof obj.task === 'object' ? obj.task : obj;
  const taskId = typeof taskObj.taskId === 'string'
    ? taskObj.taskId
    : (typeof taskObj.id === 'string' ? taskObj.id : '');
  const status = typeof taskObj.status === 'string' && TASK_STATUSES.has(taskObj.status)
    ? taskObj.status
    : 'working';
  return {
    serverId,
    taskId,
    status,
    statusMessage: typeof taskObj.statusMessage === 'string' ? taskObj.statusMessage : null,
    inputRequest: taskObj.inputRequest ?? null,
    result: taskObj.result ?? (obj.result !== undefined && obj.task === undefined ? obj.result : null),
    error: taskObj.error ?? null,
    pollIntervalMs: typeof taskObj.pollIntervalMs === 'number' ? taskObj.pollIntervalMs : null,
    updatedAt: new Date().toISOString(),
  };
}

function makeCacheKey(serverId, method, params) {
  return `${serverId}|${method}|${JSON.stringify(params ?? {})}`;
}

/**
 * Create an MCP client instance supporting stateless 2026-07-28 and legacy 2025-11-25.
 */
export function createMcpClient({ fetchImpl = globalThis.fetch, timeoutMs = DEFAULT_TIMEOUT_MS, callTimeoutMs = CALL_TIMEOUT_MS } = {}) {
  const etagCache = new Map();
  const legacySessions = new Map();
  let nextId = 1;

  function buildHeaders(server, method, extra = {}) {
    const headers = {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      'mcp-protocol-version': server.protocolVersion || SPEC_2026,
      ...extra,
    };
    if ((server.protocolVersion || SPEC_2026) === SPEC_2026 && method) {
      headers['mcp-method'] = method;
    }
    if (server.token) {
      headers.authorization = `Bearer ${server.token}`;
    }
    if (server.protocolVersion === SPEC_2025) {
      const sessionId = legacySessions.get(server.id);
      if (sessionId) headers['mcp-session-id'] = sessionId;
    }
    return headers;
  }

  async function rawRpc(server, method, params = {}, { signal, skipCache = false } = {}) {
    const deadlineMs = method === 'tools/call' ? callTimeoutMs : timeoutMs;
    const id = nextId++;
    const version = server.protocolVersion || SPEC_2026;
    const isCacheable = CACHEABLE_METHODS.has(method) && !skipCache;
    const cacheKey = isCacheable ? makeCacheKey(server.id, method, params) : null;
    const cached = cacheKey ? etagCache.get(cacheKey) : undefined;

    const extraHeaders = {};
    if (cached && cached.etag) {
      extraHeaders['if-none-match'] = cached.etag;
    }

    const bodyParams = { ...(params && typeof params === 'object' ? params : {}) };
    if (version === SPEC_2026) {
      const caps = buildClientCapabilities(server.extensions);
      bodyParams._meta = {
        ...(bodyParams._meta && typeof bodyParams._meta === 'object' ? bodyParams._meta : {}),
        clientInfo: { name: 'dsh-mcp-client', version: '1.0.0' },
        capabilities: caps,
      };
    }

    const headers = buildHeaders(server, method, extraHeaders);
    const { response, text } = await fetchWithDeadline(server.url, {
      method: 'POST',
      headers,
      body: JSON.stringify({ jsonrpc: '2.0', id, method, params: bodyParams }),
    }, { ErrorClass: McpClientError, timeoutMs: deadlineMs, signal, fetchImpl }, async (response) => ({
      response,
      text: response.ok ? await response.text() : '',
    }));

    const returnedSession = response.headers?.get?.('mcp-session-id');
    if (version === SPEC_2025 && returnedSession) {
      legacySessions.set(server.id, returnedSession);
    }

    if (response.status === 304 && cached) {
      // Revalidated entries move to the back, so eviction drops the least recently used.
      etagCache.delete(cacheKey);
      etagCache.set(cacheKey, cached);
      return { result: cached.result, cached: true, etag: cached.etag };
    }

    if (response.status === 401) {
      throw new McpClientError('unauthorized', 'MCP server rejected authentication (401).', { status: 401 });
    }
    if (response.status === 403) {
      throw new McpClientError('forbidden', 'MCP server denied access (403).', { status: 403 });
    }
    if (response.status === 404 && version === SPEC_2025 && headers['mcp-session-id']) {
      throw new McpClientError('session_expired', 'The MCP session expired.', { status: 404 });
    }
    if (!response.ok) {
      throw new McpClientError('http_error', `MCP server returned HTTP ${response.status}.`, { status: response.status });
    }

    const rpc = parseRpcBody(text, response.headers?.get?.('content-type'), id);
    if (rpc && rpc.error) {
      const rpcCode = typeof rpc.error.code === 'number' ? rpc.error.code : null;
      const msg = typeof rpc.error.message === 'string' ? rpc.error.message : 'MCP RPC error.';
      if (rpcCode === -32021) {
        throw new McpClientError('extension_required', msg, { rpcCode });
      }
      throw new McpClientError('rpc_error', msg, { rpcCode });
    }

    const etag = response.headers?.get?.('etag') || null;
    if (cacheKey && etag) {
      etagCache.delete(cacheKey);
      etagCache.set(cacheKey, { etag, result: rpc.result });
      // Map keeps insertion order, so the first key is the least recently used.
      if (etagCache.size > MAX_ETAG_ENTRIES) etagCache.delete(etagCache.keys().next().value);
    }

    return { result: rpc.result, cached: false, etag };
  }

  async function ensureLegacySession(server, signal) {
    if (server.protocolVersion !== SPEC_2025) return;
    if (legacySessions.has(server.id)) return;
    await rawRpc(server, 'initialize', {
      protocolVersion: SPEC_2025,
      capabilities: buildClientCapabilities(server.extensions),
      clientInfo: { name: 'dsh-mcp-client', version: '1.0.0' },
    }, { signal, skipCache: true });
    // Best-effort initialized notification for legacy servers.
    try {
      await fetchWithDeadline(server.url, {
        method: 'POST',
        headers: buildHeaders(server, null),
        body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized', params: {} }),
      }, { ErrorClass: McpClientError, timeoutMs, signal, fetchImpl }, () => undefined);
    } catch {
      // Non-fatal on stateless/tolerant legacy endpoints.
    }
  }

  async function call(server, method, params = {}, options = {}) {
    if (server.protocolVersion !== SPEC_2025 || method === 'initialize') return rawRpc(server, method, params, options);
    await ensureLegacySession(server, options.signal);
    try {
      return await rawRpc(server, method, params, options);
    } catch (error) {
      if (!(error instanceof McpClientError) || error.code !== 'session_expired') throw error;
      // Streamable HTTP: a 404 for a session id means the client must start a new session.
      legacySessions.delete(server.id);
      await ensureLegacySession(server, options.signal);
      return rawRpc(server, method, params, options);
    }
  }

  /**
   * Every page of a list; `field` names the array in each answer and `key` what tells its items apart.
   * `cached` when no page changed, `incomplete` when a later page failed or took too long.
   */
  async function listAll(server, method, { field, key }, options) {
    const items = new Map();
    const seen = new Set();
    const until = Date.now() + LIST_ROUNDS * timeoutMs;
    let cached = true;
    let cursor;
    let incomplete = false;
    do {
      seen.add(cursor);
      let page;
      try {
        page = await call(server, method, cursor === undefined ? {} : { cursor }, options);
      } catch (error) {
        // What was read is worth more than an error, unless there is nothing or the user gave up.
        if (cursor === undefined || error?.code === 'aborted') throw error;
        incomplete = true;
        break;
      }
      const found = page.result?.[field];
      for (const item of Array.isArray(found) ? found : []) items.set(item?.[key] ?? items.size, item);
      cached &&= page.cached;
      cursor = page.result?.nextCursor;
      if (typeof cursor !== 'string' || cursor === '' || seen.has(cursor)) break;
      incomplete = seen.size >= MAX_LIST_PAGES || Date.now() > until;
    } while (!incomplete);
    return { items: [...items.values()], cached, ...(incomplete ? { incomplete } : {}) };
  }

  async function listTools(server, options = {}) {
    const { items: tools, ...rest } = await listAll(server, 'tools/list', { field: 'tools', key: 'name' }, options);
    const enriched = tools.map((tool) => ({
      ...tool,
      uiResourceUri: extractToolUiUri(tool),
    }));
    return { tools: enriched, ...rest };
  }

  async function callTool(server, toolName, args = {}, { asTask = false, signal } = {}) {
    const params = { name: toolName, arguments: args && typeof args === 'object' ? args : {} };
    if (asTask) {
      params._meta = {
        extensions: {
          [EXT_TASKS]: { requested: true },
        },
      };
    }
    const { result } = await call(server, 'tools/call', params, { signal, skipCache: true });
    if (result && typeof result === 'object' && (result.task || (result.taskId && result.status))) {
      return { isTask: true, task: normalizeTaskRecord(result, server.id), raw: result };
    }
    return { isTask: false, result };
  }

  async function listResources(server, options = {}) {
    const { items: resources, ...rest } = await listAll(server, 'resources/list', { field: 'resources', key: 'uri' }, options);
    return { resources, ...rest };
  }

  async function readResource(server, uri, options = {}) {
    const { result, cached } = await call(server, 'resources/read', { uri }, options);
    return { contents: Array.isArray(result?.contents) ? result.contents : [], cached };
  }

  async function readUiApp(server, uri, options = {}) {
    if (typeof uri !== 'string' || !uri.startsWith('ui://')) {
      throw new McpClientError('invalid_ui_uri', 'MCP App URI must start with ui://.');
    }
    const { contents, cached } = await readResource(server, uri, options);
    const first = contents[0];
    return { app: validateUiResource(uri, first), cached };
  }

  async function getTask(server, taskId, options = {}) {
    const { result } = await call(server, 'tasks/get', { taskId }, { ...options, skipCache: true });
    return normalizeTaskRecord(result, server.id);
  }

  async function updateTask(server, taskId, input, options = {}) {
    const { result } = await call(server, 'tasks/update', { taskId, input }, { ...options, skipCache: true });
    return normalizeTaskRecord(result, server.id);
  }

  async function cancelTask(server, taskId, options = {}) {
    const { result } = await call(server, 'tasks/cancel', { taskId }, { ...options, skipCache: true });
    return normalizeTaskRecord(result, server.id);
  }

  function invalidateCache(serverId) {
    for (const key of etagCache.keys()) {
      if (key.startsWith(`${serverId}|`)) etagCache.delete(key);
    }
    legacySessions.delete(serverId);
  }

  return {
    call,
    listTools,
    callTool,
    listResources,
    readResource,
    readUiApp,
    getTask,
    updateTask,
    cancelTask,
    invalidateCache,
  };
}
