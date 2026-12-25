/**
 * MCP Connect, Host half: from "something I copied" to a connected MCP server.
 *
 * `drafts` reads what the user pasted, picked, or imported; `servers` connects
 * it through the harness's own MCP manager, so the tools reach every agent.
 */

import { randomUUID } from 'node:crypto';
import { CATALOG } from './catalog.js';
import { detectServer, isInsecure } from './detect.js';
import { createDraft, describeTarget, fillTokens, mapTemplate, omitEmpty, revealed, token, withoutScheme } from './draft.js';
import { McpConnectError } from './errors.js';
import { createHostKit, pluginDataFile } from './host-kit.js';
import { parseText, suggestName } from './parse.js';
import { browseRegistry, readRegistry, searchRegistry } from './registry.js';
import { createServers } from './servers.js';
import { scanApps } from './sources.js';

export const name = 'mcp-connect';
export const inject = ['webServer', 'connection', 'credentials', 'mcpManager'];

/** Drafts hold pasted secrets, so they live in memory and not for long. */
const DRAFT_TTL_MS = 30 * 60 * 1000;
const MAX_DRAFTS = 200;

export function apply(ctx, config = {}) {
  const drafts = new Map();
  const servers = createServers({
    manager: ctx.mcpManager,
    credentials: ctx.credentials,
    file: typeof config.stateFile === 'string' && config.stateFile !== '' ? config.stateFile : pluginDataFile(name, 'servers.json'),
    logger: ctx.logger,
  });
  const kit = createHostKit(ctx, {
    plugin: name,
    knownErrors: [McpConnectError],
    statuses: { not_found: 404, draft_expired: 410, name_taken: 409, unauthorized: 422, timeout: 502, network: 502, server_error: 502, not_mcp: 502, registry_unavailable: 502 },
    maxBodyBytes: 256 * 1024,
  });

  function draftView(id) {
    const { name: suggested, title, template, fields } = drafts.get(id);
    return {
      id,
      name: suggested,
      title,
      transport: template.transport,
      target: describeTarget(template),
      insecure: template.transport !== 'stdio' && isInsecure(template.url),
      fields: fields.map((field) => ({
        key: field.key,
        label: field.label,
        secret: field.secret,
        required: field.required,
        hint: field.hint,
        hasValue: field.value !== '',
        ...(field.secret ? { revealed: revealed(template, field) } : { value: field.value }),
      })),
    };
  }

  function openDraft(entry, { title, catalogId } = {}) {
    const now = Date.now();
    for (const [id, draft] of drafts) if (draft.expires < now || drafts.size >= MAX_DRAFTS) drafts.delete(id);
    const id = randomUUID();
    const suggested = servers.freeName(suggestName(entry));
    const { template, fields } = createDraft(entry);
    drafts.set(id, { template, fields: fields.map((field) => ({ ...field, hint: entry.hints?.[field.label] })), name: suggested, title: title ?? entry.name ?? suggested, catalogId, expires: now + DRAFT_TTL_MS });
    return draftView(id);
  }

  /** Drafts of every entry that can be read, and the names of the others. */
  function openAll(entries) {
    const opened = [];
    const skipped = [];
    let failure;
    for (const entry of entries) {
      try {
        opened.push(openDraft(entry));
      } catch (error) {
        if (!(error instanceof McpConnectError)) throw error;
        failure ??= error;
        skipped.push(suggestName(entry));
      }
    }
    return { drafts: opened, skipped, failure };
  }

  function parse(text) {
    const { drafts: opened, skipped, failure } = openAll(parseText(text));
    if (opened.length === 0) throw failure;
    return { ok: true, drafts: opened, skipped };
  }

  async function scan() {
    const apps = await scanApps(config.scan);
    return apps.map(({ app, file, unreadable, entries = [] }) => {
      if (unreadable) return { app, file, unreadable, drafts: [], skipped: [] };
      const { drafts: opened, skipped } = openAll(entries);
      return { app, drafts: opened, skipped };
    });
  }

  /** Connect a draft; answers `{ draft }` instead of `{ server }` when the server turns out to need a token. */
  async function connect({ draftId, name: requested, values = {}, allowCommand }) {
    const draft = drafts.get(draftId);
    if (!draft || draft.expires < Date.now()) throw new McpConnectError('draft_expired', 'This form expired. Paste the configuration again.');
    const serverName = String(requested ?? draft.name).trim();
    servers.assertFree(serverName);

    const filled = new Map(draft.fields.map((field) => {
      const typed = typeof values?.[field.key] === 'string' ? values[field.key].trim() : '';
      return [field.key, { ...field, value: withoutScheme(draft.template, token(field.key), typed || field.value) }];
    }));
    const missing = [...filled.values()].filter((field) => field.required && field.value === '');
    if (missing.length > 0) throw new McpConnectError('missing_values', `Fill in: ${missing.map((field) => field.label).join(', ')}.`);
    if ([...filled.values()].some((field) => /[\r\n]/.test(field.value) || (!field.secret && field.value.includes('${')))) {
      throw new McpConnectError('invalid_value', 'A value has a line break or a ${…} expression.');
    }
    const remote = draft.template.transport !== 'stdio';
    // An optional value left empty has no secret to store.
    const literal = (key) => (filled.get(key).secret && filled.get(key).value !== '' ? undefined : filled.get(key).value);
    // The user never wrote these optional values, and an empty one could replace the server's default.
    const kept = draft.catalogId ? omitEmpty(draft.template, (key) => filled.get(key).value === '') : draft.template;
    let template = mapTemplate(kept, (text) => fillTokens(text, literal));

    if (remote) {
      const valueOf = (key) => filled.get(key).value;
      const address = fillTokens(template.url, (key) => encodeURIComponent(valueOf(key)));
      const { headers } = mapTemplate(template, (text) => fillTokens(text, valueOf));
      const { url, auth } = await detectServer(address, headers);
      if (auth === 'rejected') throw new McpConnectError('unauthorized', 'The server refused the token.');
      if (auth === 'token') {
        draft.template = { ...draft.template, headers: { ...draft.template.headers, Authorization: `Bearer ${token('AUTHORIZATION')}` } };
        draft.fields = [...draft.fields, { key: 'AUTHORIZATION', label: 'Authorization', secret: true, required: true, value: '' }];
        return { ok: true, draft: draftView(draftId) };
      }
      // Keep the credential tokens of an address that did not change.
      template = { ...template, ...(url === new URL(address).href ? {} : { url: hideSecrets(url, filled) }), ...(auth === 'oauth' ? { oauth: true } : {}) };
    } else if (allowCommand !== true) {
      throw new McpConnectError('confirm_command', 'Confirm the command before it runs on this computer.');
    }

    const server = await servers.add({
      name: serverName,
      title: draft.title === draft.name ? serverName : draft.title,
      catalogId: draft.catalogId,
      template,
      secrets: [...filled.values()].filter((field) => field.secret && field.value !== ''),
    });
    drafts.delete(draftId);
    return { ok: true, server };
  }

  function hideSecrets(url, filled) {
    let out = url;
    for (const { key, secret, value } of filled.values()) {
      if (!secret || value === '') continue;
      // A redirect may spell the value differently from the way it was sent.
      for (const form of new Set([encodeURIComponent(value), encodeURI(value), value])) out = out.replaceAll(form, token(key));
    }
    return out;
  }

  const changes = {
    connect,
    enable: async (body) => ({ ok: true, server: await servers.setEnabled(body.name, body.enabled === true) }),
    update: async (body) => ({ ok: true, server: await servers.update(body.name, body.values ?? {}) }),
    reconnect: async (body) => ({ ok: true, server: await servers.reconnect(body.name) }),
    signin: async (body) => ({ ok: true, server: await servers.signIn(body.name) }),
    remove: async (body) => {
      await servers.remove(body.name);
      return { ok: true };
    },
  };
  const readers = {
    parse: ({ text }) => parse(text),
    catalog: ({ id }) => {
      const item = CATALOG.find((candidate) => candidate.id === id);
      if (!item) throw new McpConnectError('not_found', 'This server is not in the catalog.');
      return { ok: true, drafts: [openDraft(item.entry, { title: item.name, catalogId: id })] };
    },
    browse: async ({ query, cursor }) => ({ ok: true, ...await browseRegistry({ query, cursor }) }),
    search: async ({ query }) => ({ ok: true, results: await searchRegistry(query) }),
    async registry({ registry, id, version }) {
      const { entry, title } = await readRegistry(registry, id, version);
      return { ok: true, drafts: [openDraft(entry, { title, catalogId: `registry:${id}` })] };
    },
    scan: async () => ({ ok: true, apps: await scan() }),
  };
  const dispatch = (actions) => ({ body }) => {
    if (!Object.hasOwn(actions, body.action)) throw new McpConnectError('bad_request', `action must be ${Object.keys(actions).join(', ')}.`);
    return actions[body.action](body);
  };

  kit.route('/api/mcp-connect/servers', {
    GET: () => ({ ok: true, unreadable: servers.unreadable(), servers: servers.list(), catalog: CATALOG.map(({ id, name: title, auth }) => ({ id, name: title, auth })) }),
    POST: dispatch(changes),
  });
  kit.route('/api/mcp-connect/drafts', { POST: dispatch(readers) });

  servers.startAll();
}
