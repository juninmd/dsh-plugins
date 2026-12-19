/**
 * Persistent bot memory (Grok-bot experience), Host half.
 *
 * Exposes authenticated HTTP routes for the browser panel and 5 agent tools:
 *   - `memory_recall`: recall persona, relevant memories, and recent summaries
 *   - `memory_remember`: save or update a persistent memory
 *   - `memory_forget`: delete memories by id or query
 *   - `memory_persona`: read or update persistent bot persona/instructions
 *   - `memory_summarize`: save a cross-conversation episodic summary
 */

import os from 'node:os';
import path from 'node:path';
import { CATEGORIES, MemoryStoreError, createMemoryStore } from './store.js';

export const name = 'persistent-memory';
export const inject = ['webServer', 'connection', 'credentials', 'tools'];

const STATE_PATH = '/api/memory/state';
const SOUL_PATH = '/api/memory/soul';
const PERSONA_PATH = '/api/memory/persona';
const ITEMS_PATH = '/api/memory/items';
const SUMMARIES_PATH = '/api/memory/summaries';
const CHAT_PATH = '/api/memory/chat';
const SECRETS_PATH = '/api/memory/secrets';
const SECRET_SCOPE = 'persistent-memory/secret';
const SECRET_KEY_PATTERN = /^[a-zA-Z][a-zA-Z0-9_.-]{0,79}$/;
const MAX_BODY_BYTES = 512 * 1024;

function defaultStorePath() {
  if (typeof process.env.DSH_MEMORY_PATH === 'string' && process.env.DSH_MEMORY_PATH.trim() !== '') {
    return process.env.DSH_MEMORY_PATH.trim();
  }
  return path.join(os.homedir(), '.dsh', 'persistent-memory.json');
}

export function apply(ctx, options = {}) {
  const connection = ctx.connection;
  const webServer = ctx.webServer;
  const credentials = ctx.credentials ?? options.credentials ?? null;
  const filePath = options && Object.prototype.hasOwnProperty.call(options, 'filePath')
    ? options.filePath
    : defaultStorePath();
  const store = options && options.store ? options.store : createMemoryStore({ filePath });

  function sendJson(res, status, payload) {
    res.statusCode = status;
    res.setHeader('content-type', 'application/json; charset=utf-8');
    res.setHeader('cache-control', 'no-store');
    res.end(JSON.stringify(payload));
  }

  function rejected(req, res) {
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
    if (error instanceof MemoryStoreError) {
      return { code: error.code, message: error.message };
    }
    return { code: 'internal_error', message: error instanceof Error ? error.message : String(error) };
  }

  function errorStatus(code) {
    switch (code) {
      case 'not_found':
        return 404;
      case 'memory_limit':
        return 429;
      case 'internal_error':
        return 500;
      default:
        return 400;
    }
  }

  ctx.effect(() => webServer.register({
    kind: 'exact',
    path: STATE_PATH,
    handler: async (req, res) => {
      if (rejected(req, res)) return;
      if (req.method !== 'GET') {
        res.statusCode = 405;
        res.setHeader('allow', 'GET');
        res.end();
        return;
      }
      try {
        const url = new URL(String(req.url ?? '/'), 'http://localhost');
        const q = url.searchParams.get('q') || '';
        const category = url.searchParams.get('category') || '';
        const tag = url.searchParams.get('tag') || '';
        const format = url.searchParams.get('format') || '';
        if (format === 'export') {
          sendJson(res, 200, { ok: true, data: await store.exportAll() });
          return;
        }
        if (format === 'a2ui') {
          sendJson(res, 200, { ok: true, messages: await store.toA2UISurface({ query: q }) });
          return;
        }
        if (format === 'soul') {
          sendJson(res, 200, {
            ok: true,
            soul: await store.getSoul(),
            markdown: await store.renderSoulMarkdown(),
          });
          return;
        }
        const [soul, soulMarkdown, persona, memories, summaries, promptContext] = await Promise.all([
          store.getSoul(),
          store.renderSoulMarkdown(),
          store.getPersona(),
          store.recall({ query: q, category, tag, limit: 100 }),
          store.listSummaries({ limit: 50 }),
          store.buildPromptContext({ query: q }),
        ]);
        sendJson(res, 200, {
          ok: true,
          categories: CATEGORIES,
          soul,
          soulMarkdown,
          persona,
          memories,
          summaries,
          promptContext,
        });
      } catch (error) {
        const view = errorView(error);
        sendJson(res, errorStatus(view.code), { ok: false, error: view });
      }
    },
  }), `persistent-memory: GET ${STATE_PATH}`);

  ctx.effect(() => webServer.register({
    kind: 'exact',
    path: SOUL_PATH,
    handler: async (req, res) => {
      if (rejected(req, res)) return;
      if (req.method !== 'POST') {
        res.statusCode = 405;
        res.setHeader('allow', 'POST');
        res.end();
        return;
      }
      const read = await readJsonBody(req);
      if (!read.ok) {
        sendJson(res, read.status, { ok: false, error: { code: read.code, message: 'Body must be JSON.' } });
        return;
      }
      try {
        const soul = await store.updateSoul(read.value);
        const [soulMarkdown, promptContext] = await Promise.all([
          store.renderSoulMarkdown(),
          store.buildPromptContext(),
        ]);
        sendJson(res, 200, { ok: true, soul, soulMarkdown, promptContext });
      } catch (error) {
        const view = errorView(error);
        sendJson(res, errorStatus(view.code), { ok: false, error: view });
      }
    },
  }), `persistent-memory: POST ${SOUL_PATH}`);

  ctx.effect(() => webServer.register({
    kind: 'exact',
    path: PERSONA_PATH,
    handler: async (req, res) => {
      if (rejected(req, res)) return;
      if (req.method !== 'POST') {
        res.statusCode = 405;
        res.setHeader('allow', 'POST');
        res.end();
        return;
      }
      const read = await readJsonBody(req);
      if (!read.ok) {
        sendJson(res, read.status, { ok: false, error: { code: read.code, message: 'Body must be JSON.' } });
        return;
      }
      try {
        const persona = await store.updatePersona(read.value);
        const promptContext = await store.buildPromptContext();
        sendJson(res, 200, { ok: true, persona, promptContext });
      } catch (error) {
        const view = errorView(error);
        sendJson(res, errorStatus(view.code), { ok: false, error: view });
      }
    },
  }), `persistent-memory: POST ${PERSONA_PATH}`);

  ctx.effect(() => webServer.register({
    kind: 'exact',
    path: ITEMS_PATH,
    handler: async (req, res) => {
      if (rejected(req, res)) return;
      if (req.method !== 'POST') {
        res.statusCode = 405;
        res.setHeader('allow', 'POST');
        res.end();
        return;
      }
      const read = await readJsonBody(req);
      if (!read.ok) {
        sendJson(res, read.status, { ok: false, error: { code: read.code, message: 'Body must be JSON.' } });
        return;
      }
      try {
        const body = read.value;
        if (!body || typeof body !== 'object') {
          throw new MemoryStoreError('bad_request', 'Request body must be a JSON object.');
        }
        if (body.action === 'save') {
          sendJson(res, 200, { ok: true, ...(await store.remember(body)) });
          return;
        }
        if (body.action === 'pin') {
          sendJson(res, 200, { ok: true, memory: await store.setPinned(body.id, body.pinned) });
          return;
        }
        if (body.action === 'delete') {
          sendJson(res, 200, { ok: true, ...(await store.forget({ id: body.id, query: body.query })) });
          return;
        }
        if (body.action === 'clear') {
          sendJson(res, 200, await store.clearAll());
          return;
        }
        if (body.action === 'import') {
          sendJson(res, 200, { ok: true, ...(await store.importAll(body.data)) });
          return;
        }
        throw new MemoryStoreError('bad_request', 'action must be save, pin, delete, clear, or import.');
      } catch (error) {
        const view = errorView(error);
        sendJson(res, errorStatus(view.code), { ok: false, error: view });
      }
    },
  }), `persistent-memory: POST ${ITEMS_PATH}`);

  ctx.effect(() => webServer.register({
    kind: 'exact',
    path: SUMMARIES_PATH,
    handler: async (req, res) => {
      if (rejected(req, res)) return;
      if (req.method !== 'POST') {
        res.statusCode = 405;
        res.setHeader('allow', 'POST');
        res.end();
        return;
      }
      const read = await readJsonBody(req);
      if (!read.ok) {
        sendJson(res, read.status, { ok: false, error: { code: read.code, message: 'Body must be JSON.' } });
        return;
      }
      try {
        const body = read.value;
        if (body?.action === 'save') {
          sendJson(res, 200, { ok: true, summary: await store.addSummary(body) });
          return;
        }
        if (body?.action === 'delete') {
          sendJson(res, 200, { ok: true, ...(await store.deleteSummary(body.id)) });
          return;
        }
        throw new MemoryStoreError('bad_request', 'action must be save or delete.');
      } catch (error) {
        const view = errorView(error);
        sendJson(res, errorStatus(view.code), { ok: false, error: view });
      }
    },
  }), `persistent-memory: POST ${SUMMARIES_PATH}`);

  function validSecretKey(raw) {
    const key = String(raw ?? '').trim();
    if (!SECRET_KEY_PATTERN.test(key)) {
      throw new MemoryStoreError('invalid_secret_key', 'Secret key must start with a letter and use letters, digits, _, ., or -.');
    }
    return key;
  }

  async function listSecretMetadata() {
    if (!credentials || typeof credentials.listRecords !== 'function') return [];
    const entries = await credentials.listRecords();
    const out = [];
    for (const entry of entries) {
      const fullKey = String(entry.key ?? '');
      if (!fullKey.startsWith(`${SECRET_SCOPE}/`)) continue;
      const key = fullKey.slice(SECRET_SCOPE.length + 1);
      if (!SECRET_KEY_PATTERN.test(key)) continue;
      try {
        const rec = await credentials.readRecord(fullKey);
        const p = rec && rec.kind === 'grant' && rec.payload && typeof rec.payload === 'object' ? rec.payload : null;
        if (!p || typeof p.value !== 'string' || p.value === '') continue;
        out.push({
          key,
          label: typeof p.label === 'string' && p.label.trim() !== '' ? p.label.trim() : key,
          updatedAt: typeof p.updatedAt === 'string' ? p.updatedAt : null,
          hasValue: true,
        });
      } catch {
        // Ignore unreadable records.
      }
    }
    return out.sort((a, b) => a.key.localeCompare(b.key));
  }

  async function saveSecretValue({ key, label, value }) {
    if (!credentials || typeof credentials.modifyRecord !== 'function') {
      throw new MemoryStoreError('credentials_unavailable', 'Credentials service is not available on this Host.');
    }
    const cleanKey = validSecretKey(key);
    const cleanVal = typeof value === 'string' ? value : '';
    if (cleanVal.trim() === '') {
      throw new MemoryStoreError('secret_required', 'Enter a non-empty secret or password.');
    }
    const cleanLabel = typeof label === 'string' && label.trim() !== '' ? label.trim().slice(0, 120) : cleanKey;
    const updatedAt = new Date().toISOString();
    await credentials.modifyRecord(`${SECRET_SCOPE}/${cleanKey}`, async () => ({
      kind: 'grant',
      payload: { v: 1, key: cleanKey, label: cleanLabel, value: cleanVal, updatedAt },
    }));
    await store.resolveSecretRequest(cleanKey, 'saved');
    return { key: cleanKey, label: cleanLabel, updatedAt, hasValue: true };
  }

  async function deleteSecretValue(key) {
    if (!credentials || typeof credentials.deleteRecord !== 'function') {
      throw new MemoryStoreError('credentials_unavailable', 'Credentials service is not available on this Host.');
    }
    const cleanKey = validSecretKey(key);
    await credentials.deleteRecord(`${SECRET_SCOPE}/${cleanKey}`);
    return { ok: true, key: cleanKey };
  }

  async function handleChatMessage(text) {
    const trimmed = String(text ?? '').trim();
    if (trimmed === '') {
      throw new MemoryStoreError('content_required', 'Message text cannot be empty.');
    }
    const userMsg = await store.addMessage({ role: 'user', text: trimmed, kind: 'text' });

    // Built-in instant slash commands for Grok-bot-style persistent interaction
    if (/^\/remember\s+/i.test(trimmed)) {
      const content = trimmed.replace(/^\/remember\s+/i, '').trim();
      const { memory } = await store.remember({ content, category: 'fact', importance: 4 });
      const reply = await store.addMessage({
        role: 'assistant',
        text: `Saved to memory: "${memory.content}"`,
        kind: 'memory_saved',
        meta: { memoryId: memory.id },
      });
      return { userMessage: userMsg, replyMessage: reply };
    }

    if (/^\/secret\s+/i.test(trimmed)) {
      const rest = trimmed.replace(/^\/secret\s+/i, '').trim();
      const key = rest.split(/\s+/)[0] || 'API_KEY';
      const req = await store.requestSecret({ key, label: key, reason: 'Requested from persistent chat.' });
      const reply = await store.addMessage({
        role: 'assistant',
        text: `Please enter "${req.label}" in the secure card below. Values are stored in the Host credentials store and never saved in chat history.`,
        kind: 'secret_request',
        meta: { key: req.key, label: req.label, reason: req.reason },
      });
      return { userMessage: userMsg, replyMessage: reply, secretRequest: req };
    }

    if (/^\/clear$/i.test(trimmed)) {
      await store.clearMessages();
      return { cleared: true };
    }

    const persona = await store.getPersona();
    const matched = await store.recall({ query: trimmed, limit: 3 });
    const memoryHint = matched.length > 0
      ? `\n\nRelevant memory:\n${matched.map((m) => `• [${m.category}] ${m.content}`).join('\n')}`
      : '';
    const reply = await store.addMessage({
      role: 'assistant',
      text: `[${persona.name}] Saved in persistent chat. Use /remember <fact> to pin a long-term memory or /secret <KEY_NAME> to open a secure credential input card.${memoryHint}`,
      kind: 'text',
    });
    return { userMessage: userMsg, replyMessage: reply };
  }

  ctx.effect(() => webServer.register({
    kind: 'exact',
    path: CHAT_PATH,
    handler: async (req, res) => {
      if (rejected(req, res)) return;
      if (req.method === 'GET') {
        const [messages, pendingSecrets] = await Promise.all([
          store.listMessages({ limit: 150 }),
          store.listSecretRequests({ onlyPending: true }),
        ]);
        sendJson(res, 200, { ok: true, messages, pendingSecrets });
        return;
      }
      if (req.method !== 'POST') {
        res.statusCode = 405;
        res.setHeader('allow', 'GET, POST');
        res.end();
        return;
      }
      const read = await readJsonBody(req);
      if (!read.ok) {
        sendJson(res, read.status, { ok: false, error: { code: read.code, message: 'Body must be JSON.' } });
        return;
      }
      try {
        const body = read.value;
        if (body?.action === 'clear') {
          await store.clearMessages();
          sendJson(res, 200, { ok: true, messages: [] });
          return;
        }
        const outcome = await handleChatMessage(body?.text);
        const [messages, pendingSecrets] = await Promise.all([
          store.listMessages({ limit: 150 }),
          store.listSecretRequests({ onlyPending: true }),
        ]);
        sendJson(res, 200, { ok: true, ...outcome, messages, pendingSecrets });
      } catch (error) {
        const view = errorView(error);
        sendJson(res, errorStatus(view.code), { ok: false, error: view });
      }
    },
  }), `persistent-memory: GET/POST ${CHAT_PATH}`);

  ctx.effect(() => webServer.register({
    kind: 'exact',
    path: SECRETS_PATH,
    handler: async (req, res) => {
      if (rejected(req, res)) return;
      if (req.method === 'GET') {
        const [secrets, pending] = await Promise.all([
          listSecretMetadata(),
          store.listSecretRequests({ onlyPending: true }),
        ]);
        sendJson(res, 200, { ok: true, secrets, pending });
        return;
      }
      if (req.method !== 'POST') {
        res.statusCode = 405;
        res.setHeader('allow', 'GET, POST');
        res.end();
        return;
      }
      const read = await readJsonBody(req);
      if (!read.ok) {
        sendJson(res, read.status, { ok: false, error: { code: read.code, message: 'Body must be JSON.' } });
        return;
      }
      try {
        const body = read.value;
        if (body?.action === 'save') {
          const saved = await saveSecretValue(body);
          await store.addMessage({
            role: 'system',
            text: `Secret "${saved.label}" saved securely on the Host.`,
            kind: 'secret_saved',
            meta: { key: saved.key, label: saved.label },
          });
          const [secrets, pending] = await Promise.all([
            listSecretMetadata(),
            store.listSecretRequests({ onlyPending: true }),
          ]);
          sendJson(res, 200, { ok: true, secret: saved, secrets, pending });
          return;
        }
        if (body?.action === 'request') {
          const reqEntry = await store.requestSecret(body);
          await store.addMessage({
            role: 'assistant',
            text: body.reason || `Please enter "${reqEntry.label}" securely below.`,
            kind: 'secret_request',
            meta: reqEntry,
          });
          sendJson(res, 200, { ok: true, request: reqEntry, pending: await store.listSecretRequests({ onlyPending: true }) });
          return;
        }
        if (body?.action === 'dismiss') {
          await store.resolveSecretRequest(body.key, 'dismissed');
          sendJson(res, 200, { ok: true, pending: await store.listSecretRequests({ onlyPending: true }) });
          return;
        }
        if (body?.action === 'delete') {
          const deleted = await deleteSecretValue(body.key);
          sendJson(res, 200, { ...deleted, secrets: await listSecretMetadata() });
          return;
        }
        throw new MemoryStoreError('bad_request', 'action must be save, request, dismiss, or delete.');
      } catch (error) {
        const view = errorView(error);
        sendJson(res, errorStatus(view.code), { ok: false, error: view });
      }
    },
  }), `persistent-memory: GET/POST ${SECRETS_PATH}`);

  // Agent tools
  ctx.effect(() => ctx.tools.register({
    name: 'memory_recall',
    description: 'Recall persistent bot persona, relevant long-term memories (preferences, facts, context, instructions), '
      + 'and recent conversation summaries. Returns a compact promptContext string plus structured entries.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Optional search query to prioritize relevant memories.' },
        category: { type: 'string', enum: CATEGORIES },
        tag: { type: 'string' },
        limit: { type: 'number' },
      },
      additionalProperties: false,
    },
    output: { schema: { type: 'string' }, render: (_a, v) => [{ type: 'text', text: v }] },
    isConcurrencySafe: () => true,
    async execute(args = {}) {
      const [soul, soulMarkdown, persona, memories, summaries, promptContext] = await Promise.all([
        store.getSoul(),
        store.renderSoulMarkdown(),
        store.getPersona(),
        store.recall({
          query: args.query || '',
          category: args.category || '',
          tag: args.tag || '',
          limit: args.limit || 12,
          touch: true,
        }),
        store.listSummaries({ limit: 5 }),
        store.buildPromptContext({ query: args.query || '' }),
      ]);
      return JSON.stringify({ ok: true, soul, soulMarkdown, persona, memories, summaries, promptContext });
    },
  }), 'persistent-memory: memory_recall tool');

  ctx.effect(() => ctx.tools.register({
    name: 'memory_remember',
    description: 'Save or update a persistent long-term memory across conversations (preference, fact, context, or instruction). '
      + 'Deduplicates by category + normalized content or optional key.',
    parameters: {
      type: 'object',
      properties: {
        content: { type: 'string' },
        category: { type: 'string', enum: CATEGORIES },
        tags: { type: 'array', items: { type: 'string' } },
        importance: { type: 'number', description: '1 (low) to 5 (critical).' },
        pinned: { type: 'boolean' },
        key: { type: 'string', description: 'Optional stable key for upserting updates.' },
        expiresAt: { type: 'string', description: 'Optional ISO-8601 expiration timestamp.' },
      },
      required: ['content'],
      additionalProperties: false,
    },
    output: { schema: { type: 'string' }, render: (_a, v) => [{ type: 'text', text: v }] },
    isConcurrencySafe: () => false,
    async execute(args) {
      const result = await store.remember(args);
      return JSON.stringify({ ok: true, ...result });
    },
  }), 'persistent-memory: memory_remember tool');

  ctx.effect(() => ctx.tools.register({
    name: 'memory_forget',
    description: 'Delete a persistent memory by exact id or matching search query.',
    parameters: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        query: { type: 'string' },
      },
      additionalProperties: false,
    },
    output: { schema: { type: 'string' }, render: (_a, v) => [{ type: 'text', text: v }] },
    isConcurrencySafe: () => false,
    async execute(args) {
      const result = await store.forget(args);
      return JSON.stringify({ ok: true, ...result });
    },
  }), 'persistent-memory: memory_forget tool');

  ctx.effect(() => ctx.tools.register({
    name: 'memory_soul',
    description: 'Read or update the bot Soul (SOUL.md): identity, voice, core values, boundaries, and freeform markdown.',
    parameters: {
      type: 'object',
      properties: {
        identity: { type: 'string' },
        voice: { type: 'string' },
        values: { type: 'array', items: { type: 'string' } },
        boundaries: { type: 'array', items: { type: 'string' } },
        markdown: { type: 'string', description: 'Optional full SOUL.md override.' },
      },
      additionalProperties: false,
    },
    output: { schema: { type: 'string' }, render: (_a, v) => [{ type: 'text', text: v }] },
    isConcurrencySafe: () => false,
    async execute(args = {}) {
      const hasUpdate = Object.keys(args).length > 0;
      const soul = hasUpdate ? await store.updateSoul(args) : await store.getSoul();
      const markdown = await store.renderSoulMarkdown();
      return JSON.stringify({ ok: true, soul, markdown });
    },
  }), 'persistent-memory: memory_soul tool');

  ctx.effect(() => ctx.tools.register({
    name: 'memory_persona',
    description: 'Read or update the persistent bot persona (name, tone, language, custom instructions).',
    parameters: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        tone: { type: 'string' },
        language: { type: 'string' },
        instructions: { type: 'string' },
      },
      additionalProperties: false,
    },
    output: { schema: { type: 'string' }, render: (_a, v) => [{ type: 'text', text: v }] },
    isConcurrencySafe: () => false,
    async execute(args = {}) {
      const hasUpdate = Object.keys(args).length > 0;
      const persona = hasUpdate ? await store.updatePersona(args) : await store.getPersona();
      return JSON.stringify({ ok: true, persona });
    },
  }), 'persistent-memory: memory_persona tool');

  ctx.effect(() => ctx.tools.register({
    name: 'memory_summarize',
    description: 'Save a concise episodic summary of the current conversation so the bot remembers context in future sessions.',
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        summary: { type: 'string' },
        tags: { type: 'array', items: { type: 'string' } },
        conversationId: { type: 'string' },
      },
      required: ['summary'],
      additionalProperties: false,
    },
    output: { schema: { type: 'string' }, render: (_a, v) => [{ type: 'text', text: v }] },
    isConcurrencySafe: () => false,
    async execute(args) {
      const entry = await store.addSummary(args);
      return JSON.stringify({ ok: true, summary: entry });
    },
  }), 'persistent-memory: memory_summarize tool');

  ctx.effect(() => ctx.tools.register({
    name: 'bot_chat_history',
    description: 'Read recent messages from the persistent Bot chat panel.',
    parameters: {
      type: 'object',
      properties: {
        limit: { type: 'number', description: 'Max number of recent messages to return (default 30).' },
      },
      additionalProperties: false,
    },
    output: { schema: { type: 'string' }, render: (_a, v) => [{ type: 'text', text: v }] },
    isConcurrencySafe: () => true,
    async execute(args = {}) {
      const messages = await store.listMessages({ limit: args.limit || 30 });
      return JSON.stringify({ ok: true, count: messages.length, messages });
    },
  }), 'persistent-memory: bot_chat_history tool');

  ctx.effect(() => ctx.tools.register({
    name: 'bot_request_secret',
    description: 'Display an inline secure credential/secret/password input card inside the Bot persistent chat '
      + 'so the user can save a secret safely into the Host credentials store without pasting it in plain text.',
    parameters: {
      type: 'object',
      properties: {
        key: { type: 'string', description: 'Credential key name, e.g. OPENAI_API_KEY or X_BEARER_TOKEN.' },
        label: { type: 'string', description: 'Human-readable label shown on the card.' },
        reason: { type: 'string', description: 'Short explanation of why this secret is needed.' },
      },
      required: ['key'],
      additionalProperties: false,
    },
    output: { schema: { type: 'string' }, render: (_a, v) => [{ type: 'text', text: v }] },
    isConcurrencySafe: () => false,
    async execute(args) {
      const reqEntry = await store.requestSecret(args);
      await store.addMessage({
        role: 'assistant',
        text: args.reason || `Please enter "${reqEntry.label}" in the secure card below.`,
        kind: 'secret_request',
        meta: reqEntry,
      });
      return JSON.stringify({ ok: true, request: reqEntry });
    },
  }), 'persistent-memory: bot_request_secret tool');

  ctx.effect(() => ctx.tools.register({
    name: 'bot_has_secret',
    description: 'Check whether a named secret is saved in the Host credentials store. Never returns the secret value.',
    parameters: {
      type: 'object',
      properties: {
        key: { type: 'string' },
      },
      required: ['key'],
      additionalProperties: false,
    },
    output: { schema: { type: 'string' }, render: (_a, v) => [{ type: 'text', text: v }] },
    isConcurrencySafe: () => true,
    async execute(args) {
      const cleanKey = validSecretKey(args.key);
      const list = await listSecretMetadata();
      const found = list.find((s) => s.key === cleanKey) ?? null;
      return JSON.stringify({ ok: true, exists: found !== null, secret: found });
    },
  }), 'persistent-memory: bot_has_secret tool');
}
