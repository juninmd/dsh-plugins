/** The skills and MCP servers of the plugins that are on, inside the harness's own registries. */

import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { appSkillText } from './app-formats.js';
import { AgentPluginError } from './errors.js';
import { readPackageFile } from './files.js';
import { parseFrontmatter } from './frontmatter.js';
import { processContext } from './package.js';

/** After the user's own skill folders (400 and 500) and before the ones the harness ships (600). */
const SKILL_RANK = 550;
const PROVIDER = 'agent-plugins';

/** @param running - `() => plugins` that are on. Answers a function that announces a change. */
export function provideSkills(ctx, running) {
  let invalidate = () => {};
  const summary = (plugin, skill) => ({
    name: skill.name,
    description: skill.description,
    invocation: skill.invocation,
    source: 'custom',
    provider: PROVIDER,
    path: join(plugin.root, skill.file),
    resourceBase: { kind: 'directory', path: skill.folder },
  });
  ctx.skills.registerProvider((control) => {
    invalidate = control.invalidate;
    return {
      name: PROVIDER,
      list: async () => running().flatMap((plugin) => plugin.skills.map((skill) => ({
        ...summary(plugin, skill), rank: SKILL_RANK, locator: { plugin: plugin.name, skill: skill.name },
      }))),
      async get({ locator }) {
        const plugin = running().find(({ name }) => name === locator.plugin);
        const skill = plugin?.skills.find(({ name }) => name === locator.skill);
        // Read again, so an edited skill of a linked folder counts at once.
        if (!skill) return undefined;
        const content = plugin.app ? appSkillText(plugin, skill) : parseFrontmatter(readPackageFile(plugin.root, skill.file)).body;
        return { ...summary(plugin, skill), content };
      },
    };
  });
  return () => invalidate();
}

const STATES = {
  'waiting-authorization': 'needs_signin',
  connecting: 'connecting',
  connected: 'connected',
  reconnecting: 'retrying',
};

/** How the harness words a 401 of a server it called without a sign-in. */
const UNAUTHORIZED = /\b401\b|unauthorized/i;

/** The harness allows 32 characters; a shortened or changed name keeps a hash so it stays unique. */
export function serverName(plugin, key) {
  const wanted = key === plugin || key.startsWith(`${plugin}-`) ? key : `${plugin}-${key}`;
  const clean = wanted.replace(/[^A-Za-z0-9_-]+/g, '-');
  if (clean === wanted && clean.length <= 32 && /^[A-Za-z0-9]/.test(clean)) return clean;
  return `${clean.replace(/^[^A-Za-z0-9]+/, '').slice(0, 25)}-${hash(wanted).slice(0, 6)}`;
}

const canSignIn = ({ type, headers }) => type !== 'stdio' && !Object.keys(headers ?? {}).some((name) => name.toLowerCase() === 'authorization');
const hash = (text) => createHash('sha256').update(text).digest('hex').slice(0, 12);
/** Hashed, because two different names can become the same key once cleaned. The plugin's part finds all of its grants. */
const grantPrefix = (plugin) => `mcp-client/agent-plugin-${hash(plugin)}-`;
const grantKey = (plugin, key) => `${grantPrefix(plugin)}${hash(key)}`;

export function createServers({ mcpManager: manager, credentials, logger }) {
  /** plugin name -> Map of server key to `{ name, server, stop?, hasSignIn?, error? }`. */
  const live = new Map();
  const warn = (text, name, error) => logger?.warn?.(`agent-plugins: ${text} of %s: %s`, name, error.message);

  function register(plugin, item, hasSignIn) {
    const { name, server } = item;
    item.stop?.();
    Object.assign(item, { stop: undefined, error: undefined, hasSignIn });
    try {
      item.stop = manager.register(name, server.type === 'stdio'
        ? { transport: 'stdio', command: server.program, args: server.args, cwd: server.cwd, env: { ...server.env, ...processContext(plugin, server.cwd) } }
        : { transport: 'streamable-http', url: server.url, headers: server.headers ?? {}, ...(hasSignIn ? { oauth: { credentialKey: grantKey(plugin.name, server.key) } } : {}) });
    } catch (error) {
      item.error = error.message;
      warn('start', name, error);
    }
  }

  /**
   * The harness never calls a server that has sign-in configured and no grant,
   * so only one the user already signed in to starts that way.
   */
  async function startRemote(plugin, item) {
    let isSignedIn = false;
    try {
      isSignedIn = (await credentials.listRecords()).some(({ key }) => String(key) === grantKey(plugin.name, item.server.key));
    } catch (error) {
      warn('reading the sign-in', item.name, error);
    }
    if (live.get(plugin.name)?.get(item.server.key) === item && !item.stop) register(plugin, item, isSignedIn);
  }

  function start(plugin) {
    live.set(plugin.name, new Map(plugin.servers.map((server) => [server.key, { name: serverName(plugin.name, server.key), server }])));
    for (const item of live.get(plugin.name).values()) {
      if (canSignIn(item.server)) void startRemote(plugin, item);
      else register(plugin, item, false);
    }
  }

  function stop(plugin) {
    for (const item of live.get(plugin.name)?.values() ?? []) item.stop?.();
    live.delete(plugin.name);
  }

  function find(plugin, key) {
    const item = live.get(plugin)?.get(key);
    if (!item?.stop) throw new AgentPluginError('not_found', `The server "${key}" is not running.`);
    return item;
  }

  return {
    start,
    stop,
    reconnect: (plugin, key) => manager.restart(find(plugin, key).name),
    async signIn(plugin, key, { attempts = 50, delayMs = 100 } = {}) {
      const item = find(plugin.name, key);
      if (!canSignIn(item.server)) throw new AgentPluginError('no_signin', 'This server does not use a browser sign-in.');
      const current = () => manager.list().find(({ name }) => name === item.name);
      async function until(isReady) {
        for (let i = 0; i < attempts; i += 1) {
          if (isReady(current())) return;
          await new Promise((resolve) => { setTimeout(resolve, delayMs); });
        }
        throw new AgentPluginError('timeout', 'The sign-in did not start in time.');
      }
      if (!item.hasSignIn) register(plugin, item, true);
      const { name } = find(plugin.name, key);
      // The harness replaces the running server in the background.
      await until((managed) => managed?.status?.state === 'waiting-authorization');
      await manager.startAuthorization(name);
      // The address of the sign-in page takes a moment to appear.
      await until((managed) => managed?.authorization?.phase !== 'starting');
    },
    /** Delete the sign-ins of a plugin, with the client registrations the harness keeps beside them. */
    async forgetSignIns(plugin) {
      for (const { key } of await credentials.listRecords()) if (String(key).startsWith(grantPrefix(plugin))) await credentials.deleteRecord(key);
    },
    view(plugin, server) {
      const { name, stop: isOn, error, hasSignIn } = live.get(plugin.name)?.get(server.key) ?? {};
      if (!name) return { state: 'disabled' };
      if (error) return { state: 'failed', detail: error };
      if (!isOn) return { state: 'connecting' };
      const { status, authorization } = manager.list().find((item) => item.name === name) ?? {};
      const wantsSignIn = canSignIn(server) && !hasSignIn && UNAUTHORIZED.test(status?.lastError ?? '');
      const state = wantsSignIn ? 'needs_signin' : status ? STATES[status.state] ?? 'failed' : 'connecting';
      return {
        state,
        ...(state === 'connected' ? { toolCount: status.toolCount } : {}),
        ...(['failed', 'retrying'].includes(state) && status.lastError ? { detail: status.lastError } : {}),
        ...(state === 'needs_signin' && authorization ? { signInUrl: authorization.authorizationUrl, signInFailed: authorization.phase === 'failed' } : {}),
      };
    },
  };
}
