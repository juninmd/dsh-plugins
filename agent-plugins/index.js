/**
 * Agent Plugins, Host half: installs packages of the open Agent Plugins format
 * (https://agent-plugins.org) and gives their skills, MCP servers, and hooks to
 * the harness's own skill registry, MCP manager, and agent loop.
 */

import { dirname, join } from 'node:path';
import { createServers, provideSkills } from './components.js';
import { AgentPluginError } from './errors.js';
import { connectHooks } from './hooks.js';
import { createHostKit, pluginDataFile } from './host-kit.js';
import { createLibrary, runsCommands } from './library.js';
import { createMarketplace } from './marketplace.js';

export const name = 'agent-plugins';
export const inject = ['webServer', 'connection', 'agents', 'skills', 'mcpManager', 'subprocess', 'credentials'];

export function apply(ctx, config = {}) {
  const servers = createServers(ctx);
  /** plugin -> the last failure of each of its hooks, until that hook works again. */
  const hookFailures = new WeakMap();
  let announceSkills = () => {};
  const file = typeof config.stateFile === 'string' && config.stateFile !== '' ? config.stateFile : pluginDataFile(name, 'plugins.json');
  const marketplace = createMarketplace({ file: join(dirname(file), 'marketplaces.json'), logger: ctx.logger });
  const library = createLibrary({
    file,
    subprocess: ctx.subprocess,
    logger: ctx.logger,
    locate: marketplace.locate,
    onChange(before, after) {
      if (before) servers.stop(before);
      if (after) servers.start(after);
      announceSkills();
    },
  });
  announceSkills = provideSkills(ctx, library.running);

  connectHooks(ctx, {
    timeoutMs: config.hookTimeoutMs,
    handlersOf: (event) => library.running().flatMap((plugin) => plugin.hooks.filter((hook) => hook.event === event).map((hook) => ({ ...hook, plugin }))),
    report({ plugin, event, command }, detail) {
      if (!hookFailures.has(plugin)) hookFailures.set(plugin, new Map());
      const failures = hookFailures.get(plugin);
      const key = `${event} ${command}`;
      if (detail === undefined) failures.delete(key);
      else {
        failures.set(key, { code: 'hook_failed', name: key, detail });
        ctx.logger?.warn?.('agent-plugins: %s hook of %s failed: %s', event, plugin.name, detail);
      }
    },
  });

  /** Invisible characters can make a command look like another one. */
  const visible = (text) => text.replace(/[\p{Cc}\p{Cf}\p{Co}\p{Zl}\p{Zp}]/gu, (char) => `\\u{${char.codePointAt(0).toString(16)}}`);
  const addressOf = ({ url, headers = {} }) => visible([url, ...Object.entries(headers).map(([key, value]) => `${key}: ${value}`)].join(' · '));

  /** What will run, with the folders of the package named as its author wrote them. */
  function commandLine(plugin, { command, args = [], env = {}, cwd = plugin.root }) {
    const quote = (part) => (/^[\w./:@%+=,-]+$/.test(part) ? part : JSON.stringify(part));
    const words = [...Object.entries(env).map(([key, value]) => `${quote(key)}=${quote(value)}`), quote(command), ...args.map(quote)];
    return visible([...(cwd === plugin.root ? [] : ['cd', quote(cwd), '&&']), ...words].join(' ')
      .replaceAll(plugin.root, '${PLUGIN_ROOT}').replaceAll(plugin.data, '${PLUGIN_DATA}'));
  }

  function describe(plugin) {
    return {
      name: plugin.name,
      title: plugin.title,
      version: plugin.version,
      description: plugin.description,
      author: plugin.author,
      app: plugin.app,
      runsCommands: runsCommands(plugin),
      skills: plugin.skills.map(({ name: skill, description }) => ({ name: skill, description })),
      servers: plugin.servers.map((server) => ({ name: server.key, type: server.type, target: server.type === 'stdio' ? commandLine(plugin, server) : addressOf(server), ...servers.view(plugin, server) })),
      hooks: plugin.hooks.map((hook) => ({ event: hook.event, target: commandLine(plugin, hook) })),
      problems: [...plugin.problems, ...(hookFailures.get(plugin)?.values() ?? [])],
    };
  }

  const describeError = ({ code, message }) => ({ code: code ?? 'internal_error', message });
  const sourceText = ({ kind, folder, url, path }) => (kind === 'folder' ? folder : `${url.replace(/^https:\/\//, '')}${path && path !== '.' ? ` · ${path}` : ''}`);

  function viewOf({ name: plugin, source, enabled }) {
    const { plugin: loaded, error } = library.entry(plugin);
    return {
      ...(loaded ? describe(loaded) : { name: plugin, title: plugin, skills: [], servers: [], hooks: [], problems: [] }),
      enabled,
      source: sourceText(source),
      isLinked: source.kind === 'folder',
      commit: source.commit?.slice(0, 7),
      ...(error ? { error: describeError(error) } : {}),
    };
  }

  function viewReview({ id, found }) {
    return {
      id,
      packages: found.map(({ path, origin, plugin, error }) => {
        if (error) return { path, title: path, source: sourceText(origin), error: describeError(error) };
        const installed = library.records().find((record) => record.name === plugin.name);
        return { path, ...describe(plugin), source: sourceText(origin), installedVersion: installed && (library.entry(plugin.name).plugin?.version ?? '') };
      }),
    };
  }

  const actions = {
    inspect: async ({ source, market }) => ({ review: viewReview(await (market ? library.inspectListed(market) : library.inspect(source))) }),
    discard: ({ reviewId }) => library.discard(reviewId),
    install: (body) => library.install(body).then(() => undefined),
    enable: ({ name: plugin, enabled }) => library.setEnabled(plugin, enabled === true),
    async update({ name: plugin }) {
      const review = await library.update(plugin);
      return review ? { review: viewReview(review) } : { upToDate: true };
    },
    async remove({ name: plugin }) {
      try {
        await library.remove(plugin);
      } finally {
        if (!library.records().some((record) => record.name === plugin)) await servers.forgetSignIns(plugin);
      }
    },
    reconnect: ({ name: plugin, server }) => servers.reconnect(plugin, server),
    signin({ name: plugin, server }) {
      const { running } = library.entry(plugin);
      if (!running) throw new AgentPluginError('not_found', `The plugin "${plugin}" is not running.`);
      return servers.signIn(running, server);
    },
  };

  const list = () => library.records().map(viewOf).sort((a, b) => a.title.localeCompare(b.title));

  /** The panel tells an installed plugin by its `source`, written the same way here and in its own list. */
  const viewEntry = ({ list: from, name: plugin, title, description, author, category, source }) => ({ market: { list: from, plugin }, title, description, author, category, source: sourceText(source) });

  const marketActions = {
    async browse(request) {
      const { entries, ...page } = await marketplace.browse(request);
      return { ...page, entries: entries.map(viewEntry) };
    },
    add: async ({ repository }) => ({ list: await marketplace.add(repository) }),
    remove: ({ list: id }) => marketplace.remove(id),
  };

  const kit = createHostKit(ctx, {
    plugin: name,
    knownErrors: [AgentPluginError],
    statuses: { not_found: 404, review_expired: 410, name_taken: 409, name_kept: 409, timeout: 504, repository_unavailable: 502, clone_failed: 502, marketplace_unavailable: 502 },
  });
  kit.route('/api/agent-plugins/packages', {
    GET: () => ({ ok: true, unreadable: library.unreadable(), plugins: list() }),
    async POST({ body }) {
      if (!Object.hasOwn(actions, body.action)) throw new AgentPluginError('bad_request', `action must be ${Object.keys(actions).join(', ')}.`);
      const result = await actions[body.action](body);
      return { ok: true, ...result, unreadable: library.unreadable(), plugins: list() };
    },
  });
  kit.route('/api/agent-plugins/marketplace', {
    async POST({ body }) {
      if (!Object.hasOwn(marketActions, body.action)) throw new AgentPluginError('bad_request', `action must be ${Object.keys(marketActions).join(', ')}.`);
      return { ok: true, ...await marketActions[body.action](body), unreadable: marketplace.unreadable() };
    },
  });

  library.start();
}
