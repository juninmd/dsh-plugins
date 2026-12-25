/**
 * The installed plugins: one JSON file with where each came from, a folder with
 * its files, a folder with its own data, and its running parts while it is on.
 */

import { randomUUID } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, renameSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { AgentPluginError } from './errors.js';
import { inside } from './files.js';
import { openStateFile } from './host-kit.js';
import { findPackages, loadPackage } from './package.js';
import { cloneRepository, isSameSource, nameOfSource, parseSource } from './sources.js';

/** A review shows what a plugin runs, so it cannot be approved hours later. */
const REVIEW_TTL_MS = 30 * 60 * 1000;

function parseRecords({ version, plugins }) {
  const isRecord = (item) => typeof item?.name === 'string' && typeof (item.source?.kind === 'folder' ? item.source.folder : item.source?.url) === 'string';
  if (version !== 1 || !Array.isArray(plugins) || !plugins.every(isRecord)) throw new Error('unknown format');
  return plugins;
}

const remove = (path) => rmSync(path, { recursive: true, force: true });
export const runsCommands = ({ hooks, servers }) => hooks.length > 0 || servers.some(({ type }) => type === 'stdio');

/**
 * @param options.locate - where a plugin picked from a list is now.
 * @param options.onChange - called after the set of running plugins changed, with the plugin that stopped and the one that started.
 */
export function createLibrary({ file, subprocess, logger, locate, onChange }) {
  const home = dirname(file);
  const folders = { packages: join(home, 'packages'), data: join(home, 'plugin-data'), staging: join(home, 'staging') };
  const reviews = new Map();
  /** name -> the loaded package, or the error that kept it from loading. */
  const loaded = new Map();
  const stored = openStateFile(file, { plugin: 'agent-plugins', parse: parseRecords, logger });
  let records = stored.value ?? [];
  let queue = Promise.resolve();
  // Reviews live in memory, so whatever an earlier run downloaded for one is garbage.
  remove(folders.staging);

  /** Changes run one at a time, so two requests cannot install the same name or lose a write. */
  function exclusive(change) {
    const run = queue.then(change);
    queue = run.catch(() => {});
    return run;
  }

  function save(next) {
    stored.write({ version: 1, plugins: next });
    records = next;
  }

  const replace = (record) => save(records.map((item) => (item.name === record.name ? record : item)));
  const dataOf = (name) => join(folders.data, name);
  const folderOf = ({ name, source }) => (source.kind === 'folder' ? source.folder : join(folders.packages, name));

  function find(name) {
    const record = records.find((item) => item.name === name);
    if (!record) throw new AgentPluginError('not_found', `There is no plugin "${name}".`);
    return record;
  }

  /** Load, start, or stop a plugin so that it matches its record; one broken plugin never stops the others. */
  function refresh(name) {
    const before = loaded.get(name)?.running;
    const record = records.find((item) => item.name === name);
    let after;
    if (!record) loaded.delete(name);
    else {
      try {
        const folder = folderOf(record);
        // An update that was cut short left the previous version aside.
        if (record.source.kind === 'git' && !existsSync(folder) && existsSync(`${folder}~old`)) renameSync(`${folder}~old`, folder);
        const plugin = loadPackage(folder, dataOf(name), name);
        if (plugin.name !== name) throw new AgentPluginError('renamed', `The folder now holds the plugin "${plugin.name}".`);
        after = record.enabled ? plugin : undefined;
        loaded.set(name, { plugin, running: after });
      } catch (error) {
        loaded.set(name, { error });
        logger?.warn?.('agent-plugins: %s did not load: %s', name, error.message);
      }
    }
    onChange(before, after);
  }

  function dropReview(id) {
    const review = reviews.get(id);
    reviews.delete(id);
    if (review?.staging) remove(review.staging);
  }

  /** Read a source without running anything; the result waits for `install`. */
  async function review(source, { only } = {}) {
    for (const [id, { expires }] of reviews) if (expires < Date.now()) dropReview(id);
    const id = randomUUID();
    const staging = source.kind === 'git' ? join(folders.staging, id) : undefined;
    try {
      let base = source.folder;
      let commit;
      if (staging) {
        mkdirSync(folders.staging, { recursive: true, mode: 0o700 });
        commit = await cloneRepository(subprocess, source, staging);
        base = staging;
      }
      if (source.path) {
        try {
          base = inside(base, source.path);
        } catch {
          throw new AgentPluginError('folder_missing', `The repository has no folder ${source.path}.`);
        }
      }
      const { paths, hasOtherFormat } = findPackages(base);
      if (paths.length === 0) {
        throw hasOtherFormat
          ? new AgentPluginError('other_format', 'Only a plugin in a format this cannot read, or a list of plugins kept elsewhere, was found here.')
          : new AgentPluginError('no_plugin', 'No plugin was found here.');
      }
      // An installed plugin is looked for where it was, also when the list no longer offers it as new.
      const places = only && !paths.includes('.') ? ['.', ...paths] : paths;
      const found = places.map((path) => {
        const folder = join(base, path);
        const { kind, url, ref, market } = source;
        const origin = kind === 'folder' ? { kind, folder } : { kind, url, ...(ref ? { ref } : {}), path: join(source.path ?? '.', path), commit, ...(market ? { market } : {}) };
        try {
          const plugin = loadPackage(folder, join(folders.data, 'review'), nameOfSource(origin));
          return { path, folder, origin, plugin };
        } catch (error) {
          if (!(error instanceof AgentPluginError)) throw error;
          return { path, folder, origin, error };
        }
      }).filter(({ plugin }) => !only || plugin?.name === only);
      if (found.length === 0) throw new AgentPluginError('renamed', `The source no longer has the plugin "${only}".`);
      reviews.set(id, { staging, found, expires: Date.now() + REVIEW_TTL_MS });
      return { id, found };
    } catch (error) {
      if (staging) remove(staging);
      throw error;
    }
  }

  function install({ reviewId, path, allowCommands }) {
    const pending = reviews.get(reviewId);
    if (!pending || pending.expires < Date.now()) throw new AgentPluginError('review_expired', 'This review expired. Add the plugin again.');
    const item = pending.found.find((candidate) => candidate.path === path);
    if (!item?.plugin) throw new AgentPluginError('not_found', 'This review does not have that plugin.');
    const { plugin, origin } = item;
    const { name } = plugin;
    const previous = records.find((record) => record.name === name);
    if (previous && !isSameSource(previous.source, origin)) throw new AgentPluginError('name_taken', `Another plugin called "${name}" is installed.`);
    // The list that could not be read may have a plugin of this name, whose files and data are still here.
    if (!previous && stored.unreadable && (existsSync(join(folders.packages, name)) || existsSync(dataOf(name)))) {
      throw new AgentPluginError('name_kept', `Files of a plugin called "${name}" are still here. Repair the list of plugins, or delete the damaged one.`);
    }
    if (runsCommands(plugin) && allowCommands !== true) throw new AgentPluginError('confirm_commands', 'Confirm the commands before they run on this computer.');

    const record = { name, source: origin, enabled: previous?.enabled ?? true };
    const target = folderOf(record);
    // A plugin name cannot have a "~", so these never meet another plugin.
    const old = `${target}~old`;
    const incoming = `${target}~new`;
    let isSetAside = false;
    if (origin.kind === 'git') {
      mkdirSync(folders.packages, { recursive: true, mode: 0o700 });
      // Copied, not moved: the other plugins of the same review stay available.
      remove(incoming);
      cpSync(item.folder, incoming, { recursive: true, verbatimSymlinks: true, filter: (from) => from !== join(item.folder, '.git') });
    }
    try {
      if (origin.kind === 'git') {
        if (existsSync(target)) {
          remove(old);
          renameSync(target, old);
          isSetAside = true;
        }
        renameSync(incoming, target);
      }
      save(previous ? records.map((entry) => (entry === previous ? record : entry)) : [...records, record]);
    } catch (error) {
      if (origin.kind === 'git') {
        remove(incoming);
        if (isSetAside) {
          remove(target);
          renameSync(old, target);
        }
      }
      throw error;
    }
    if (origin.kind === 'git') remove(old);
    refresh(name);
    return name;
  }

  return {
    start: () => records.forEach(({ name }) => refresh(name)),
    records: () => records,
    unreadable: () => stored.unreadable,
    entry: (name) => loaded.get(name) ?? {},
    running: () => records.flatMap(({ name }) => loaded.get(name)?.running ?? []),
    inspect: (text) => review(parseSource(text)),
    inspectListed: async (market) => review(await locate(market)),
    discard: dropReview,
    install: (request) => exclusive(() => install(request)),
    setEnabled: (name, enabled) => exclusive(() => {
      replace({ ...find(name), enabled });
      refresh(name);
    }),
    /** A folder is read again in place; a repository answers a review, or nothing when it did not change. */
    async update(name) {
      const { source } = find(name);
      if (source.kind === 'folder') return exclusive(() => refresh(name));
      const { commit, ...rest } = source;
      const next = await review(source.market ? await locate(source.market) : rest, { only: name });
      if (next.found[0].origin.commit !== commit || loaded.get(name)?.error) return next;
      dropReview(next.id);
      return undefined;
    },
    remove: (name) => exclusive(() => {
      const record = find(name);
      save(records.filter((item) => item !== record));
      refresh(name);
      if (record.source.kind === 'git') for (const suffix of ['', '~old', '~new']) remove(`${folderOf(record)}${suffix}`);
      remove(dataOf(name));
    }),
  };
}
