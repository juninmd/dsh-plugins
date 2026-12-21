/**
 * A2UI renderer, Host half.
 *
 * Exposes authenticated HTTP routes for the browser panel and two agent tools:
 *   - `a2ui_render`: push A2UI v0.9/v0.9.1/v1.0 messages to render rich UI surfaces
 *   - `a2ui_actions`: read/drain user actions emitted from rendered surfaces
 */

import { createHostKit } from './host-kit.js';
import { A2UIProtocolError, SUPPORTED_VERSIONS, createA2UIStore, isPlainObject } from './protocol.js';

export const name = 'a2ui-renderer';
export const inject = ['webServer', 'connection', 'tools'];

export function apply(ctx) {
  const store = createA2UIStore();
  const kit = createHostKit(ctx, {
    plugin: name,
    knownErrors: [A2UIProtocolError],
    statuses: { surface_not_found: 404, surface_limit: 429, component_limit: 429 },
    maxBodyBytes: 256 * 1024,
  });

  kit.route('/api/a2ui/surfaces', {
    GET: () => ({
      ok: true,
      versions: SUPPORTED_VERSIONS,
      surfaces: store.listSurfaces(),
      pendingActions: store.getActions().length,
    }),
    DELETE: () => {
      store.clear();
      return { ok: true, surfaces: [] };
    },
  });

  kit.route('/api/a2ui/messages', {
    POST: ({ body }) => {
      const results = store.applyBatch(isPlainObject(body) && 'messages' in body ? body.messages : body);
      return { ok: true, applied: results.length, results, surfaces: store.listSurfaces() };
    },
  }, { anyJson: true });

  kit.route('/api/a2ui/actions', {
    GET: ({ url }) => ({ ok: true, actions: store.getActions({ drain: url.searchParams.get('drain') === '1' }) }),
    POST: ({ body }) => ({ ok: true, action: store.recordAction(body) }),
  });

  kit.tool({
    name: 'a2ui_render',
    description: 'Render interactive declarative UI surfaces (cards, forms, approvals, lists, progress bars) '
      + 'in the A2UI Surfaces panel using A2UI v0.9, v0.9.1, or v1.0 JSON messages '
      + '(createSurface, updateComponents, updateDataModel, deleteSurface, callRendererFunction, agentFunctionResponse). '
      + 'A ProgressBar without max reads values up to 1 as a fraction (0.7 is 70%) and larger ones as a percentage.',
    properties: {
      messages: {
        description: 'A single A2UI message object, an array of A2UI messages, JSONL text, or <a2ui-json> tagged text.',
      },
    },
    required: ['messages'],
    async execute(args) {
      const results = store.applyBatch(args.messages);
      return {
        ok: true,
        applied: results.length,
        surfaces: store.listSurfaceSummaries(),
        responses: results.filter((r) => r.type === 'callRendererFunction').map((r) => r.response),
      };
    },
  });

  kit.tool({
    name: 'a2ui_actions',
    description: 'Read user actions submitted from interactive A2UI surfaces (button clicks, form submissions, approvals). '
      + 'Each action carries the surface dataModel at the time of the click, so typed form values are included. '
      + 'Set drain=true to consume and clear the returned actions.',
    properties: {
      drain: {
        type: 'boolean',
        description: 'When true, clears returned actions from the pending queue.',
      },
    },
    async execute(args) {
      const actions = store.getActions({ drain: args.drain === true });
      return { ok: true, count: actions.length, actions };
    },
  });
}
