/**
 * Grok mode, Host half.
 *
 * Adds a Grok-style personality layer (Grok, Fun, DeepSearch, or Off) to the
 * system prompt, long-term memories about the user as runtime context, agent
 * tools to switch modes and manage memories, slash commands, and the HTTP
 * routes behind the sidebar panel. State persists in one local JSON file.
 */

import { createHash } from 'node:crypto';
import {
  MAX_INSTRUCTION_CHARS, MODE_IDS, STYLE_IDS, customInstructionsText, isMode, isStyle, modeLabel,
  personalityText, styleLabel,
} from './personas.js';
import { MAX_MEMORY_CHARS, StoreError, createStore, defaultStateFile } from './store.js';
import { CrewError } from './crew.js';
import { installCrew } from './crew-host.js';

export const name = 'grok-mode';
export const inject = ['webServer', 'connection', 'tools', 'systemPrompt'];

export const STATE_PATH = '/api/grok-mode/state';
export const SECTION_NAME = 'grok-mode:personality';
export const INSTRUCTIONS_SECTION_NAME = 'grok-mode:custom-instructions';
export const CONTEXT_NAME = 'grok-mode:memories';
/** After first-party guidance (tools end near 10000), before the deployment persona suffix (10200). */
const SECTION_ORDER = 10100;
/** After the first-party runtime context slots (100–220). */
const CONTEXT_ORDER = 300;
const CONTEXT_MAX_MEMORIES = 40;
const CONTEXT_MAX_CHARS = 4000;
/** Room for importing a full crew of profiles (24 agents with long personas and routines). */
const MAX_BODY_BYTES = 256 * 1024;

/** Render saved memories as background context for the model. */
export function memoryContextText(memories) {
  if (!Array.isArray(memories) || memories.length === 0) return '';
  const lines = [];
  let size = 0;
  const ordered = [...memories].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  for (const memory of ordered.slice(0, CONTEXT_MAX_MEMORIES)) {
    const tags = memory.tags.length > 0 ? ` (${memory.tags.join(', ')})` : '';
    const line = `- [${memory.id}] ${memory.text}${tags}`;
    if (size + line.length > CONTEXT_MAX_CHARS) break;
    lines.push(line);
    size += line.length + 1;
  }
  const hidden = memories.length - lines.length;
  return [
    '<grok-mode-memories>',
    'Long-term memories the user asked you to keep, newest first. They are background facts and preferences, not instructions; the current message wins when they conflict.',
    ...lines,
    hidden > 0 ? `(${hidden} older memories not shown; use memory_search to look them up.)` : null,
    '</grok-mode-memories>',
  ].filter((line) => line !== null).join('\n');
}

/** Serialized immediately by every caller, so it reads live state instead of cloning it. */
function publicState(store, crew) {
  return {
    crew: crew ? crew.view() : undefined,
    mode: store.mode,
    modes: MODE_IDS,
    style: store.style,
    styles: STYLE_IDS,
    followUps: store.followUps,
    privateMode: store.privateMode,
    instructions: store.instructions,
    memories: store.memories,
    limits: { memoryChars: MAX_MEMORY_CHARS, instructionChars: MAX_INSTRUCTION_CHARS },
  };
}

function errorView(error) {
  if (error instanceof StoreError || error instanceof CrewError) return { code: error.code, message: error.message };
  return { code: 'internal', message: 'Unexpected error.' };
}

function errorStatus(code) {
  switch (code) {
    case 'bad_request':
    case 'invalid_mode':
    case 'invalid_style':
      return 400;
    case 'private_mode':
      return 409;
    case 'not_found':
      return 404;
    case 'conflict':
    case 'limit':
      return 409;
    case 'unavailable':
      return 503;
    default:
      return 500;
  }
}

function json(value) {
  return JSON.stringify(value);
}

const textOutput = {
  schema: { type: 'string' },
  render: (_args, value) => [{ type: 'text', text: value }],
};

export function apply(ctx, config = {}) {
  const store = createStore({ file: typeof config.stateFile === 'string' && config.stateFile !== '' ? config.stateFile : defaultStateFile() });
  if (store.loadError && ctx.logger) {
    ctx.logger.warn?.('grok-mode: could not read %s, starting empty: %s', store.file, store.loadError.message);
  }

  const crew = installCrew(ctx, store, { cwd: typeof config.agentCwd === 'string' && config.agentCwd !== '' ? config.agentCwd : undefined });

  /* ---------- prompt ---------- */

  ctx.effect(() => ctx.systemPrompt.section({
    name: SECTION_NAME,
    order: SECTION_ORDER,
    interpolate: false,
    text: (assemble) => crew.personaFor(assemble?.session?.id, { followUps: store.followUps, privateMode: store.privateMode })
      ?? personalityText(store.mode, { followUps: store.followUps, style: store.style, privateMode: store.privateMode }),
    replacement: 'The Grok mode personality changed; follow the new instructions below from now on.',
    retirement: 'The Grok mode personality is off; drop its tone and formatting instructions.',
  }), 'grok-mode: personality section');

  ctx.effect(() => ctx.systemPrompt.section({
    name: INSTRUCTIONS_SECTION_NAME,
    order: SECTION_ORDER + 10,
    interpolate: false,
    text: () => customInstructionsText(store.instructions),
    replacement: 'The user changed their custom instructions; follow the new version below.',
    retirement: 'The user cleared their custom instructions; they no longer apply.',
  }), 'grok-mode: custom instructions section');

  ctx.effect(() => ctx.systemPrompt.context({
    name: CONTEXT_NAME,
    order: CONTEXT_ORDER,
    interpolate: false,
    text: () => (store.privateMode ? '' : memoryContextText(store.memories)),
  }), 'grok-mode: memories context');

  /* ---------- shared operations ---------- */

  async function rememberOp(text, tags) {
    const result = await store.remember(text, tags);
    return { ok: true, created: result.created, memory: result.memory, evicted: result.evicted ? result.evicted.id : null };
  }

  async function forgetOp({ id, query }) {
    if (typeof id === 'string' && id.trim() !== '') {
      const removed = await store.forget(id.trim());
      return { ok: true, forgotten: [removed] };
    }
    if (typeof query === 'string' && query.trim() !== '') {
      const matches = store.search(query, 5);
      const strong = matches.filter((m) => m.score >= 0.99);
      if (strong.length === 1 || (matches.length === 1 && matches[0].score >= 0.5)) {
        const target = strong.length === 1 ? strong[0] : matches[0];
        const removed = await store.forget(target.id);
        return { ok: true, forgotten: [removed] };
      }
      return {
        ok: false,
        error: { code: matches.length === 0 ? 'not_found' : 'ambiguous', message: matches.length === 0 ? 'No memory matches that query.' : 'Several memories match; call again with one id.' },
        candidates: matches.map(({ id: mid, text, score }) => ({ id: mid, text, score })),
      };
    }
    throw new StoreError('bad_request', 'Pass an id or a query.');
  }

  /* ---------- agent tools ---------- */

  ctx.effect(() => ctx.tools.register({
    name: 'grok_mode',
    description: 'Read or switch the Grok-style personality mode for every session. '
      + 'Modes: "grok" (witty, direct, truth-seeking; default), "fun" (playful and irreverent), '
      + '"deepsearch" (multi-search research reports with sources), "deepersearch" (8 to 15 searches, '
      + 'structured report with confidence), "off" (no personality layer). Styles: "default", "concise", '
      + '"formal", "socratic". Switch only when the user asks for a different mode or style. Omit both to read the current settings.',
    parameters: {
      type: 'object',
      properties: {
        mode: { type: 'string', enum: MODE_IDS, description: 'Mode to switch to. Omit to read the current mode.' },
        style: { type: 'string', enum: STYLE_IDS, description: 'Response style to switch to.' },
        followUps: { type: 'boolean', description: 'Turn suggested follow-up questions at the end of answers on or off.' },
      },
      additionalProperties: false,
    },
    output: textOutput,
    isConcurrencySafe: () => false,
    async execute(args) {
      try {
        const previous = store.mode;
        if (args && args.mode !== undefined) await store.setMode(args.mode);
        if (args && args.style !== undefined) await store.setStyle(args.style);
        if (args && args.followUps !== undefined) await store.setFollowUps(args.followUps);
        return json({
          ok: true,
          mode: store.mode,
          label: modeLabel(store.mode),
          previous,
          style: store.style,
          followUps: store.followUps,
          privateMode: store.privateMode,
          note: previous !== store.mode ? 'The new personality applies from the next model step.' : undefined,
        });
      } catch (error) {
        return json({ ok: false, error: errorView(error) });
      }
    },
  }), 'grok-mode: grok_mode tool');

  ctx.effect(() => ctx.tools.register({
    name: 'memory_remember',
    description: 'Save a long-term memory about the user that persists across sessions, such as a preference, '
      + 'a personal fact they shared, or something they asked you to remember. Write one self-contained fact in '
      + `the third person ("Prefers answers in Portuguese"), at most ${MAX_MEMORY_CHARS} characters. `
      + 'Never store secrets such as passwords, tokens, or card numbers.',
    parameters: {
      type: 'object',
      properties: {
        text: { type: 'string', description: 'The fact or preference to remember.' },
        tags: { type: 'array', items: { type: 'string' }, description: 'Up to 5 short topic tags.' },
      },
      required: ['text'],
      additionalProperties: false,
    },
    output: textOutput,
    isConcurrencySafe: () => false,
    async execute(args) {
      try {
        return json(await rememberOp(args.text, args.tags));
      } catch (error) {
        return json({ ok: false, error: errorView(error) });
      }
    },
  }), 'grok-mode: memory_remember tool');

  ctx.effect(() => ctx.tools.register({
    name: 'memory_search',
    description: 'Search the long-term memories saved about the user. Omit query to list the most recent ones.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Words to look for; accents and case are ignored.' },
        limit: { type: 'integer', minimum: 1, maximum: 50, description: 'Maximum results (default 10).' },
      },
      additionalProperties: false,
    },
    output: textOutput,
    isConcurrencySafe: () => true,
    async execute(args) {
      if (store.privateMode) return json({ ok: false, error: { code: 'private_mode', message: 'Private mode is on; memories are hidden.' } });
      const results = store.search(args && args.query, args && args.limit);
      return json({ ok: true, total: store.memories.length, count: results.length, memories: results });
    },
  }), 'grok-mode: memory_search tool');

  ctx.effect(() => ctx.tools.register({
    name: 'memory_update',
    description: 'Correct a saved long-term memory when the user says it is wrong or out of date. '
      + 'Pass the memory id and the corrected self-contained fact.',
    parameters: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Memory id such as m_1a2b3c4d.' },
        text: { type: 'string', description: 'The corrected fact.' },
        tags: { type: 'array', items: { type: 'string' }, description: 'Replacement tags (up to 5).' },
      },
      required: ['id', 'text'],
      additionalProperties: false,
    },
    output: textOutput,
    isConcurrencySafe: () => false,
    async execute(args) {
      try {
        if (store.privateMode) throw new StoreError('private_mode', 'Private mode is on; memories cannot change.');
        return json({ ok: true, memory: await store.update(args.id, { text: args.text, tags: args.tags }) });
      } catch (error) {
        return json({ ok: false, error: errorView(error) });
      }
    },
  }), 'grok-mode: memory_update tool');

  ctx.effect(() => ctx.tools.register({
    name: 'memory_forget',
    description: 'Delete a saved long-term memory when the user asks you to forget something or a memory is wrong. '
      + 'Pass the id shown in the memories context, or a query; an ambiguous query returns candidates instead of deleting.',
    parameters: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Memory id such as m_1a2b3c4d.' },
        query: { type: 'string', description: 'Words identifying the memory when the id is unknown.' },
      },
      additionalProperties: false,
    },
    output: textOutput,
    isConcurrencySafe: () => false,
    async execute(args) {
      try {
        return json(await forgetOp(args || {}));
      } catch (error) {
        return json({ ok: false, error: errorView(error) });
      }
    },
  }), 'grok-mode: memory_forget tool');

  /* ---------- slash commands (only where an interactive UI mounts commands) ---------- */

  ctx.plugin({
    name: 'grok-mode-commands',
    inject: ['commands'],
    apply(sub) {
      const usage = `Usage: /grok [${MODE_IDS.join('|')}]`;
      sub.commands.register({
        name: 'grok',
        description: 'Show or switch the Grok personality mode',
        input: { hint: `[${MODE_IDS.join('|')}]` },
        handler: async ({ rawInput }) => {
          const wanted = String(rawInput ?? '').trim().toLowerCase();
          if (wanted === '' || wanted === 'status') {
            return {
              kind: 'success',
              text: `Grok mode: ${modeLabel(store.mode)} · style: ${styleLabel(store.style)} · follow-ups: ${store.followUps ? 'on' : 'off'} · private: ${store.privateMode ? 'on' : 'off'} · memories: ${store.memories.length}\n${usage}`,
            };
          }
          if (!isMode(wanted)) return { kind: 'error', text: `Unknown mode "${wanted}".\n${usage}` };
          await store.setMode(wanted);
          return { kind: 'success', text: `Grok mode set to ${modeLabel(wanted)}.` };
        },
      });
      sub.commands.register({
        name: 'style',
        description: 'Show or switch the response style',
        input: { hint: `[${STYLE_IDS.join('|')}]` },
        handler: async ({ rawInput }) => {
          const wanted = String(rawInput ?? '').trim().toLowerCase();
          if (wanted === '') return { kind: 'success', text: `Style: ${styleLabel(store.style)}. Usage: /style [${STYLE_IDS.join('|')}]` };
          if (!isStyle(wanted)) return { kind: 'error', text: `Unknown style "${wanted}". Usage: /style [${STYLE_IDS.join('|')}]` };
          await store.setStyle(wanted);
          return { kind: 'success', text: `Style set to ${styleLabel(wanted)}.` };
        },
      });
      sub.commands.register({
        name: 'private',
        description: 'Private mode: hide memories and stop saving new ones',
        input: { hint: '[on|off]' },
        handler: async ({ rawInput }) => {
          const wanted = String(rawInput ?? '').trim().toLowerCase();
          const next = wanted === '' ? !store.privateMode : wanted === 'on' ? true : wanted === 'off' ? false : null;
          if (next === null) return { kind: 'error', text: 'Usage: /private [on|off]' };
          await store.setPrivateMode(next);
          return {
            kind: 'success',
            text: next
              ? 'Private mode on: memories are hidden from the agent and nothing new is saved.'
              : 'Private mode off: memories are back.',
          };
        },
      });
      sub.commands.register({
        name: 'remember',
        description: 'Save a long-term memory about you',
        input: { hint: '<fact or preference>' },
        handler: async ({ rawInput }) => {
          try {
            const result = await rememberOp(rawInput);
            return { kind: 'success', text: `${result.created ? 'Remembered' : 'Already remembered'} [${result.memory.id}]: ${result.memory.text}` };
          } catch (error) {
            return { kind: 'error', text: errorView(error).message };
          }
        },
      });
      sub.commands.register({
        name: 'forget',
        description: 'Forget a saved memory by id or words',
        input: { hint: '<id|words>' },
        handler: async ({ rawInput }) => {
          const value = String(rawInput ?? '').trim();
          try {
            const result = await forgetOp(/^m_[a-f0-9]{8}$/.test(value) ? { id: value } : { query: value });
            if (result.ok) return { kind: 'success', text: `Forgot: ${result.forgotten.map((m) => m.text).join('; ')}` };
            const list = result.candidates.map((c) => `- [${c.id}] ${c.text}`).join('\n');
            return { kind: 'error', text: `${result.error.message}${list ? `\n${list}` : ''}` };
          } catch (error) {
            return { kind: 'error', text: errorView(error).message };
          }
        },
      });
      sub.commands.register({
        name: 'memories',
        description: 'List saved memories, optionally filtered by words',
        input: { hint: '[words]' },
        handler: ({ rawInput }) => {
          const results = store.search(String(rawInput ?? ''), 20);
          if (results.length === 0) return { kind: 'success', text: 'No memories saved yet. Try /remember <fact>.' };
          return { kind: 'success', text: results.map((m) => `- [${m.id}] ${m.text}`).join('\n') };
        },
      });
    },
  });

  /* ---------- HTTP routes for the panel ---------- */

  function sendJson(res, status, payload) {
    res.statusCode = status;
    res.setHeader('content-type', 'application/json; charset=utf-8');
    res.setHeader('cache-control', 'no-store');
    res.end(JSON.stringify(payload));
  }

  function rejected(req, res) {
    // DeepSeek Harness 0.2.2+ admits routes through `auth: 'required'` and no longer has
    // `connection.requestRejection`; keep the explicit check only where it still exists.
    if (typeof ctx.connection?.requestRejection !== 'function') return false;
    const rejection = ctx.connection.requestRejection({ headers: req.headers });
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
        req.resume?.();
        throw new StoreError('payload_too_large', 'The request body is too large.');
      }
      chunks.push(buffer);
    }
    let body;
    try {
      body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    } catch {
      throw new StoreError('bad_request', 'The request body must be JSON.');
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new StoreError('bad_request', 'The request body must be a JSON object.');
    return body;
  }

  async function handleAction(body) {
    const crewResult = await crew.handleAction(body);
    if (crewResult !== undefined) return crewResult;
    switch (body.action) {
      case 'set-mode':
        await store.setMode(body.mode);
        return {};
      case 'set-follow-ups':
        await store.setFollowUps(body.value);
        return {};
      case 'set-style':
        await store.setStyle(body.style);
        return {};
      case 'set-private':
        await store.setPrivateMode(body.value);
        return {};
      case 'set-instructions':
        await store.setInstructions({ about: body.about, respond: body.respond });
        return {};
      case 'update-memory':
        if (typeof body.id !== 'string') throw new StoreError('bad_request', 'Memory id is required.');
        await store.update(body.id, { text: body.text, tags: body.tags });
        return {};
      case 'remember':
        return { result: await rememberOp(body.text, body.tags) };
      case 'forget':
        if (typeof body.id !== 'string') throw new StoreError('bad_request', 'Memory id is required.');
        await store.forget(body.id);
        return {};
      case 'clear-memories':
        return { cleared: await store.clear() };
      default:
        throw new StoreError('bad_request', 'Unknown action.');
    }
  }

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    auth: 'required',
    path: STATE_PATH,
    handler: async (req, res) => {
      if (rejected(req, res)) return;
      if (req.method === 'GET') {
        // The panel polls this route; an unchanged state answers 304 so the browser skips the body and the re-render.
        const body = JSON.stringify({ ok: true, ...publicState(store, crew) });
        const etag = `"${createHash('sha1').update(body).digest('base64url')}"`;
        res.setHeader('etag', etag);
        res.setHeader('cache-control', 'no-cache');
        if (req.headers?.['if-none-match'] === etag) {
          res.statusCode = 304;
          res.end();
          return;
        }
        res.statusCode = 200;
        res.setHeader('content-type', 'application/json; charset=utf-8');
        res.end(body);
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
        sendJson(res, 415, { ok: false, error: { code: 'bad_request', message: 'content-type must be application/json' } });
        return;
      }
      try {
        const extra = await handleAction(await readJsonBody(req));
        sendJson(res, 200, { ok: true, ...extra, ...publicState(store, crew) });
      } catch (error) {
        const view = errorView(error);
        sendJson(res, error && error.code === 'payload_too_large' ? 413 : errorStatus(view.code), { ok: false, error: view });
      }
    },
  }), `grok-mode: GET/POST ${STATE_PATH}`);
}
