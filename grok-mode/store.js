/**
 * Durable state for the grok-mode plugin: the selected personality mode,
 * the follow-up preference, and the user's saved memories.
 *
 * State lives in one JSON file written atomically (temp file + rename) with
 * owner-only permissions. Reads are synchronous from an in-memory copy so the
 * prompt section can render without I/O; writes are serialized.
 */

import { randomBytes } from 'node:crypto';
import { readFileSync, readdirSync, renameSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { pluginDataFile, writeJsonAtomic } from './host-kit.js';
import { DEFAULT_MODE, DEFAULT_STYLE, MAX_INSTRUCTION_CHARS, isMode, isStyle } from './personas.js';
import { emptyCrew, parseCrew } from './crew.js';

export const MAX_MEMORIES = 200;
export const MAX_MEMORY_CHARS = 500;
export const MAX_TAGS = 5;

export class StoreError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

/** `$DSH_HOME/data/grok-mode/state.json`, else `~/.dsh/data/grok-mode/state.json`. */
export function defaultStateFile(env = process.env) {
  return pluginDataFile('grok-mode', 'state.json', env);
}

/** Lowercase, strip accents, and split into word tokens. */
export function tokens(text) {
  return String(text)
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((token) => token.length > 1);
}

function cleanText(value) {
  if (typeof value !== 'string') return '';
  return value.replace(/\s+/g, ' ').trim();
}

function cleanTags(value) {
  if (!Array.isArray(value)) return [];
  const tags = [];
  for (const raw of value) {
    const tag = cleanText(raw).toLowerCase().slice(0, 32);
    if (tag !== '' && !tags.includes(tag)) tags.push(tag);
    if (tags.length >= MAX_TAGS) break;
  }
  return tags;
}

/** Owner of an agent's own memory, or null for a memory every agent shares. */
function cleanAgentId(value) {
  return typeof value === 'string' && /^a_[a-f0-9]{8}$/.test(value) ? value : null;
}

/**
 * Memories one conversation can see: the shared ones plus, in an agent's chat, that agent's own.
 * `agentId` undefined means every memory (the panel's view).
 */
export function visibleMemories(memories, agentId) {
  if (agentId === undefined) return memories;
  return memories.filter((m) => m.agentId === null || m.agentId === agentId);
}

function validMemory(entry) {
  return entry && typeof entry === 'object'
    && typeof entry.id === 'string' && /^m_[a-f0-9]{8}$/.test(entry.id)
    && typeof entry.text === 'string' && entry.text !== ''
    && typeof entry.createdAt === 'string';
}

function emptyState() {
  return {
    v: 1, mode: DEFAULT_MODE, style: DEFAULT_STYLE, followUps: true, privateMode: false,
    instructions: { about: '', respond: '' }, memories: [], crew: emptyCrew(),
  };
}

function parseState(text) {
  const raw = JSON.parse(text);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('the file does not hold a grok-mode state');
  const state = emptyState();
  if (isMode(raw.mode)) state.mode = raw.mode;
  if (isStyle(raw.style)) state.style = raw.style;
  if (typeof raw.followUps === 'boolean') state.followUps = raw.followUps;
  if (typeof raw.privateMode === 'boolean') state.privateMode = raw.privateMode;
  if (raw.instructions && typeof raw.instructions === 'object') {
    for (const key of ['about', 'respond']) {
      if (typeof raw.instructions[key] === 'string') state.instructions[key] = raw.instructions[key].slice(0, MAX_INSTRUCTION_CHARS);
    }
  }
  if (Array.isArray(raw.memories)) {
    state.memories = raw.memories.filter(validMemory).slice(0, MAX_MEMORIES).map((entry) => ({
      id: entry.id,
      text: entry.text.slice(0, MAX_MEMORY_CHARS),
      tags: cleanTags(entry.tags),
      createdAt: entry.createdAt,
      updatedAt: typeof entry.updatedAt === 'string' ? entry.updatedAt : entry.createdAt,
      agentId: cleanAgentId(entry.agentId),
    }));
  }
  state.crew = parseCrew(raw.crew);
  return state;
}

/** The latest unreadable file still beside `file`; its time makes the names sort by age. */
function keptBeside(file) {
  try {
    const prefix = `${basename(file)}.unreadable-`;
    const latest = readdirSync(dirname(file)).filter((name) => name.startsWith(prefix)).sort().at(-1);
    return latest ? join(dirname(file), latest) : null;
  } catch {
    return null;
  }
}

export function createStore({ file = defaultStateFile(), now = () => new Date() } = {}) {
  let state = emptyState();
  let loadError = null;
  /** Where the unreadable file went once something was saved in its place, also by an earlier start. */
  let keptAs = null;
  try {
    state = parseState(readFileSync(file, 'utf8'));
  } catch (error) {
    if (error && error.code !== 'ENOENT') loadError = error;
  }
  if (!loadError) keptAs = keptBeside(file);
  const listeners = new Set();
  let queue = Promise.resolve();

  function persist() {
    // A person can still repair agents and memories that did not load, so the first save must not replace them.
    if (loadError && !keptAs) {
      const copy = `${file}.unreadable-${now().toISOString().replace(/[:.]/g, '-')}`;
      renameSync(file, copy);
      try {
        writeJsonAtomic(file, state);
      } catch (error) {
        renameSync(copy, file);
        throw error;
      }
      keptAs = copy;
      return;
    }
    writeJsonAtomic(file, state);
  }

  /** Descending ISO-8601 UTC timestamp order without locale overhead. */
  const compareDesc = (a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0);

  /** Apply `mutate` to a copy, persist it, then publish; failures leave state unchanged. */
  function commit(mutate, cloneState = structuredClone) {
    const run = queue.then(() => {
      const next = cloneState(state);
      const result = mutate(next);
      const previous = state;
      state = next;
      try {
        persist();
      } catch (error) {
        state = previous;
        throw new StoreError('io_error', `Could not save grok-mode state: ${error.message}`);
      }
      for (const listener of listeners) listener(state);
      return result;
    });
    queue = run.catch(() => {});
    return run;
  }

  const cloneShallow = (s) => ({ ...s });
  const cloneCrew = (s) => ({ ...s, crew: structuredClone(s.crew) });
  const cloneInstructions = (s) => ({ ...s, instructions: { ...s.instructions } });
  const cloneMemories = (s) => ({ ...s, memories: s.memories.slice() });

  function snapshot() {
    return structuredClone(state);
  }

  // Token sets keyed by immutable memory object, so searches avoid re-normalizing and string key allocations.
  const tokenCache = new WeakMap();
  function memoryTokens(memory) {
    let have = tokenCache.get(memory);
    if (have === undefined) {
      have = new Set([...tokens(memory.text), ...memory.tags.flatMap(tokens)]);
      tokenCache.set(memory, have);
    }
    return have;
  }

  function prefixHit(have, token) {
    for (const word of have) if (word.startsWith(token) || token.startsWith(word)) return true;
    return false;
  }

  function search(query, limit = 10, { agentId } = {}) {
    const max = Math.max(1, Math.min(50, Number.isInteger(limit) ? limit : 10));
    const wanted = tokens(query ?? '');
    const ordered = [...visibleMemories(state.memories, agentId)].sort(compareDesc);
    if (wanted.length === 0) return ordered.slice(0, max).map((m) => ({ ...m, score: 0 }));
    const scored = [];
    for (const memory of ordered) {
      const have = memoryTokens(memory);
      let hits = 0;
      for (const token of wanted) {
        if (have.has(token)) hits += 1;
        else if (prefixHit(have, token)) hits += 0.5;
      }
      if (hits > 0) scored.push({ ...memory, score: Math.round((hits / wanted.length) * 100) / 100 });
    }
    scored.sort((a, b) => b.score - a.score || compareDesc(a, b));
    return scored.slice(0, max);
  }

  return {
    file,
    loadError,
    get keptAs() { return keptAs; },
    get mode() { return state.mode; },
    get followUps() { return state.followUps; },
    get style() { return state.style; },
    get privateMode() { return state.privateMode; },
    get instructions() { return state.instructions; },
    get memories() { return state.memories; },
    get crew() { return state.crew; },
    /** Run `fn(crew)` on a draft copy of the crew and persist it; throws leave state unchanged. */
    mutateCrew(fn) {
      return commit((next) => fn(next.crew), cloneCrew);
    },
    snapshot,
    search,
    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    setMode(mode) {
      if (!isMode(mode)) throw new StoreError('invalid_mode', `Unknown mode "${mode}".`);
      return commit((next) => { next.mode = mode; return mode; }, cloneShallow);
    },
    setFollowUps(value) {
      if (typeof value !== 'boolean') throw new StoreError('bad_request', 'followUps must be a boolean.');
      return commit((next) => { next.followUps = value; return value; }, cloneShallow);
    },
    setStyle(style) {
      if (!isStyle(style)) throw new StoreError('invalid_style', `Unknown style "${style}".`);
      return commit((next) => { next.style = style; return style; }, cloneShallow);
    },
    setPrivateMode(value) {
      if (typeof value !== 'boolean') throw new StoreError('bad_request', 'privateMode must be a boolean.');
      return commit((next) => { next.privateMode = value; return value; }, cloneShallow);
    },
    setInstructions({ about, respond } = {}) {
      const patch = {};
      for (const [key, value] of [['about', about], ['respond', respond]]) {
        if (value === undefined) continue;
        if (typeof value !== 'string') throw new StoreError('bad_request', `${key} must be a string.`);
        const trimmed = value.trim();
        if (trimmed.length > MAX_INSTRUCTION_CHARS) {
          throw new StoreError('bad_request', `${key} is longer than ${MAX_INSTRUCTION_CHARS} characters.`);
        }
        patch[key] = trimmed;
      }
      return commit((next) => { Object.assign(next.instructions, patch); return { ...next.instructions }; }, cloneInstructions);
    },
    update(id, { text, tags } = {}) {
      const clean = text === undefined ? undefined : cleanText(text);
      if (clean !== undefined && clean === '') return Promise.reject(new StoreError('bad_request', 'Memory text is empty.'));
      if (clean !== undefined && clean.length > MAX_MEMORY_CHARS) {
        return Promise.reject(new StoreError('bad_request', `Memory text is longer than ${MAX_MEMORY_CHARS} characters.`));
      }
      return commit((next) => {
        const index = next.memories.findIndex((m) => m.id === id);
        if (index === -1) throw new StoreError('not_found', `No memory with id ${id}.`);
        const prev = next.memories[index];
        const memory = {
          ...prev,
          text: clean !== undefined ? clean : prev.text,
          tags: tags !== undefined ? cleanTags(tags) : prev.tags,
          updatedAt: now().toISOString(),
        };
        next.memories[index] = memory;
        return { ...memory };
      }, cloneMemories);
    },
    /** Save a memory; `agentId` keeps it in that agent's own memory instead of the shared one. */
    remember(text, tags, { agentId = null } = {}) {
      if (state.privateMode) return Promise.reject(new StoreError('private_mode', 'Private mode is on, so new memories are not saved.'));
      const clean = cleanText(text);
      if (clean === '') return Promise.reject(new StoreError('bad_request', 'Memory text is empty.'));
      if (clean.length > MAX_MEMORY_CHARS) {
        return Promise.reject(new StoreError('bad_request', `Memory text is longer than ${MAX_MEMORY_CHARS} characters.`));
      }
      const cleanedTags = cleanTags(tags);
      const owner = cleanAgentId(agentId);
      return commit((next) => {
        const at = now().toISOString();
        const key = clean.toLowerCase();
        const existingIndex = next.memories.findIndex((m) => m.text.toLowerCase() === key && m.agentId === owner);
        if (existingIndex !== -1) {
          const prev = next.memories[existingIndex];
          const updated = {
            ...prev,
            updatedAt: at,
            tags: [...new Set([...prev.tags, ...cleanedTags])].slice(0, MAX_TAGS),
          };
          next.memories[existingIndex] = updated;
          return { memory: { ...updated }, created: false };
        }
        const memory = { id: `m_${randomBytes(4).toString('hex')}`, text: clean, tags: cleanedTags, createdAt: at, updatedAt: at, agentId: owner };
        next.memories.unshift(memory);
        let evicted = null;
        if (next.memories.length > MAX_MEMORIES) {
          next.memories.sort(compareDesc);
          evicted = next.memories.pop();
        }
        return { memory: { ...memory }, created: true, evicted };
      }, cloneMemories);
    },
    forget(id) {
      if (typeof id !== 'string' || id === '') return Promise.reject(new StoreError('bad_request', 'Memory id is required.'));
      return commit((next) => {
        const index = next.memories.findIndex((m) => m.id === id);
        if (index === -1) throw new StoreError('not_found', `No memory with id ${id}.`);
        const [removed] = next.memories.splice(index, 1);
        return removed;
      }, cloneMemories);
    },
    /** Move a memory between an agent's own memory and the shared one. */
    setOwner(id, agentId) {
      const owner = cleanAgentId(agentId);
      if (agentId !== null && owner === null) return Promise.reject(new StoreError('bad_request', 'agentId must be an agent id or null.'));
      return commit((next) => {
        const index = next.memories.findIndex((m) => m.id === id);
        if (index === -1) throw new StoreError('not_found', `No memory with id ${id}.`);
        const memory = { ...next.memories[index], agentId: owner, updatedAt: now().toISOString() };
        next.memories[index] = memory;
        return { ...memory };
      }, cloneMemories);
    },
    /** Drop an agent's own memories, as when the agent is deleted. */
    forgetAgent(agentId) {
      return commit((next) => {
        const before = next.memories.length;
        next.memories = next.memories.filter((m) => m.agentId !== agentId);
        return before - next.memories.length;
      }, cloneShallow);
    },
    clear() {
      return commit((next) => {
        const count = next.memories.length;
        next.memories = [];
        return count;
      }, cloneShallow);
    },
  };
}
