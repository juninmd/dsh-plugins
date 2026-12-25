/**
 * The connected servers: one JSON file with what they are, the credential store
 * with their secrets, and one registration each in the harness's MCP manager,
 * which owns the connection and gives the tools to every agent.
 */

import { describeTarget, fillTokens, mapTemplate, token, withoutScheme } from './draft.js';
import { isInsecure } from './detect.js';
import { McpConnectError } from './errors.js';
import { openStateFile } from './host-kit.js';

const NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$/;
const TOKEN_FIELD = 'AUTHORIZATION';

/** Names that differ only in case, `-`, or `_` would share credentials. */
const slug = (name) => name.toLowerCase().replaceAll('_', '-');
const refOf = (name, key) => `MCP_CONNECT_${slug(name).replaceAll('-', '_').toUpperCase()}__${key}`;
/** An address needs its secret percent-encoded and a header needs it as is, so each use has its own reference. */
const inUrl = (key) => `${key}__URL`;
const oauthKey = (name) => `mcp-client/connect-${slug(name)}`;

function parseServers({ version, servers }) {
  if (version !== 1 || !Array.isArray(servers)) throw new Error('unknown format');
  for (const { name, fields, template } of servers) {
    const isWhole = typeof name === 'string' && Array.isArray(fields) && fields.every((field) => typeof field?.key === 'string')
      && (template.transport === 'stdio' ? typeof template.command === 'string' : typeof template.url === 'string' && typeof template.headers === 'object');
    if (!isWhole) throw new Error('a server is incomplete');
    describeTarget(template);
  }
  return servers;
}

/** Why a connection fails, as a code the panel can explain. */
export function explainFailure(message = '') {
  const reasons = [
    [/ENOENT/, 'command_missing'],
    [/ENOTFOUND|EAI_AGAIN/, 'network', 'dns'],
    [/ECONNREFUSED/, 'network', 'refused'],
    [/certificate|CERT_/i, 'network', 'certificate'],
    [/\b401\b|Unauthorized/i, 'unauthorized'],
    [/\b403\b|Forbidden/i, 'forbidden'],
    [/MCP_TIMEOUT|timed? ?out/i, 'timeout'],
    [/closed/i, 'process_closed'],
  ];
  const [, code, reason] = reasons.find(([pattern]) => pattern.test(message)) ?? [null, 'connection_failed'];
  return { code, ...(reason ? { reason } : {}), message };
}

const STATES = {
  'waiting-authorization': 'needs_signin',
  'waiting-credentials': 'needs_values',
  connecting: 'connecting',
  connected: 'connected',
  reconnecting: 'retrying',
};

export function createServers({ manager, credentials, file, logger }) {
  const live = new Map(); // name -> disposer of its registration
  const loadErrors = new Map();
  let queue = Promise.resolve();
  const stored = openStateFile(file, { plugin: 'mcp-connect', parse: parseServers, logger });
  let servers = stored.value ?? [];

  /** Changes run one at a time, so two requests cannot take the same name or lose a write. */
  function exclusive(change) {
    const run = queue.then(change);
    queue = run.catch(() => {});
    return run;
  }

  function save(next) {
    stored.write({ version: 1, servers: next });
    servers = next;
  }

  function find(name) {
    const server = servers.find((item) => item.name === name);
    if (!server) throw new McpConnectError('not_found', `There is no server "${name}".`);
    return server;
  }

  function stop(name) {
    live.get(name)?.();
    live.delete(name);
    loadErrors.delete(name);
  }

  function start(server) {
    stop(server.name);
    if (!server.enabled) return;
    const { oauth, ...template } = server.template;
    live.set(server.name, manager.register(server.name, {
      ...template,
      ...(oauth ? { oauth: { credentialKey: oauthKey(server.name) } } : {}),
    }));
  }

  /** One server that cannot start must not take the others with it; its card says why. */
  function tryStart(server) {
    try {
      start(server);
    } catch (error) {
      loadErrors.set(server.name, error.message);
      logger?.warn?.('mcp-connect: %s did not start: %s', server.name, error.message);
    }
  }

  const startAll = () => servers.forEach(tryStart);

  /** Store one secret under every reference the template uses for it. */
  async function setSecret({ name, template }, key, value) {
    const used = JSON.stringify(template);
    if (used.includes(token(refOf(name, key)))) await credentials.set(refOf(name, key), value);
    if (used.includes(token(refOf(name, inUrl(key))))) await credentials.set(refOf(name, inUrl(key)), encodeURIComponent(value));
  }

  async function dropSecrets({ name, fields }) {
    for (const { key } of fields) {
      await credentials.unset(refOf(name, key));
      await credentials.unset(refOf(name, inUrl(key)));
    }
  }

  function isTaken(name) {
    return [...servers, ...manager.list()].some((item) => slug(item.name) === slug(name));
  }

  function freeName(name) {
    let free = name;
    for (let n = 2; isTaken(free); n += 1) free = `${name.slice(0, 29)}-${n}`;
    return free;
  }

  async function dropGrant(name) {
    if (live.has(name)) {
      await manager.signOut(name).catch((error) => logger?.warn?.('mcp-connect: sign-out of %s: %s', name, error.message));
    }
    const key = oauthKey(name);
    // The harness keeps its client registrations beside the grant, as `<key>-client-<sha256>`.
    const own = (stored) => stored === key || (stored.startsWith(`${key}-client-`) && /^[0-9a-f]{64}$/.test(stored.slice(key.length + 8)));
    for (const entry of await credentials.listRecords()) {
      if (own(String(entry.key))) await credentials.deleteRecord(entry.key);
    }
  }

  function assertFree(name) {
    if (typeof name !== 'string' || !NAME_PATTERN.test(name)) throw new McpConnectError('invalid_name', 'Use up to 32 letters, digits, "-", or "_".');
    if (isTaken(name)) throw new McpConnectError('name_taken', `"${name}" is already in use.`);
  }

  /** Store the secrets, write the file, and connect; a refusal leaves nothing behind. */
  const add = ({ name, title, catalogId, template, secrets }) => exclusive(async () => {
    assertFree(name);
    const server = {
      name,
      title,
      ...(catalogId ? { catalogId } : {}),
      enabled: true,
      fields: secrets.map(({ key, label }) => ({ key, label })),
      template: {
        ...mapTemplate(template, (text) => fillTokens(text, (key) => token(refOf(name, key)))),
        ...(template.url ? { url: fillTokens(template.url, (key) => token(refOf(name, inUrl(key)))) } : {}),
      },
    };
    const previous = servers;
    try {
      for (const { key, value } of secrets) await setSecret(server, key, value);
      save([...servers, server]);
      start(server);
    } catch (error) {
      stop(name);
      await dropSecrets(server).catch((failure) => logger?.warn?.('mcp-connect: credentials of %s were left behind: %s', name, failure.message));
      if (servers !== previous) save(previous);
      throw error;
    }
    return view(server);
  });

  const setEnabled = (name, enabled) => exclusive(() => {
    const next = { ...find(name), enabled };
    save(servers.map((item) => (item.name === name ? next : item)));
    tryStart(next);
    return view(next);
  });

  /** Replace saved secrets; a token for a remote server that has none also replaces its OAuth sign-in. */
  const update = (name, values) => exclusive(async () => {
    let server = find(name);
    const entries = Object.entries(values).map(([key, value]) => [key, String(value ?? '').trim()]).filter(([, value]) => value !== '');
    const known = view(server).fields.map((field) => field.key);
    if (entries.length === 0 || entries.some(([key]) => !known.includes(key))) throw new McpConnectError('missing_values', 'Fill in the value to change.');
    const isNewToken = !server.fields.some((field) => field.key === TOKEN_FIELD) && entries.some(([key]) => key === TOKEN_FIELD);
    if (isNewToken && server.template.oauth) await dropGrant(name);
    if (isNewToken) {
      const { oauth: _oauth, ...template } = server.template;
      server = {
        ...server,
        fields: [...server.fields, { key: TOKEN_FIELD, label: 'Authorization' }],
        template: { ...template, headers: { ...template.headers, Authorization: `Bearer ${token(refOf(name, TOKEN_FIELD))}` } },
      };
    }
    for (const [key, value] of entries) {
      await setSecret(server, key, withoutScheme(server.template, token(refOf(name, key)), value));
    }
    if (isNewToken) {
      save(servers.map((item) => (item.name === name ? server : item)));
      tryStart(server);
    } else if (live.has(name)) {
      await manager.restart(name);
    }
    return view(server);
  });

  const remove = (name) => exclusive(async () => {
    const server = find(name);
    if (server.template.oauth) await dropGrant(name);
    stop(name);
    // The list goes last: while the server is in it, a failed removal can be tried again.
    await dropSecrets(server);
    save(servers.filter((item) => item !== server));
  });

  const reconnect = (name) => exclusive(async () => {
    const server = find(name);
    if (live.has(name)) await manager.restart(name);
    else start(server);
    return view(server);
  });

  /** Begin the browser sign-in and wait briefly for its address. */
  async function signIn(name, { attempts = 40, delayMs = 100 } = {}) {
    if (!find(name).template.oauth || !live.has(name)) throw new McpConnectError('no_signin', 'This server does not use a browser sign-in.');
    await manager.startAuthorization(name);
    for (let i = 0; i < attempts; i += 1) {
      const attempt = manager.list().find((item) => item.name === name)?.authorization;
      if (attempt?.phase !== 'starting') break;
      await new Promise((resolve) => { setTimeout(resolve, delayMs); });
    }
    return view(find(name));
  }

  function view(server, managed = manager.list()) {
    const { template } = server;
    const { status, authorization } = managed.find((item) => item.name === server.name) ?? {};
    const failure = loadErrors.get(server.name) ?? status?.lastError ?? status?.result?.cleanupError;
    const state = !server.enabled ? 'disabled' : !live.has(server.name) ? 'failed' : STATES[status?.state] ?? (status?.state === 'disabled' || !status ? 'connecting' : 'failed');
    const fields = server.fields.map((field) => ({ ...field, saved: true }));
    if (template.transport !== 'stdio' && !Object.keys(template.headers).some((name) => name.toLowerCase() === 'authorization')) {
      fields.push({ key: TOKEN_FIELD, label: 'Authorization', saved: false });
    }
    return {
      name: server.name,
      title: server.title,
      catalogId: server.catalogId,
      enabled: server.enabled,
      transport: template.transport,
      target: describeTarget(template),
      insecure: template.transport !== 'stdio' && isInsecure(template.url),
      state,
      toolCount: state === 'connected' ? status.toolCount : undefined,
      error: ['failed', 'retrying', 'needs_values'].includes(state) ? explainFailure(failure) : undefined,
      oauth: Boolean(template.oauth),
      signIn: state === 'needs_signin' && authorization
        ? { phase: authorization.phase, url: authorization.authorizationUrl, failed: authorization.phase === 'failed' }
        : undefined,
      fields,
    };
  }

  const list = () => {
    const managed = manager.list();
    return servers.map((server) => view(server, managed)).sort((a, b) => a.title.localeCompare(b.title));
  };

  return { unreadable: () => stored.unreadable, startAll, list, add, assertFree, freeName, setEnabled, update, remove, reconnect, signIn };
}
