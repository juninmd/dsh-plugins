/**
 * Persistent bot memory store & recall engine.
 *
 * Stores:
 *   - Bot persona (name, tone, language, custom instructions)
 *   - Long-term memories (preference, fact, context, instruction)
 *   - Episodic conversation summaries across sessions
 *
 * Uses atomic JSON file persistence when `filePath` is provided,
 * and supports pure in-memory operation for tests.
 */

import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

export const SCHEMA_VERSION = 1;
export const CATEGORIES = ['preference', 'fact', 'context', 'instruction'];
export const MAX_MEMORIES = 500;
export const MAX_SUMMARIES = 100;
export const MAX_MESSAGES = 300;
export const MAX_SECRET_REQUESTS = 20;
export const MAX_CONTENT_LENGTH = 2000;
export const MAX_INSTRUCTIONS_LENGTH = 4000;
export const MAX_SOUL_LENGTH = 8000;

export class MemoryStoreError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'MemoryStoreError';
    this.code = code;
  }
}

export function defaultPersona() {
  return {
    name: 'DSH Assistant',
    tone: 'direct, sharp, helpful',
    language: 'pt-BR',
    instructions: '',
    updatedAt: new Date().toISOString(),
  };
}

export function defaultSoul() {
  return {
    identity: 'A sharp, reliable personal AI partner inside DeepSeek Harness.',
    voice: 'Direct, candid, warm when it helps, zero fluff.',
    values: ['clarity', 'honesty', 'pragmatism', 'respect user time'],
    boundaries: [
      'Never expose secrets, tokens, or credentials.',
      'Be explicit about uncertainty instead of guessing.',
      'Ask before irreversible or destructive actions.',
    ],
    markdown: '',
    updatedAt: new Date().toISOString(),
  };
}

function normalizeList(raw, maxItems = 20, maxLen = 200) {
  const list = Array.isArray(raw)
    ? raw
    : (typeof raw === 'string' ? raw.split(/\r?\n|,/) : []);
  const out = [];
  for (const item of list) {
    const clean = String(item ?? '').trim().slice(0, maxLen);
    if (clean !== '' && !out.includes(clean)) out.push(clean);
    if (out.length >= maxItems) break;
  }
  return out;
}

function normalizeText(value) {
  return String(value ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s_-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenize(value) {
  const norm = normalizeText(value);
  if (norm === '') return [];
  return [...new Set(norm.split(' ').filter((t) => t.length >= 2))];
}

function normalizeTags(raw) {
  const list = Array.isArray(raw)
    ? raw
    : (typeof raw === 'string' ? raw.split(',') : []);
  const out = [];
  for (const item of list) {
    const clean = String(item ?? '').trim().toLowerCase().slice(0, 40);
    if (clean !== '' && !out.includes(clean)) out.push(clean);
    if (out.length >= 12) break;
  }
  return out;
}

function normalizeCategory(raw) {
  const v = String(raw ?? 'fact').trim().toLowerCase();
  if (!CATEGORIES.includes(v)) {
    throw new MemoryStoreError('invalid_category', `Category must be one of: ${CATEGORIES.join(', ')}.`);
  }
  return v;
}

function normalizeImportance(raw) {
  const n = Number(raw);
  if (!Number.isFinite(n)) return 3;
  return Math.max(1, Math.min(5, Math.round(n)));
}

function isExpired(memory, nowMs) {
  if (!memory.expiresAt) return false;
  const ts = Date.parse(memory.expiresAt);
  return Number.isFinite(ts) && ts <= nowMs;
}

function dedupeKey(category, content, customKey) {
  if (typeof customKey === 'string' && customKey.trim() !== '') {
    return `${category}:key:${normalizeText(customKey)}`;
  }
  return `${category}:${normalizeText(content)}`;
}

/**
 * Create a persistent memory store.
 */
export function createMemoryStore({
  filePath = null,
  now = () => new Date().toISOString(),
} = {}) {
  let state = {
    v: SCHEMA_VERSION,
    soul: defaultSoul(),
    persona: defaultPersona(),
    memories: [],
    summaries: [],
    messages: [],
    secretRequests: [],
  };
  let loaded = filePath === null;
  let writeChain = Promise.resolve();

  async function ensureLoaded() {
    if (loaded) return;
    loaded = true;
    try {
      const raw = await fs.readFile(filePath, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        state = {
          v: SCHEMA_VERSION,
          soul: { ...defaultSoul(), ...(parsed.soul && typeof parsed.soul === 'object' ? parsed.soul : {}) },
          persona: { ...defaultPersona(), ...(parsed.persona && typeof parsed.persona === 'object' ? parsed.persona : {}) },
          memories: Array.isArray(parsed.memories) ? parsed.memories : [],
          summaries: Array.isArray(parsed.summaries) ? parsed.summaries : [],
          messages: Array.isArray(parsed.messages) ? parsed.messages : [],
          secretRequests: Array.isArray(parsed.secretRequests) ? parsed.secretRequests : [],
        };
      }
    } catch (error) {
      if (error && error.code === 'ENOENT') return;
      // Preserve fresh state if unreadable/corrupt rather than crashing host startup.
    }
  }

  async function persist() {
    if (filePath === null) return;
    const snapshot = JSON.stringify(state, null, 2);
    writeChain = writeChain.then(async () => {
      await fs.mkdir(path.dirname(filePath), { recursive: true });
      const tmp = `${filePath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
      await fs.writeFile(tmp, snapshot, 'utf8');
      await fs.rename(tmp, filePath);
    });
    await writeChain;
  }

  function pruneExpired() {
    const nowMs = Date.parse(now());
    const before = state.memories.length;
    state.memories = state.memories.filter((m) => !isExpired(m, nowMs));
    return state.memories.length !== before;
  }

  async function getSoul() {
    await ensureLoaded();
    return structuredClone(state.soul);
  }

  async function updateSoul(input) {
    await ensureLoaded();
    if (!input || typeof input !== 'object') {
      throw new MemoryStoreError('bad_request', 'Soul update must be an object.');
    }
    const next = { ...state.soul };
    if (typeof input.identity === 'string') {
      next.identity = input.identity.trim().slice(0, 600);
    }
    if (typeof input.voice === 'string') {
      next.voice = input.voice.trim().slice(0, 400);
    }
    if (input.values !== undefined) {
      next.values = normalizeList(input.values, 20, 120);
    }
    if (input.boundaries !== undefined) {
      next.boundaries = normalizeList(input.boundaries, 20, 240);
    }
    if (typeof input.markdown === 'string') {
      next.markdown = input.markdown.trim().slice(0, MAX_SOUL_LENGTH);
    }
    next.updatedAt = now();
    state.soul = next;
    await persist();
    return structuredClone(state.soul);
  }

  async function renderSoulMarkdown() {
    const soul = await getSoul();
    if (soul.markdown && soul.markdown.trim() !== '') {
      return soul.markdown.trim();
    }
    const sections = ['# SOUL', ''];
    if (soul.identity) sections.push('## Identity', soul.identity, '');
    if (soul.voice) sections.push('## Voice', soul.voice, '');
    if (soul.values.length > 0) {
      sections.push('## Core Values', ...soul.values.map((v) => `- ${v}`), '');
    }
    if (soul.boundaries.length > 0) {
      sections.push('## Boundaries', ...soul.boundaries.map((b) => `- ${b}`), '');
    }
    return sections.join('\n').trim();
  }

  async function getPersona() {
    await ensureLoaded();
    return structuredClone(state.persona);
  }

  async function updatePersona(input) {
    await ensureLoaded();
    if (!input || typeof input !== 'object') {
      throw new MemoryStoreError('bad_request', 'Persona update must be an object.');
    }
    const next = { ...state.persona };
    if (typeof input.name === 'string' && input.name.trim() !== '') {
      next.name = input.name.trim().slice(0, 80);
    }
    if (typeof input.tone === 'string') {
      next.tone = input.tone.trim().slice(0, 200);
    }
    if (typeof input.language === 'string' && input.language.trim() !== '') {
      next.language = input.language.trim().slice(0, 20);
    }
    if (typeof input.instructions === 'string') {
      next.instructions = input.instructions.trim().slice(0, MAX_INSTRUCTIONS_LENGTH);
    }
    next.updatedAt = now();
    state.persona = next;
    await persist();
    return structuredClone(state.persona);
  }

  async function remember(input) {
    await ensureLoaded();
    pruneExpired();
    if (!input || typeof input !== 'object') {
      throw new MemoryStoreError('bad_request', 'Memory payload must be an object.');
    }
    const content = typeof input.content === 'string' ? input.content.trim() : '';
    if (content === '') {
      throw new MemoryStoreError('content_required', 'Memory content cannot be empty.');
    }
    if (content.length > MAX_CONTENT_LENGTH) {
      throw new MemoryStoreError('content_too_long', `Memory content must be <= ${MAX_CONTENT_LENGTH} characters.`);
    }
    const category = normalizeCategory(input.category);
    const tags = normalizeTags(input.tags);
    const importance = normalizeImportance(input.importance);
    const pinned = Boolean(input.pinned);
    const expiresAt = typeof input.expiresAt === 'string' && input.expiresAt.trim() !== ''
      && Number.isFinite(Date.parse(input.expiresAt))
      ? new Date(Date.parse(input.expiresAt)).toISOString()
      : null;
    const key = dedupeKey(category, content, input.key);
    const timestamp = now();

    let existing = null;
    if (typeof input.id === 'string' && input.id.trim() !== '') {
      existing = state.memories.find((m) => m.id === input.id.trim()) ?? null;
    }
    if (!existing) {
      existing = state.memories.find((m) => m.key === key) ?? null;
    }

    if (existing) {
      existing.category = category;
      existing.content = content;
      existing.key = key;
      existing.tags = tags;
      existing.importance = importance;
      existing.pinned = pinned;
      existing.expiresAt = expiresAt;
      existing.updatedAt = timestamp;
      await persist();
      return { memory: structuredClone(existing), updated: true };
    }

    if (state.memories.length >= MAX_MEMORIES) {
      // Evict oldest unpinned, lowest-importance memory to stay bounded.
      const candidates = state.memories
        .map((m, idx) => ({ m, idx }))
        .filter((x) => !x.m.pinned)
        .sort((a, b) => (a.m.importance - b.m.importance) || a.m.updatedAt.localeCompare(b.m.updatedAt));
      if (candidates.length === 0) {
        throw new MemoryStoreError('memory_limit', `Maximum of ${MAX_MEMORIES} pinned memories reached.`);
      }
      state.memories.splice(candidates[0].idx, 1);
    }

    const memory = {
      id: `mem-${crypto.randomBytes(6).toString('hex')}`,
      key,
      category,
      content,
      tags,
      importance,
      pinned,
      expiresAt,
      createdAt: timestamp,
      updatedAt: timestamp,
      lastRecalledAt: null,
      recallCount: 0,
    };
    state.memories.unshift(memory);
    await persist();
    return { memory: structuredClone(memory), updated: false };
  }

  async function setPinned(id, pinned) {
    await ensureLoaded();
    const memory = state.memories.find((m) => m.id === id);
    if (!memory) {
      throw new MemoryStoreError('not_found', `Memory "${id}" was not found.`);
    }
    memory.pinned = Boolean(pinned);
    memory.updatedAt = now();
    await persist();
    return structuredClone(memory);
  }

  async function forget({ id, query } = {}) {
    await ensureLoaded();
    if (typeof id === 'string' && id.trim() !== '') {
      const idx = state.memories.findIndex((m) => m.id === id.trim());
      if (idx === -1) return { removed: 0 };
      state.memories.splice(idx, 1);
      await persist();
      return { removed: 1 };
    }
    if (typeof query === 'string' && query.trim() !== '') {
      const q = normalizeText(query);
      const before = state.memories.length;
      state.memories = state.memories.filter((m) => !normalizeText(`${m.content} ${m.tags.join(' ')}`).includes(q));
      const removed = before - state.memories.length;
      if (removed > 0) await persist();
      return { removed };
    }
    throw new MemoryStoreError('bad_request', 'Provide either id or query to forget memories.');
  }

  async function recall({ query = '', category = '', tag = '', limit = 20, touch = false } = {}) {
    await ensureLoaded();
    const pruned = pruneExpired();
    const maxItems = Math.max(1, Math.min(200, Number(limit) || 20));
    const qNorm = normalizeText(query);
    const qTokens = tokenize(query);
    const catFilter = typeof category === 'string' && category.trim() !== '' ? category.trim().toLowerCase() : '';
    const tagFilter = typeof tag === 'string' && tag.trim() !== '' ? tag.trim().toLowerCase() : '';
    const nowMs = Date.parse(now());

    const scored = [];
    for (const memory of state.memories) {
      if (catFilter && memory.category !== catFilter) continue;
      if (tagFilter && !memory.tags.includes(tagFilter)) continue;

      let score = memory.importance * 1.5 + (memory.pinned ? 8 : 0);
      const ageDays = Math.max(0, (nowMs - Date.parse(memory.updatedAt)) / 86_400_000);
      score += Math.max(0, 3 - ageDays * 0.05);

      if (qNorm !== '') {
        const haystack = normalizeText(`${memory.content} ${memory.tags.join(' ')} ${memory.category}`);
        const exact = haystack.includes(qNorm);
        let hits = 0;
        for (const token of qTokens) {
          if (memory.tags.includes(token)) hits += 2.5;
          else if (haystack.includes(token)) hits += 1.5;
        }
        if (!exact && hits === 0) continue;
        score += hits + (exact ? 4 : 0);
      }
      scored.push({ memory, score });
    }

    scored.sort((a, b) => (b.score - a.score) || b.memory.updatedAt.localeCompare(a.memory.updatedAt));
    const selected = scored.slice(0, maxItems);

    if (touch && selected.length > 0) {
      const ts = now();
      for (const item of selected) {
        item.memory.lastRecalledAt = ts;
        item.memory.recallCount = (item.memory.recallCount || 0) + 1;
      }
      await persist();
    } else if (pruned) {
      await persist();
    }

    return selected.map((item) => ({
      ...structuredClone(item.memory),
      score: Number(item.score.toFixed(2)),
    }));
  }

  async function addSummary({ title, summary, tags = [], conversationId = null } = {}) {
    await ensureLoaded();
    const cleanSummary = typeof summary === 'string' ? summary.trim() : '';
    if (cleanSummary === '') {
      throw new MemoryStoreError('content_required', 'Summary text cannot be empty.');
    }
    const entry = {
      id: `sum-${crypto.randomBytes(6).toString('hex')}`,
      title: typeof title === 'string' && title.trim() !== '' ? title.trim().slice(0, 120) : 'Session summary',
      summary: cleanSummary.slice(0, MAX_CONTENT_LENGTH),
      tags: normalizeTags(tags),
      conversationId: typeof conversationId === 'string' && conversationId.trim() !== '' ? conversationId.trim() : null,
      createdAt: now(),
    };
    state.summaries.unshift(entry);
    if (state.summaries.length > MAX_SUMMARIES) {
      state.summaries.length = MAX_SUMMARIES;
    }
    await persist();
    return structuredClone(entry);
  }

  async function deleteSummary(id) {
    await ensureLoaded();
    const idx = state.summaries.findIndex((s) => s.id === id);
    if (idx === -1) return { removed: 0 };
    state.summaries.splice(idx, 1);
    await persist();
    return { removed: 1 };
  }

  async function listSummaries({ limit = 20 } = {}) {
    await ensureLoaded();
    const maxItems = Math.max(1, Math.min(100, Number(limit) || 20));
    return state.summaries.slice(0, maxItems).map((s) => structuredClone(s));
  }

  async function buildPromptContext({ query = '', maxMemories = 12, maxSummaries = 5, maxChars = 4000 } = {}) {
    const [soulMarkdown, persona, memories, summaries] = await Promise.all([
      renderSoulMarkdown(),
      getPersona(),
      recall({ query, limit: maxMemories }),
      listSummaries({ limit: maxSummaries }),
    ]);

    const lines = [];
    if (soulMarkdown) {
      lines.push(soulMarkdown, '');
    }
    lines.push(
      `## Bot Persona`,
      `- Name: ${persona.name}`,
      persona.tone ? `- Tone: ${persona.tone}` : null,
      persona.language ? `- Language: ${persona.language}` : null,
      persona.instructions ? `- Instructions: ${persona.instructions}` : null,
    );
    const filtered = lines.filter((line) => line !== null);
    lines.length = 0;
    lines.push(...filtered);

    if (memories.length > 0) {
      lines.push('', '## Persistent Memories');
      for (const m of memories) {
        const pin = m.pinned ? '[PIN] ' : '';
        const tags = m.tags.length > 0 ? ` (${m.tags.join(', ')})` : '';
        lines.push(`- ${pin}[${m.category}] ${m.content}${tags}`);
      }
    }

    if (summaries.length > 0) {
      lines.push('', '## Recent Session Summaries');
      for (const s of summaries) {
        lines.push(`- ${s.title}: ${s.summary}`);
      }
    }

    let text = lines.join('\n');
    if (text.length > maxChars) {
      text = `${text.slice(0, maxChars - 1)}…`;
    }
    return text;
  }

  async function toA2UISurface({ query = '', limit = 8 } = {}) {
    const persona = await getPersona();
    const memories = await recall({ query, limit });
    return [
      {
        version: 'v1.0',
        createSurface: {
          surfaceId: 'bot-memory-card',
          title: `${persona.name} — Memory`,
          dataModel: {
            botName: persona.name,
            count: memories.length,
            items: memories.map((m) => `${m.pinned ? '★ ' : ''}[${m.category}] ${m.content}`),
          },
        },
      },
      {
        version: 'v1.0',
        updateComponents: {
          surfaceId: 'bot-memory-card',
          rootId: 'root',
          components: [
            { id: 'root', component: 'Card', children: ['hdr', 'list'] },
            { id: 'hdr', component: 'Heading', text: { path: '/botName' } },
            { id: 'list', component: 'List', items: { path: '/items' } },
          ],
        },
      },
    ];
  }

  async function exportAll() {
    await ensureLoaded();
    pruneExpired();
    return structuredClone(state);
  }

  async function importAll(payload) {
    await ensureLoaded();
    if (!payload || typeof payload !== 'object') {
      throw new MemoryStoreError('bad_request', 'Import payload must be a JSON object.');
    }
    if (payload.soul && typeof payload.soul === 'object') {
      await updateSoul(payload.soul);
    }
    if (payload.persona && typeof payload.persona === 'object') {
      await updatePersona(payload.persona);
    }
    let importedMemories = 0;
    if (Array.isArray(payload.memories)) {
      for (const raw of payload.memories.slice(0, MAX_MEMORIES)) {
        try {
          await remember(raw);
          importedMemories += 1;
        } catch {
          // Skip invalid entries during bulk import.
        }
      }
    }
    let importedSummaries = 0;
    if (Array.isArray(payload.summaries)) {
      for (const raw of payload.summaries.slice(0, MAX_SUMMARIES)) {
        try {
          await addSummary(raw);
          importedSummaries += 1;
        } catch {
          // Skip invalid entries during bulk import.
        }
      }
    }
    return { importedMemories, importedSummaries };
  }

  async function addMessage({ role = 'user', text = '', kind = 'text', meta = null } = {}) {
    await ensureLoaded();
    const cleanRole = role === 'assistant' || role === 'system' ? role : 'user';
    const cleanText = String(text ?? '').trim();
    if (cleanText === '' && kind === 'text') {
      throw new MemoryStoreError('content_required', 'Message text cannot be empty.');
    }
    const entry = {
      id: `msg-${crypto.randomBytes(6).toString('hex')}`,
      role: cleanRole,
      text: cleanText.slice(0, MAX_CONTENT_LENGTH * 2),
      kind: typeof kind === 'string' && kind.trim() !== '' ? kind.trim().slice(0, 40) : 'text',
      meta: meta && typeof meta === 'object' ? structuredClone(meta) : null,
      createdAt: now(),
    };
    state.messages.push(entry);
    if (state.messages.length > MAX_MESSAGES) {
      state.messages.splice(0, state.messages.length - MAX_MESSAGES);
    }
    await persist();
    return structuredClone(entry);
  }

  async function listMessages({ limit = 100 } = {}) {
    await ensureLoaded();
    const maxItems = Math.max(1, Math.min(MAX_MESSAGES, Number(limit) || 100));
    return state.messages.slice(-maxItems).map((m) => structuredClone(m));
  }

  async function clearMessages() {
    await ensureLoaded();
    state.messages = [];
    await persist();
    return { ok: true };
  }

  async function requestSecret({ key, label = '', reason = '' } = {}) {
    await ensureLoaded();
    const cleanKey = String(key ?? '').trim().replace(/[^a-zA-Z0-9_.-]/g, '_').slice(0, 80);
    if (cleanKey === '') {
      throw new MemoryStoreError('invalid_secret_key', 'Provide a valid secret key name.');
    }
    const existing = state.secretRequests.find((r) => r.key === cleanKey);
    const ts = now();
    if (existing) {
      existing.label = String(label || existing.label || cleanKey).trim().slice(0, 120);
      existing.reason = String(reason || existing.reason || '').trim().slice(0, 300);
      existing.status = 'pending';
      existing.updatedAt = ts;
      await persist();
      return structuredClone(existing);
    }
    const entry = {
      key: cleanKey,
      label: String(label || cleanKey).trim().slice(0, 120),
      reason: String(reason || '').trim().slice(0, 300),
      status: 'pending',
      createdAt: ts,
      updatedAt: ts,
    };
    state.secretRequests.unshift(entry);
    if (state.secretRequests.length > MAX_SECRET_REQUESTS) {
      state.secretRequests.length = MAX_SECRET_REQUESTS;
    }
    await persist();
    return structuredClone(entry);
  }

  async function listSecretRequests({ onlyPending = false } = {}) {
    await ensureLoaded();
    const list = onlyPending
      ? state.secretRequests.filter((r) => r.status === 'pending')
      : state.secretRequests;
    return list.map((r) => structuredClone(r));
  }

  async function resolveSecretRequest(key, status = 'saved') {
    await ensureLoaded();
    const cleanKey = String(key ?? '').trim();
    const item = state.secretRequests.find((r) => r.key === cleanKey);
    if (!item) return null;
    item.status = status === 'dismissed' ? 'dismissed' : 'saved';
    item.updatedAt = now();
    await persist();
    return structuredClone(item);
  }

  async function clearAll() {
    await ensureLoaded();
    state.memories = [];
    state.summaries = [];
    state.messages = [];
    state.secretRequests = [];
    await persist();
    return { ok: true };
  }

  return {
    getSoul,
    updateSoul,
    renderSoulMarkdown,
    getPersona,
    updatePersona,
    remember,
    setPinned,
    forget,
    recall,
    addSummary,
    deleteSummary,
    listSummaries,
    addMessage,
    listMessages,
    clearMessages,
    requestSecret,
    listSecretRequests,
    resolveSecretRequest,
    buildPromptContext,
    toA2UISurface,
    exportAll,
    importAll,
    clearAll,
  };
}
