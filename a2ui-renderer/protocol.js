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
]);

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const A2UI_TAG_PATTERN = /<a2ui-json>\s*([\s\S]*?)\s*<\/a2ui-json>/gi;

export class A2UIProtocolError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'A2UIProtocolError';
    this.code = code;
  }
}

export function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function sanitizeUrl(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (trimmed === '') return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:' || parsed.protocol === 'mailto:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Decode an RFC 6901 JSON Pointer into safe path segments.
 * Returns [] for "" or "/".
 */
export function parsePointer(pointer) {
  if (pointer === undefined || pointer === null || pointer === '' || pointer === '/') {
    return [];
  }
  if (typeof pointer !== 'string' || !pointer.startsWith('/')) {
    throw new A2UIProtocolError('invalid_pointer', `Invalid JSON Pointer: ${String(pointer)}`);
  }
  const rawSegments = pointer.slice(1).split('/');
  const segments = [];
  for (const segment of rawSegments) {
    const decoded = segment.replace(/~1/g, '/').replace(/~0/g, '~');
    if (FORBIDDEN_KEYS.has(decoded)) {
      throw new A2UIProtocolError('forbidden_key', `Forbidden JSON Pointer segment: ${decoded}`);
    }
    segments.push(decoded);
  }
  return segments;
}

export function getPointer(model, pointer) {
  const segments = parsePointer(pointer);
  let cursor = model;
  for (const segment of segments) {
    if (Array.isArray(cursor)) {
      if (!/^\d+$/.test(segment)) return undefined;
      const nextCursor = cursor[Number(segment)];
      cursor = nextCursor;
    } else if (isPlainObject(cursor)) {
      if (!Object.prototype.hasOwnProperty.call(cursor, segment)) return undefined;
      const nextCursor = cursor[segment];
      cursor = nextCursor;
    } else {
      return undefined;
    }
  }
  return cursor;
}

/** Shallow copy of a container, so updates copy only the path they touch. */
function copyNode(node) {
  return Array.isArray(node) ? node.slice() : { ...node };
}

export function setPointer(model, pointer, value) {
  const segments = parsePointer(pointer);
  if (segments.length === 0) {
    return isPlainObject(value) ? structuredClone(value) : { value: structuredClone(value) };
  }
  // Copy-on-write along the path: untouched subtrees are shared with `model`, which is never mutated.
  const root = isPlainObject(model) ? { ...model } : {};
  let cursor = root;
  for (let i = 0; i < segments.length - 1; i += 1) {
    const key = segments[i];
    const nextKey = segments[i + 1];
    if (Array.isArray(cursor)) {
      const idx = Number(key);
      if (!Number.isInteger(idx) || idx < 0 || idx > cursor.length) {
        throw new A2UIProtocolError('invalid_pointer', `Invalid array index: ${key}`);
      }
      cursor[idx] = cursor[idx] === undefined || typeof cursor[idx] !== 'object' || cursor[idx] === null
        ? (/^\d+$/.test(nextKey) ? [] : {})
        : copyNode(cursor[idx]);
      cursor = cursor[idx];
    } else {
      cursor[key] = !Object.prototype.hasOwnProperty.call(cursor, key)
        || cursor[key] === null
        || typeof cursor[key] !== 'object'
        ? (/^\d+$/.test(nextKey) ? [] : {})
        : copyNode(cursor[key]);
      cursor = cursor[key];
    }
  }
  const last = segments[segments.length - 1];
  if (Array.isArray(cursor)) {
    if (last === '-') {
      cursor.push(structuredClone(value));
    } else if (/^\d+$/.test(last) && Number(last) <= cursor.length) {
      // Only replace or append: a far index would create a huge sparse array.
      cursor[Number(last)] = structuredClone(value);
    } else {
      throw new A2UIProtocolError('invalid_pointer', `Invalid array index: ${last}`);
    }
  } else {
    cursor[last] = structuredClone(value);
  }
  return root;
}

export function deletePointer(model, pointer) {
  const segments = parsePointer(pointer);
  if (segments.length === 0) return {};
  if (!isPlainObject(model)) return {};
  // Walk read-only first, so a missing path returns `model` unchanged without copying.
  const path = [model];
  let cursor = model;
  for (let i = 0; i < segments.length - 1; i += 1) {
    const key = segments[i];
    if (Array.isArray(cursor)) {
      if (!/^\d+$/.test(key)) return model;
      cursor = cursor[Number(key)];
    } else if (isPlainObject(cursor) && Object.prototype.hasOwnProperty.call(cursor, key)) {
      const nextCursor = cursor[key];
      cursor = nextCursor;
    } else {
      return model;
    }
    path.push(cursor);
  }
  const last = segments[segments.length - 1];
  const removable = Array.isArray(cursor) ? /^\d+$/.test(last) : isPlainObject(cursor);
  if (!removable) return model;
  const copies = path.map(copyNode);
  for (let i = 0; i < segments.length - 1; i += 1) copies[i][segments[i]] = copies[i + 1];
  const target = copies[copies.length - 1];
  if (Array.isArray(target)) target.splice(Number(last), 1);
  else delete target[last];
  return copies[0];
}

/**
 * Resolve a dynamic binding (`{ path: "/..." }`) or literal value.
 */
export function resolveValue(dataModel, binding, fallback = undefined) {
  if (binding === undefined || binding === null) return fallback;
  if (isPlainObject(binding) && typeof binding.path === 'string') {
    const resolved = getPointer(dataModel, binding.path);
    return resolved === undefined ? fallback : resolved;
  }
  if (isPlainObject(binding) && Object.prototype.hasOwnProperty.call(binding, 'literalString')) {
    return binding.literalString;
  }
  if (isPlainObject(binding) && Object.prototype.hasOwnProperty.call(binding, 'literalNumber')) {
    return binding.literalNumber;
  }
  if (isPlainObject(binding) && Object.prototype.hasOwnProperty.call(binding, 'literalBoolean')) {
    return binding.literalBoolean;
  }
  return binding;
}

/**
 * Parse A2UI messages from an object, array, JSON string, JSONL stream,
 * or `<a2ui-json>...</a2ui-json>` tagged text.
 */
export function parseMessages(input) {
  if (Array.isArray(input)) {
    return input.filter(isPlainObject);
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

function detectMessageType(envelope) {
  if (isPlainObject(envelope.createSurface)) return { type: 'createSurface', payload: envelope.createSurface };
  if (isPlainObject(envelope.updateComponents)) return { type: 'updateComponents', payload: envelope.updateComponents };
  if (isPlainObject(envelope.updateDataModel)) return { type: 'updateDataModel', payload: envelope.updateDataModel };
  if (isPlainObject(envelope.deleteSurface)) return { type: 'deleteSurface', payload: envelope.deleteSurface };
  if (isPlainObject(envelope.callRendererFunction)) {
    return { type: 'callRendererFunction', payload: envelope.callRendererFunction };
  }
  if (isPlainObject(envelope.agentFunctionResponse)) {
    return { type: 'agentFunctionResponse', payload: envelope.agentFunctionResponse };
  }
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
  let props = {};
  if (typeof raw.component === 'string') {
    type = raw.component;
    props = { ...raw };
    delete props.id;
    delete props.component;
  } else if (isPlainObject(raw.component)) {
    const keys = Object.keys(raw.component);
    if (keys.length !== 1) {
      throw new A2UIProtocolError('invalid_component', `Component "${id}" wrapper must have exactly one component key.`);
    }
    type = keys[0];
    const inner = raw.component[type];
    props = isPlainObject(inner) ? { ...inner } : {};
  } else {
    throw new A2UIProtocolError('invalid_component', `Component "${id}" is missing a valid component type.`);
  }
  if (!ALLOWED_COMPONENTS.has(type)) {
    throw new A2UIProtocolError('unsupported_component', `Unsupported component type "${type}".`);
  }
  return { id, component: type, ...props };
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

/**
 * Stateful in-memory store for A2UI surfaces, pending user actions, and function responses.
 */
export function createA2UIStore({ functions = createDefaultFunctionRegistry(), now = () => new Date().toISOString() } = {}) {
  const surfaces = new Map();
  const actions = [];
  const functionResponses = [];
  let actionSeq = 0;

  function serializeSurface(surface) {
    return {
      surfaceId: surface.surfaceId,
      version: surface.version,
      catalogId: surface.catalogId,
      title: surface.title,
      theme: surface.theme,
      rootId: surface.rootId,
      components: Object.values(surface.components),
      dataModel: structuredClone(surface.dataModel),
      createdAt: surface.createdAt,
      updatedAt: surface.updatedAt,
    };
  }

  function applyMessage(envelope) {
    if (!isPlainObject(envelope)) {
      throw new A2UIProtocolError('invalid_message', 'A2UI message must be a JSON object.');
    }
    const version = envelope.version === undefined ? DEFAULT_VERSION : String(envelope.version);
    if (!SUPPORTED_VERSIONS.includes(version)) {
      throw new A2UIProtocolError('unsupported_version', `Unsupported A2UI version "${version}". Supported: ${SUPPORTED_VERSIONS.join(', ')}.`);
    }
    const detected = detectMessageType(envelope);
    if (!detected) {
      throw new A2UIProtocolError(
        'unknown_message',
        'Message must contain one of: createSurface, updateComponents, updateDataModel, deleteSurface, callRendererFunction, agentFunctionResponse.',
      );
    }

    const { type, payload } = detected;
    const timestamp = now();

    if (type === 'createSurface') {
      const surfaceId = requireSurfaceId(payload, type);
      if (!surfaces.has(surfaceId) && surfaces.size >= MAX_SURFACES) {
        throw new A2UIProtocolError('surface_limit', `Maximum of ${MAX_SURFACES} active surfaces reached.`);
      }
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
      const known = new Set(Object.keys(surface ? surface.components : {}));
      for (const comp of incoming) known.add(comp.id);
      if (known.size > MAX_COMPONENTS_PER_SURFACE) {
        throw new A2UIProtocolError('component_limit', `Surface "${surfaceId}" reached ${MAX_COMPONENTS_PER_SURFACE} components.`);
      }
      if (!surface) {
        if (surfaces.size >= MAX_SURFACES) {
          throw new A2UIProtocolError('surface_limit', `Maximum of ${MAX_SURFACES} active surfaces reached.`);
        }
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
      if (typeof payload.rootId === 'string' && payload.rootId.trim() !== '') {
        surface.rootId = payload.rootId.trim();
      } else if (!surface.components[surface.rootId]) {
        const firstId = Object.keys(surface.components)[0];
        if (firstId) surface.rootId = firstId;
      }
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

  function applyBatch(input) {
    const messages = parseMessages(input);
    const results = [];
    for (const message of messages) {
      results.push(applyMessage(message));
    }
    return results;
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

  function listSurfaces() {
    return [...surfaces.values()].map(serializeSurface);
  }

  /** Surface headers without components or data model, for callers that only need counts. */
  function listSurfaceSummaries() {
    return [...surfaces.values()].map((s) => ({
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

  function clear() {
    surfaces.clear();
    actions.length = 0;
    functionResponses.length = 0;
  }

  return {
    applyMessage,
    applyBatch,
    recordAction,
    listSurfaces,
    listSurfaceSummaries,
    getActions,
    clear,
  };
}
