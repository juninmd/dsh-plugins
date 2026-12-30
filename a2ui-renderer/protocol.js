/**
 * A2UI (Agent-to-User Interface) protocol engine.
 *
 * Supports A2UI v0.9 / v0.9.1 and v1.0 message envelopes:
 *   - createSurface
 *   - updateComponents
 *   - updateDataModel
 *   - deleteSurface
 *   - callRendererFunction (v1.0)
 *   - agentFunctionResponse (v1.0)
 *
 * All data binding uses RFC 6901 JSON Pointers with prototype-pollution guards.
 */

import { A2UIProtocolError, deletePointer, isPlainObject, sanitizeUrl, setPointer } from './pointer.js';

export * from './pointer.js';

export const SUPPORTED_VERSIONS = ['v0.9', 'v0.9.1', 'v1.0'];
export const DEFAULT_VERSION = 'v1.0';
export const DEFAULT_CATALOG_ID = 'https://a2ui.org/specification/v1_0/standard_catalog_definition.json';
export const MAX_SURFACES = 50;
export const MAX_COMPONENTS_PER_SURFACE = 500;
export const MAX_ACTIONS = 200;

export const ALLOWED_COMPONENTS = new Set([
  'Column',
  'Row',
  'Card',
  'Text',
  'Heading',
  'Button',
  'TextField',
  'TextArea',
  'CheckBox',
  'Select',
  'DateTimeInput',
  'Badge',
  'Divider',
  'Image',
  'List',
  'Modal',
  'ProgressBar',
  'Chart',
  'Table',
  'Tabs',
  'Metric',
  'Icon',
  'ChoicePicker',
  'Slider',
  'Video',
  'AudioPlayer',
]);

const A2UI_TAG_PATTERN = /<a2ui-json>\s*([\s\S]*?)\s*<\/a2ui-json>/gi;

/**
 * Parse A2UI messages from an object, array, JSON string, JSONL stream,
 * or `<a2ui-json>...</a2ui-json>` tagged text.
 */
export function parseMessages(input) {
  if (Array.isArray(input)) {
    // Models often send each message as JSON text, and may add a sentence or an empty item between them.
    return input.flatMap((item) => {
      if (typeof item === 'string') return /^\s*(?:[{[]|<a2ui-json>)/i.test(item) ? parseMessages(item) : [];
      return isPlainObject(item) ? item : [];
    });
  }
  if (isPlainObject(input)) {
    return [input];
  }
  if (typeof input !== 'string') {
    throw new A2UIProtocolError('invalid_payload', 'A2UI payload must be an object, array, or string.');
  }
  const trimmed = input.trim();
  if (trimmed === '') return [];

  const extracted = [];
  A2UI_TAG_PATTERN.lastIndex = 0;
  let match;
  while ((match = A2UI_TAG_PATTERN.exec(trimmed)) !== null) {
    const parsed = parseJsonChunk(match[1]);
    extracted.push(...parsed);
  }
  if (extracted.length > 0) return extracted;

  return parseJsonChunk(trimmed);
}

function parseJsonChunk(text) {
  const trimmed = text.trim();
  if (trimmed === '') return [];
  try {
    const parsed = JSON.parse(trimmed);
    if (Array.isArray(parsed)) return parsed.filter(isPlainObject);
    if (isPlainObject(parsed)) return [parsed];
    throw new A2UIProtocolError('invalid_payload', 'Parsed A2UI JSON must be an object or array.');
  } catch (error) {
    if (error instanceof A2UIProtocolError) throw error;
  }
  // Fallback: JSONL stream (one JSON object per line)
  const items = [];
  for (const rawLine of trimmed.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line === '') continue;
    let parsed;
    try {
      parsed = JSON.parse(line);
    } catch {
      throw new A2UIProtocolError('invalid_json', `Invalid JSONL line: ${line.slice(0, 80)}`);
    }
    if (!isPlainObject(parsed)) {
      throw new A2UIProtocolError('invalid_payload', 'Each A2UI JSONL line must be a JSON object.');
    }
    items.push(parsed);
  }
  return items;
}

/** In the order that makes sense when one object holds several: a surface is cleared before it is drawn again. */
const MESSAGE_TYPES = ['deleteSurface', 'createSurface', 'updateComponents', 'updateDataModel', 'callRendererFunction', 'agentFunctionResponse'];

/** One message per known key: models put createSurface and updateComponents in the same object. */
function splitEnvelope(envelope) {
  const types = isPlainObject(envelope) ? MESSAGE_TYPES.filter((type) => isPlainObject(envelope[type]) && Object.keys(envelope[type]).length > 0) : [];
  if (types.length === 1) return [{ version: envelope.version, [types[0]]: envelope[types[0]] }];
  return types.length < 2 ? [envelope] : types.map((type) => ({ version: envelope.version, [type]: envelope[type] }));
}

function detectMessageType(envelope) {
  const type = MESSAGE_TYPES.find((key) => isPlainObject(envelope[key]));
  if (type) return { type, payload: envelope[type] };
  return null;
}

function requireSurfaceId(payload, messageType) {
  const surfaceId = typeof payload.surfaceId === 'string' ? payload.surfaceId.trim() : '';
  if (surfaceId === '' || surfaceId.length > 128) {
    throw new A2UIProtocolError('invalid_surface_id', `${messageType} requires a non-empty surfaceId (<= 128 chars).`);
  }
  return surfaceId;
}

function normalizeComponent(raw) {
  if (!isPlainObject(raw)) {
    throw new A2UIProtocolError('invalid_component', 'Component definition must be an object.');
  }
  const id = typeof raw.id === 'string' ? raw.id.trim() : '';
  if (id === '' || id.length > 128) {
    throw new A2UIProtocolError('invalid_component', 'Component requires a non-empty string id.');
  }
  // Support both flat v0.9/v1.0 `{ id, component: "Button", label: ... }`
  // and wrapped `{ id, component: { Button: { label: ... } } }`.
  let type;
  let result;
  if (typeof raw.component === 'string') {
    type = raw.component;
    if (!ALLOWED_COMPONENTS.has(type)) {
      throw new A2UIProtocolError('unsupported_component', `Unsupported component type "${type}".`);
    }
    return { ...raw, id, component: type };
  }
  if (isPlainObject(raw.component)) {
    const keys = Object.keys(raw.component);
    if (keys.length !== 1) {
      throw new A2UIProtocolError('invalid_component', `Component "${id}" wrapper must have exactly one component key.`);
    }
    type = keys[0];
    if (!ALLOWED_COMPONENTS.has(type)) {
      throw new A2UIProtocolError('unsupported_component', `Unsupported component type "${type}".`);
    }
    const inner = raw.component[type];
    result = isPlainObject(inner) ? { ...inner, id, component: type } : { id, component: type };
    return result;
  }
  throw new A2UIProtocolError('invalid_component', `Component "${id}" is missing a valid component type.`);
}

/**
 * Default safe renderer-side function registry for A2UI v1.0 `callRendererFunction`.
 */
export function createDefaultFunctionRegistry() {
  const fns = new Map();
  fns.set('validateRequired', (args) => {
    const value = isPlainObject(args) ? args.value : args;
    const valid = value !== undefined && value !== null && String(value).trim() !== '';
    return { valid, message: valid ? null : 'This field is required.' };
  });
  fns.set('formatNumber', (args) => {
    const num = Number(isPlainObject(args) ? args.value : args);
    const locale = isPlainObject(args) && typeof args.locale === 'string' ? args.locale : 'en-US';
    if (!Number.isFinite(num)) return { formatted: '' };
    return { formatted: new Intl.NumberFormat(locale).format(num) };
  });
  fns.set('formatCurrency', (args) => {
    const num = Number(isPlainObject(args) ? args.value : args);
    const currency = isPlainObject(args) && typeof args.currency === 'string' ? args.currency : 'USD';
    const locale = isPlainObject(args) && typeof args.locale === 'string' ? args.locale : 'en-US';
    if (!Number.isFinite(num)) return { formatted: '' };
    return { formatted: new Intl.NumberFormat(locale, { style: 'currency', currency }).format(num) };
  });
  fns.set('sanitizeUrl', (args) => {
    const raw = isPlainObject(args) ? args.url : args;
    const safe = sanitizeUrl(raw);
    return { url: safe, allowed: safe !== null };
  });
  return fns;
}

/** The time, never twice the same: panels redraw when `updatedAt` changes, and two updates can come in one millisecond. */
function createClock() {
  let last = 0;
  return () => {
    last = Math.max(Date.now(), last + 1);
    return new Date(last).toISOString();
  };
}

/**
 * Stateful in-memory store for A2UI surfaces, pending user actions, and function responses.
 */
export function createA2UIStore({ functions = createDefaultFunctionRegistry(), now = createClock() } = {}) {
  const surfaces = new Map();
  const actions = [];
  const functionResponses = [];
  let actionSeq = 0;

  /** Chats keep their surfaces, so a new one replaces the one untouched for longest instead of failing. */
  function makeRoom() {
    if (surfaces.size < MAX_SURFACES) return;
    let oldest;
    for (const surface of surfaces.values()) if (!oldest || surface.updatedAt < oldest.updatedAt) oldest = surface;
    surfaces.delete(oldest.surfaceId);
  }

  function serializeSurface(surface) {
    return {
      surfaceId: surface.surfaceId,
      version: surface.version,
      catalogId: surface.catalogId,
      title: surface.title,
      theme: surface.theme,
      // Until the root arrives, the first component stands in for it.
      rootId: surface.components[surface.rootId] ? surface.rootId : Object.keys(surface.components)[0] ?? surface.rootId,
      declaredRoot: surface.rootId,
      components: Object.values(surface.components),
      // dataModel is replaced via copy-on-write (setPointer/deletePointer) and cloned on write in createSurface/recordAction.
      dataModel: surface.dataModel,
      createdAt: surface.createdAt,
      updatedAt: surface.updatedAt,
      resetAt: surface.resetAt,
      drawnIn: surface.drawnIn,
      askedId: surface.askedId,
    };
  }

  function applyMessage(envelope) {
    if (!isPlainObject(envelope)) {
      throw new A2UIProtocolError('invalid_message', 'A2UI message must be a JSON object.');
    }
    // The specification writes "1.0" from v1 on, and "v0.9" before it.
    const version = envelope.version === undefined ? DEFAULT_VERSION : String(envelope.version).replace(/^(?=\d)/, 'v');
    if (!SUPPORTED_VERSIONS.includes(version)) {
      throw new A2UIProtocolError('unsupported_version', `Unsupported A2UI version "${version}". Supported: ${SUPPORTED_VERSIONS.join(', ')}.`);
    }
    const detected = detectMessageType(envelope);
    if (!detected) {
      throw new A2UIProtocolError(
        'unknown_message',
        `Message must contain one of: ${MESSAGE_TYPES.join(', ')}.`,
      );
    }

    const { type, payload } = detected;
    const timestamp = now();

    if (type === 'createSurface') {
      const surfaceId = requireSurfaceId(payload, type);
      if (!surfaces.has(surfaceId)) makeRoom();
      const existing = surfaces.get(surfaceId);
      const surface = {
        surfaceId,
        version,
        catalogId: typeof payload.catalogId === 'string' && payload.catalogId.trim() !== ''
          ? payload.catalogId.trim()
          : DEFAULT_CATALOG_ID,
        title: typeof payload.title === 'string' ? payload.title.trim() : (existing?.title ?? surfaceId),
        theme: isPlainObject(payload.theme) ? structuredClone(payload.theme) : null,
        rootId: typeof payload.rootId === 'string' ? payload.rootId.trim() : 'root',
        components: {},
        dataModel: isPlainObject(payload.dataModel) ? structuredClone(payload.dataModel) : {},
        createdAt: existing?.createdAt ?? timestamp,
        updatedAt: timestamp,
        resetAt: timestamp, // what the user typed before it belongs to another form
        drawnIn: existing?.drawnIn,
        askedId: existing?.askedId,
      };
      surfaces.set(surfaceId, surface);
      return { type, surfaceId, surface: serializeSurface(surface) };
    }

    if (type === 'updateComponents') {
      const surfaceId = requireSurfaceId(payload, type);
      if (!Array.isArray(payload.components)) {
        throw new A2UIProtocolError('invalid_components', 'updateComponents.components must be an array.');
      }
      // Validate the whole batch first so a bad component leaves the surface untouched.
      const incoming = payload.components.map(normalizeComponent);
      let surface = surfaces.get(surfaceId);
      const existing = surface ? surface.components : null;
      let total = existing ? Object.keys(existing).length : 0;
      const added = new Set();
      for (const comp of incoming) {
        if ((!existing || !Object.hasOwn(existing, comp.id)) && !added.has(comp.id)) {
          added.add(comp.id);
          total += 1;
          if (total > MAX_COMPONENTS_PER_SURFACE) {
            throw new A2UIProtocolError('component_limit', `Surface "${surfaceId}" reached ${MAX_COMPONENTS_PER_SURFACE} components.`);
          }
        }
      }
      if (!surface) {
        makeRoom();
        surface = {
          surfaceId,
          version,
          catalogId: DEFAULT_CATALOG_ID,
          title: surfaceId,
          theme: null,
          rootId: 'root',
          components: {},
          dataModel: {},
          createdAt: timestamp,
          updatedAt: timestamp,
        };
        surfaces.set(surfaceId, surface);
      }
      for (const comp of incoming) surface.components[comp.id] = comp;
      if (typeof payload.rootId === 'string' && payload.rootId.trim() !== '') surface.rootId = payload.rootId.trim();
      surface.version = version;
      surface.updatedAt = timestamp;
      return { type, surfaceId, count: payload.components.length, surface: serializeSurface(surface) };
    }

    if (type === 'updateDataModel') {
      const surfaceId = requireSurfaceId(payload, type);
      const surface = surfaces.get(surfaceId);
      if (!surface) {
        throw new A2UIProtocolError('surface_not_found', `Surface "${surfaceId}" does not exist.`);
      }
      const pointer = typeof payload.path === 'string' ? payload.path : '/';
      if (payload.op === 'delete' || (!Object.prototype.hasOwnProperty.call(payload, 'value')
        && !Object.prototype.hasOwnProperty.call(payload, 'contents'))) {
        surface.dataModel = deletePointer(surface.dataModel, pointer);
      } else {
        const nextValue = Object.prototype.hasOwnProperty.call(payload, 'value')
          ? payload.value
          : payload.contents;
        surface.dataModel = setPointer(surface.dataModel, pointer, nextValue);
      }
      surface.version = version;
      surface.updatedAt = timestamp;
      return { type, surfaceId, path: pointer, surface: serializeSurface(surface) };
    }

    if (type === 'deleteSurface') {
      const surfaceId = requireSurfaceId(payload, type);
      const deleted = surfaces.delete(surfaceId);
      return { type, surfaceId, deleted };
    }

    if (type === 'callRendererFunction') {
      const callId = typeof payload.callId === 'string' && payload.callId.trim() !== ''
        ? payload.callId.trim()
        : `rf-${Date.now()}`;
      const name = typeof payload.functionName === 'string' ? payload.functionName.trim() : '';
      const fn = functions.get(name);
      let response;
      if (!fn) {
        response = {
          version,
          rendererFunctionResponse: {
            callId,
            functionName: name,
            error: { code: 'unknown_function', message: `Renderer function "${name}" is not registered.` },
          },
        };
      } else {
        try {
          const result = fn(payload.args);
          response = {
            version,
            rendererFunctionResponse: { callId, functionName: name, result },
          };
        } catch (error) {
          response = {
            version,
            rendererFunctionResponse: {
              callId,
              functionName: name,
              error: { code: 'execution_error', message: error instanceof Error ? error.message : String(error) },
            },
          };
        }
      }
      functionResponses.push({ ...response, timestamp });
      if (functionResponses.length > MAX_ACTIONS) functionResponses.shift();
      return { type, callId, response };
    }

    if (type === 'agentFunctionResponse') {
      const record = {
        callId: typeof payload.callId === 'string' ? payload.callId : null,
        result: payload.result,
        error: payload.error ?? null,
        timestamp,
      };
      functionResponses.push({ version, agentFunctionResponse: record, timestamp });
      if (functionResponses.length > MAX_ACTIONS) functionResponses.shift();
      return { type, record };
    }

    throw new A2UIProtocolError('unknown_message', `Unhandled message type: ${type}`);
  }

  /**
   * The surface `surfaceId` means in this chat. Agents reuse names such as "dashboard", and
   * drawing one here must not replace what another chat shows.
   */
  function idInChat(surfaceId, sessionId) {
    const isElsewhere = (surface) => surface?.drawnIn && surface.drawnIn.sessionId !== sessionId;
    // Its own copy first: the name may be free again because the other chat deleted its surface.
    const own = [...surfaces.values()].find((surface) => surface.askedId === surfaceId && !isElsewhere(surface));
    if (own) return own.surfaceId;
    if (!isElsewhere(surfaces.get(surfaceId))) return surfaceId;
    for (let n = 2; ; n += 1) {
      const suffix = `-${n}`;
      const id = surfaceId.slice(0, 128 - suffix.length) + suffix;
      if (!surfaces.has(id)) return id;
    }
  }

  /** Apply one message of a chat; `renamed` keeps the ids that this batch already gave out. */
  function applyInChat(envelope, sessionId, renamed) {
    const { type, payload } = (isPlainObject(envelope) && detectMessageType(envelope)) || {};
    if (typeof payload?.surfaceId !== 'string') return applyMessage(envelope);
    const askedId = payload.surfaceId.trim();
    if (!renamed.has(askedId)) renamed.set(askedId, idInChat(askedId, sessionId));
    const surfaceId = renamed.get(askedId);
    if (surfaceId === askedId) return applyMessage(envelope);
    const title = surfaces.has(surfaceId) ? {} : { title: askedId };
    const result = applyMessage({ ...envelope, [type]: { ...title, ...payload, surfaceId } });
    if (surfaces.has(surfaceId)) surfaces.get(surfaceId).askedId = askedId;
    return result;
  }

  /** @param options.sessionId - the chat that sent the messages; without it, ids are taken as they are. */
  function applyBatch(input, { sessionId } = {}) {
    const messages = parseMessages(input).flatMap(splitEnvelope);
    if (messages.length === 0) throw new A2UIProtocolError('invalid_payload', 'There is no A2UI message in the payload.');
    const renamed = new Map();
    // All or nothing: a bad message must not leave a surface that was already drawn half replaced.
    const before = [...surfaces].map(([id, surface]) => [id, { ...surface, components: { ...surface.components } }]);
    try {
      return messages.map((message) => (sessionId ? applyInChat(message, sessionId, renamed) : applyMessage(message)));
    } catch (error) {
      surfaces.clear();
      for (const [id, surface] of before) surfaces.set(id, surface);
      throw error;
    }
  }

  function recordAction(rawAction) {
    if (!isPlainObject(rawAction)) {
      throw new A2UIProtocolError('invalid_action', 'Action payload must be an object.');
    }
    const surfaceId = typeof rawAction.surfaceId === 'string' ? rawAction.surfaceId.trim() : '';
    const name = typeof rawAction.name === 'string' ? rawAction.name.trim() : '';
    if (surfaceId === '' || name === '') {
      throw new A2UIProtocolError('invalid_action', 'Action requires surfaceId and name.');
    }
    const surface = surfaces.get(surfaceId);
    // Apply optional local data model updates sent alongside the action (two-way binding).
    if (surface && isPlainObject(rawAction.dataModel)) {
      surface.dataModel = structuredClone(rawAction.dataModel);
      surface.updatedAt = now();
    }
    const action = {
      id: `act-${Date.now()}-${++actionSeq}`,
      surfaceId,
      name,
      sourceComponentId: typeof rawAction.sourceComponentId === 'string' ? rawAction.sourceComponentId : null,
      context: isPlainObject(rawAction.context) ? structuredClone(rawAction.context) : {},
      // What the form held when the user acted, so typed values reach the agent without explicit bindings.
      dataModel: surface ? structuredClone(surface.dataModel) : null,
      timestamp: now(),
    };
    actions.push(action);
    if (actions.length > MAX_ACTIONS) actions.shift();
    return action;
  }

  /** Take an action out of the queue once it reached the agent another way. */
  function settleAction(id) {
    const index = actions.findIndex((action) => action.id === id);
    if (index !== -1) actions.splice(index, 1);
  }

  function listSurfaces() {
    return [...surfaces.values()].map(serializeSurface);
  }

  /** Headers of the named surfaces, without components or data model. */
  function summarize(ids) {
    return [...new Set(ids)].flatMap((id) => surfaces.get(id) ?? []).map((s) => ({
      surfaceId: s.surfaceId,
      version: s.version,
      title: s.title,
      componentCount: Object.keys(s.components).length,
    }));
  }

  function getActions({ drain = false } = {}) {
    const copy = actions.map((item) => structuredClone(item));
    if (drain) actions.length = 0;
    return copy;
  }

  /** Remember the chat and the moment (epoch ms) that last drew these surfaces, so they show under that answer. */
  function markDrawn(ids, drawnIn) {
    for (const id of ids) if (surfaces.has(id)) surfaces.get(id).drawnIn = drawnIn;
  }

  /** Surfaces saved by an earlier run; a malformed one is left out. */
  function restore(surfacesSaved) {
    for (const raw of (Array.isArray(surfacesSaved) ? surfacesSaved : []).slice(-MAX_SURFACES)) {
      try {
        const { surfaceId, version, components, createdAt, updatedAt, resetAt, drawnIn, askedId, declaredRoot, ...saved } = raw;
        const rest = { ...saved, rootId: declaredRoot ?? saved.rootId };
        applyMessage({ version, createSurface: { surfaceId, ...rest } });
        applyMessage({ version, updateComponents: { surfaceId, components, rootId: rest.rootId } });
        Object.assign(surfaces.get(surfaceId), { createdAt, updatedAt, resetAt, drawnIn, askedId });
      } catch (error) {
        if (!(error instanceof A2UIProtocolError || error instanceof TypeError)) throw error;
      }
    }
  }

  function clear() {
    surfaces.clear();
    actions.length = 0;
    functionResponses.length = 0;
  }

  return {
    applyMessage,
    applyBatch,
    recordAction,
    settleAction,
    listSurfaces,
    summarize,
    markDrawn,
    restore,
    getActions,
    clear,
  };
}
