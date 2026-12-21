/**
 * A2UI renderer, Host half.
 *
 * Exposes authenticated HTTP routes for the browser panel and two agent tools:
 *   - `a2ui_render`: push A2UI v0.9/v0.9.1/v1.0 messages to render rich UI surfaces
 *   - `a2ui_actions`: read/drain user actions emitted from rendered surfaces
 */

import {
  A2UIProtocolError, SUPPORTED_VERSIONS, createA2UIStore,
} from './protocol.js';

export const name = 'a2ui-renderer';
export const inject = ['webServer', 'connection', 'tools'];

const SURFACES_PATH = '/api/a2ui/surfaces';
const MESSAGES_PATH = '/api/a2ui/messages';
const ACTIONS_PATH = '/api/a2ui/actions';
const MAX_BODY_BYTES = 256 * 1024;

export function apply(ctx) {
  const connection = ctx.connection;
  const webServer = ctx.webServer;
  const store = createA2UIStore();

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
    if (error instanceof A2UIProtocolError) {
      return { code: error.code, message: error.message };
    }
    return { code: 'internal_error', message: error instanceof Error ? error.message : String(error) };
  }

  function errorStatus(code) {
    switch (code) {
      case 'surface_not_found':
        return 404;
      case 'surface_limit':
      case 'component_limit':
        return 429;
      case 'internal_error':
        return 500;
      default:
        return 400;
    }
  }

  ctx.effect(() => webServer.register({
    kind: 'exact',
    auth: 'required',
    path: SURFACES_PATH,
    handler: async (req, res) => {
      if (rejected(req, res)) return;
      if (req.method === 'GET') {
        sendJson(res, 200, {
          ok: true,
          versions: SUPPORTED_VERSIONS,
          surfaces: store.listSurfaces(),
          pendingActions: store.getActions().length,
        });
        return;
      }
      if (req.method === 'DELETE') {
        store.clear();
        sendJson(res, 200, { ok: true, surfaces: [] });
        return;
      }
      res.statusCode = 405;
      res.setHeader('allow', 'GET, DELETE');
      res.end();
    },
  }), `a2ui-renderer: GET/DELETE ${SURFACES_PATH}`);

  ctx.effect(() => webServer.register({
    kind: 'exact',
    auth: 'required',
    path: MESSAGES_PATH,
    handler: async (req, res) => {
      if (rejected(req, res)) return;
      if (req.method !== 'POST') {
        res.statusCode = 405;
        res.setHeader('allow', 'POST');
        res.end();
        return;
      }
      const essence = String(req.headers['content-type'] ?? '').split(';', 1)[0].trim().toLowerCase();
      if (essence !== 'application/json') {
        sendJson(res, 415, {
          ok: false,
          error: { code: 'bad_request', message: 'content-type must be application/json' },
        });
        return;
      }
      const read = await readJsonBody(req);
      if (!read.ok) {
        sendJson(res, read.status, {
          ok: false,
          error: { code: read.code, message: read.code === 'payload_too_large' ? 'Body too large.' : 'Body must be JSON.' },
        });
        return;
      }
      try {
        const input = read.value && typeof read.value === 'object' && 'messages' in read.value
          ? read.value.messages
          : read.value;
        const results = store.applyBatch(input);
        sendJson(res, 200, {
          ok: true,
          applied: results.length,
          results,
          surfaces: store.listSurfaces(),
        });
      } catch (error) {
        const view = errorView(error);
        sendJson(res, errorStatus(view.code), { ok: false, error: view });
      }
    },
  }), `a2ui-renderer: POST ${MESSAGES_PATH}`);

  ctx.effect(() => webServer.register({
    kind: 'exact',
    auth: 'required',
    path: ACTIONS_PATH,
    handler: async (req, res) => {
      if (rejected(req, res)) return;
      if (req.method === 'GET') {
        const url = new URL(String(req.url ?? '/'), 'http://localhost');
        const drain = url.searchParams.get('drain') === '1';
        sendJson(res, 200, { ok: true, actions: store.getActions({ drain }) });
        return;
      }
      if (req.method !== 'POST') {
        res.statusCode = 405;
        res.setHeader('allow', 'GET, POST');
        res.end();
        return;
      }
      const essence = String(req.headers['content-type'] ?? '').split(';', 1)[0].trim().toLowerCase();
      if (essence !== 'application/json') {
        sendJson(res, 415, {
          ok: false,
          error: { code: 'bad_request', message: 'content-type must be application/json' },
        });
        return;
      }
      const read = await readJsonBody(req);
      if (!read.ok) {
        sendJson(res, read.status, {
          ok: false,
          error: { code: read.code, message: 'Body must be JSON.' },
        });
        return;
      }
      try {
        const action = store.recordAction(read.value);
        sendJson(res, 200, { ok: true, action });
      } catch (error) {
        const view = errorView(error);
        sendJson(res, errorStatus(view.code), { ok: false, error: view });
      }
    },
  }), `a2ui-renderer: GET/POST ${ACTIONS_PATH}`);

  ctx.effect(() => ctx.tools.register({
    name: 'a2ui_render',
    description: 'Render interactive declarative UI surfaces (cards, forms, approvals, lists, progress bars) '
      + 'in the A2UI Surfaces panel using A2UI v0.9, v0.9.1, or v1.0 JSON messages '
      + '(createSurface, updateComponents, updateDataModel, deleteSurface, callRendererFunction, agentFunctionResponse).',
    parameters: {
      type: 'object',
      properties: {
        messages: {
          description: 'A single A2UI message object, an array of A2UI messages, JSONL text, or <a2ui-json> tagged text.',
        },
      },
      required: ['messages'],
      additionalProperties: false,
    },
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: value }],
    },
    isConcurrencySafe: () => false,
    async execute(args) {
      const results = store.applyBatch(args.messages);
      return JSON.stringify({
        ok: true,
        applied: results.length,
        surfaces: store.listSurfaces().map((s) => ({
          surfaceId: s.surfaceId,
          version: s.version,
          title: s.title,
          componentCount: s.components.length,
        })),
        responses: results.filter((r) => r.type === 'callRendererFunction').map((r) => r.response),
      });
    },
  }), 'a2ui-renderer: a2ui_render tool');

  ctx.effect(() => ctx.tools.register({
    name: 'a2ui_actions',
    description: 'Read user actions submitted from interactive A2UI surfaces (button clicks, form submissions, approvals). '
      + 'Each action carries the surface dataModel at the time of the click, so typed form values are included. '
      + 'Set drain=true to consume and clear the returned actions.',
    parameters: {
      type: 'object',
      properties: {
        drain: {
          type: 'boolean',
          description: 'When true, clears returned actions from the pending queue.',
        },
      },
      additionalProperties: false,
    },
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: value }],
    },
    isConcurrencySafe: () => false,
    async execute(args) {
      const drain = Boolean(args && args.drain === true);
      const actions = store.getActions({ drain });
      return JSON.stringify({ ok: true, count: actions.length, actions });
    },
  }), 'a2ui-renderer: a2ui_actions tool');
}
