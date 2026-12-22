/**
 * JSON Pointer reads and writes, bindings, and URL checks for A2UI data models.
 *
 * The Host imports this module and `scripts/sync-shared.mjs` inlines it into
 * `client.js`, so both sides resolve a binding the same way. Keep it free of imports.
 */

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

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

/** The container to descend into: a copy of the existing one, or a new one shaped by the next segment. */
function childContainer(existing, nextKey) {
  if (existing !== null && typeof existing === 'object') return copyNode(existing);
  return /^\d+$/.test(nextKey) ? [] : {};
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
      const nextCursor = childContainer(cursor[idx], nextKey);
      cursor[idx] = nextCursor;
      cursor = nextCursor;
    } else {
      const nextCursor = childContainer(Object.hasOwn(cursor, key) ? cursor[key] : undefined, nextKey);
      cursor[key] = nextCursor;
      cursor = nextCursor;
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
      const nextCursor = cursor[Number(key)];
      cursor = nextCursor;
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
