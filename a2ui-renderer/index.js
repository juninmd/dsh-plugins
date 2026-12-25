/**
 * A2UI renderer, Host half.
 *
 * Exposes authenticated HTTP routes for the browser half and two agent tools:
 *   - `a2ui_render`: push A2UI v0.9/v0.9.1/v1.0 messages to render rich UI surfaces in the chat
 *   - `a2ui_actions`: read/drain user actions that did not reach the chat
 */

import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createHostKit, pluginDataFile, writeJsonAtomic } from './host-kit.js';
import { A2UIProtocolError, SUPPORTED_VERSIONS, createA2UIStore, isPlainObject } from './protocol.js';

export const name = 'a2ui-renderer';
export const inject = ['webServer', 'connection', 'tools'];

const SAVE_DELAY_MS = 300;
/** A larger form stays in the queue, where the agent reads it only if it wants to. */
const MAX_MESSAGE_CHARS = 8000;

const CATALOG = [
  'Components are flat: { id, component, ...props }; the one with id "root" is drawn, and `children` lists ids. Any value can be { path: "/pointer" } into the dataModel, or { call: "formatString", args: { value: "Hi ${/name}" } } (also formatNumber, formatCurrency, formatDate, pluralize).',
  'Layout: Column, Row (justify, align), Card, List (children: ids, or { componentId, path } to repeat one component for each item of a list, with paths such as "name" relative to the item); Modal (trigger, content: ids); Tabs (tabs: [{ label, child }]); Divider.',
  'Content: Heading, Text (simple Markdown), Badge (text, variant success|warn|error); Icon (name, such as check, warning, person, calendarToday, mail); Image (url, alt), Video, AudioPlayer (url, description);',
  'Metric (label, value, delta, tone success|error, hint); ProgressBar (label, value, max; without max, up to 1 is a fraction and larger is a percentage);',
  'Table (columns: [{ key, label, type: text|number }], rows: [{...}], caption; the user can sort it; text shows a number as it is, such as a year or an id);',
  'Chart (kind bar|line|area|pie|donut, title, unit, labels: [...], series: [{ name, values: [...] }], stacked; or data: [{ label, value }]).',
  'Input: TextField, TextArea, CheckBox, DateTimeInput (label, value: { path }); Select (+ options: [{ label, value }] or a list of texts); ChoicePicker (options, value: a list, variant mutuallyExclusive|multipleSelection, displayStyle checkbox|chips); Slider (min, max, steps); any of them, and Button, takes checks: [{ condition: { call: "required|email|length|numeric", args }, message }]; Button (label, variant primary|danger, action: { name, context }).',
].join(' ');

function readSaved(file, logger) {
  try {
    return JSON.parse(readFileSync(file, 'utf8')).surfaces;
  } catch (error) {
    if (error.code !== 'ENOENT') logger?.warn?.('a2ui-renderer: could not read %s, starting empty: %s', file, error.message);
    return [];
  }
}

export function apply(ctx, config = {}) {
  const file = typeof config.stateFile === 'string' && config.stateFile !== '' ? config.stateFile : pluginDataFile(name, 'surfaces.json');
  const store = createA2UIStore();
  store.restore(readSaved(file, ctx.logger));
  const kit = createHostKit(ctx, {
    plugin: name,
    knownErrors: [A2UIProtocolError],
    statuses: { surface_not_found: 404, component_limit: 429 },
    maxBodyBytes: 256 * 1024,
  });

  /* ---------- surfaces outlive a restart, like the chats that show them ---------- */

  let timer = null;
  function save() {
    clearTimeout(timer);
    timer = null;
    try {
      writeJsonAtomic(file, { version: 1, surfaces: store.listSurfaces() });
    } catch (error) {
      ctx.logger?.warn?.('a2ui-renderer: could not write %s: %s', file, error.message);
    }
  }
  function changed() {
    if (timer === null) timer = setTimeout(save, SAVE_DELAY_MS).unref();
  }
  ctx.effect(() => () => { if (timer !== null) save(); }, 'a2ui-renderer: save surfaces');

  /* ---------- clicks answer in the chat where the surface is ---------- */

  let sessions = null;
  ctx.plugin({
    name: 'a2ui-renderer-sessions',
    inject: ['sessionController'],
    apply(sub) {
      sessions = sub.sessionController;
      sub.effect(() => () => { sessions = null; }, 'a2ui-renderer: session controller');
    },
  });

  /** Send a click as the user's message. Answers whether the chat took it. */
  async function deliver(sessionId, action, label, isEdited) {
    const { context, dataModel } = action;
    // The agent wrote the data itself, so next to a context it only needs what the user changed.
    const hasContext = Object.keys(context).length > 0;
    const payload = JSON.stringify(hasContext ? (isEdited ? { context, dataModel } : context) : dataModel ?? {});
    if (!sessions || payload.length > MAX_MESSAGE_CHARS) return false;
    const text = `${label}\n\n[A2UI action "${action.name}" on "${action.surfaceId}"]\n${payload}`;
    try {
      await sessions.prompt({ requestId: randomUUID(), sessionId, mode: 'queue', content: [{ type: 'text', text }] }, AbortSignal.timeout(30_000));
      return true;
    } catch (error) {
      ctx.logger?.warn?.('a2ui-renderer: the chat did not take an action: %s', error?.message ?? error);
      return false;
    }
  }

  async function act(body) {
    const sessionId = typeof body.sessionId === 'string' ? body.sessionId : '';
    // It waits for `a2ui_actions` unless a chat takes it.
    const before = JSON.stringify(store.listSurfaces().find(({ surfaceId }) => surfaceId === body.surfaceId)?.dataModel);
    const action = store.recordAction(body);
    changed();
    const label = typeof body.label === 'string' && body.label.trim() !== '' ? body.label.trim().slice(0, 200) : action.name;
    const delivered = sessionId !== '' && await deliver(sessionId, action, label, before !== JSON.stringify(action.dataModel));
    if (delivered) store.settleAction(action.id);
    return { ok: true, delivered, action };
  }

  kit.route('/api/a2ui/surfaces', {
    GET: () => ({
      ok: true,
      versions: SUPPORTED_VERSIONS,
      now: Date.now(),
      surfaces: store.listSurfaces(),
      pendingActions: store.getActions().length,
    }),
    DELETE: () => {
      store.clear();
      changed();
      return { ok: true, surfaces: [] };
    },
  });

  kit.route('/api/a2ui/messages', {
    POST: ({ body }) => {
      const results = store.applyBatch(isPlainObject(body) && 'messages' in body ? body.messages : body);
      changed();
      return { ok: true, applied: results.length, results, surfaces: store.listSurfaces() };
    },
  }, { anyJson: true });

  kit.route('/api/a2ui/actions', {
    GET: ({ url }) => ({ ok: true, actions: store.getActions({ drain: url.searchParams.get('drain') === '1' }) }),
    POST: ({ body }) => act(body),
  });

  kit.tool({
    name: 'a2ui_render',
    description: 'Draw an interactive interface inside your answer in the chat: charts, sortable tables, metrics, tabs, cards, forms, and approvals. '
      + 'Prefer it over text for numbers to compare, trends, and choices. '
      + 'Send A2UI messages (v0.9, v0.9.1, v1.0): createSurface { surfaceId, title, dataModel }, then updateComponents { surfaceId, components }; '
      + 'updateDataModel { surfaceId, path, value } and deleteSurface { surfaceId } change it later; callRendererFunction and agentFunctionResponse also work. '
      + 'Use a new surfaceId for each new interface. A button click comes back as the user\'s next message, with the form values, so end your turn after drawing one. '
      + CATALOG,
    properties: {
      messages: {
        description: 'A single A2UI message object, an array of A2UI messages, JSONL text, or <a2ui-json> tagged text.',
      },
    },
    required: ['messages'],
    async execute(args, exec) {
      const sessionId = exec?.agent?.session?.id ?? exec?.agent?.id;
      const results = store.applyBatch(args.messages, { sessionId });
      const drawn = [...new Set(results.filter(({ type }) => type === 'createSurface' || type === 'updateComponents').map(({ surfaceId }) => surfaceId))];
      if (sessionId) store.markDrawn(drawn, { sessionId, at: Date.now() });
      changed();
      return {
        ok: true,
        applied: results.length,
        surfaces: store.summarize(results.flatMap(({ surfaceId }) => surfaceId ?? [])),
        drawn,
        responses: results.filter((r) => r.type === 'callRendererFunction').map((r) => r.response),
      };
    },
  });

  kit.tool({
    name: 'a2ui_actions',
    description: 'Read button clicks and form submissions from A2UI surfaces that did not arrive as a chat message: '
      + 'those made in the A2UI panel, or with more data than a message takes. '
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
