/**
 * Lists of plugins kept in public GitHub repositories (`marketplace.json`):
 * the ones offered from the start and the ones the user adds.
 *
 * A list only says where a plugin is. Picking one goes through the same review
 * as a typed address, at the commit the list names when it names one.
 */

import { AgentPluginError } from './errors.js';
import { fetchWithDeadline, openStateFile } from './host-kit.js';
import { parseRepository, parseSource } from './sources.js';

/** Public lists whose plugins were tried here on 2026-12-25. The first list that has a plugin is the one that shows it. */
const BUILT_IN = [
  ['anthropics/claude-plugins-official', 'Claude Code'],
  ['cursor/plugins', 'Cursor'],
  ['openai/plugins', 'Codex'],
  ['awslabs/agent-plugins', 'AWS'],
  ['anthropics/claude-plugins-community', 'Claude Code Community'],
].map(([id, title]) => ({ id, title, isBuiltIn: true }));
const FILES = ['.claude-plugin/marketplace.json', '.cursor-plugin/marketplace.json', '.agents/plugins/marketplace.json'];
const KNOWN_FILE = { 'cursor/plugins': FILES[1], 'openai/plugins': FILES[2] };
const TIMEOUT_MS = 20_000;
const FRESH_MS = 10 * 60 * 1000;
const PAGE = 24;
const MAX_ENTRIES = 10_000;
const MAX_LISTS = 30;
/** Parts a list may declare in place of the plugin's own manifest, which is where this reads them. */
const INLINE_PARTS = ['skills', 'commands', 'agents', 'hooks', 'mcpServers', 'lspServers'];

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const textOf = (value, max = 300) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const wordsOf = (value) => (Array.isArray(value) ? value.map((item) => textOf(item, 60)).filter(Boolean) : []);
const byCase = (left, right) => left.toLowerCase() === right.toLowerCase();

/** `owner/repository` of a public GitHub address. */
function repositoryOf(input) {
  const { kind, url, ref, path } = parseSource(input);
  const { hostname, pathname } = kind === 'git' ? new URL(url) : {};
  const id = pathname?.slice(1).replace(/\.git$/, '') ?? '';
  if (hostname !== 'github.com' || ref || path || !/^[\w.-]+\/[\w.-]+$/.test(id)) throw new AgentPluginError('invalid_marketplace', 'Enter the owner/repository of a public GitHub repository.');
  return id;
}

/** A folder of a repository, from its root; undefined when it is not one. */
function folderOf(...parts) {
  if (!parts.every((part) => typeof part === 'string')) return undefined;
  const names = parts.join('/').split('/').filter((name) => name !== '' && name !== '.');
  return names.includes('..') ? undefined : names.join('/') || '.';
}

/** Where an entry points, in the form a review takes; undefined when this cannot install it. */
function sourceOf(entry, id, root) {
  const { source } = entry;
  const isHere = typeof source === 'string' || source?.source === 'local';
  if (!isHere && !['url', 'git-subdir', 'github'].includes(source?.source)) return undefined;
  if (entry.strict === false && INLINE_PARTS.some((part) => entry[part] !== undefined)) return undefined;
  const path = isHere ? folderOf(root, typeof source === 'string' ? source : source.path) : folderOf(source.path ?? '.');
  if (!path) return undefined;
  const { ref, sha } = isHere ? {} : source;
  if (sha !== undefined && !/^[0-9a-f]{40}$/.test(sha)) return undefined;
  const address = isHere ? id : source.repo ?? source.url;
  if (typeof address !== 'string' || (ref !== undefined && typeof ref !== 'string')) return undefined;
  try {
    const { kind, url, ...rest } = parseRepository(address);
    // A version or a folder belongs in its own field; one hidden in the address would be lost.
    if (rest.ref || rest.path) return undefined;
    if (ref !== undefined) parseRepository(`${id}#${encodeURIComponent(ref)}`);
    return { kind, url: url.startsWith('https://github.com/') ? url.replace(/\.git$/, '') : url, ...(ref ? { ref } : {}), path, ...(sha ? { sha } : {}) };
  } catch (error) {
    if (error instanceof AgentPluginError) return undefined;
    throw error;
  }
}

function parseList(data, id) {
  if (!isObject(data) || !Array.isArray(data.plugins)) throw new AgentPluginError('no_marketplace', 'The marketplace.json has no list of plugins.');
  const root = data.metadata?.pluginRoot ?? '.';
  const plugins = data.plugins.slice(0, MAX_ENTRIES).filter((entry) => isObject(entry) && textOf(entry.name) !== '');
  const names = new Set();
  const entries = plugins.flatMap((entry) => {
    const source = sourceOf(entry, id, root);
    // A plugin is found again by its name, so a second one with the same name could never be picked.
    if (!source || names.has(entry.name)) return [];
    names.add(entry.name);
    const { author, interface: look } = entry;
    return [{
      list: id,
      name: entry.name,
      title: textOf(entry.displayName ?? look?.displayName, 100) || textOf(entry.name, 100),
      description: textOf(entry.description ?? look?.shortDescription),
      author: textOf(typeof author === 'string' ? author : author?.name, 100),
      category: textOf(entry.category, 60).toLowerCase(),
      words: [...wordsOf(entry.tags), ...wordsOf(entry.keywords)],
      source,
    }];
  });
  return { entries, renames: isObject(data.renames) ? data.renames : {} };
}

/** How well an entry answers a search, or -1. Every word has to be somewhere. */
function closeness({ name, title, description, author, category, words }, query) {
  if (query.length === 0) return 0;
  const names = [name.toLowerCase(), title.toLowerCase()];
  const all = [...names, description, author, category, ...words].join(' ').toLowerCase();
  if (!query.every((word) => all.includes(word))) return -1;
  const whole = query.join(' ');
  if (names.some((text) => text === whole || text === whole.replaceAll(' ', '-'))) return 3;
  if (names.some((text) => text.startsWith(query[0]))) return 2;
  return names.some((text) => text.includes(query[0])) ? 1 : 0;
}

function parseAdded({ version, repositories }) {
  if (version !== 1 || !Array.isArray(repositories) || !repositories.every((id) => typeof id === 'string' && /^[\w.-]+\/[\w.-]+$/.test(id))) throw new Error('unknown format');
  return repositories;
}

export function createMarketplace({ file, logger }) {
  const stored = openStateFile(file, { plugin: 'agent-plugins', parse: parseAdded, logger });
  let added = stored.value ?? [];
  /** id -> { at, loading }: one download serves every request for ten minutes. */
  const cache = new Map();

  const lists = () => [...BUILT_IN, ...added.map((id) => ({ id, title: id, isBuiltIn: false }))];
  const save = (next) => {
    stored.write({ version: 1, repositories: next });
    added = next;
  };

  async function download(id) {
    for (const path of KNOWN_FILE[id] ? [KNOWN_FILE[id]] : FILES) {
      const data = await fetchWithDeadline(`https://raw.githubusercontent.com/${id}/HEAD/${path}`, {}, { ErrorClass: AgentPluginError, timeoutMs: TIMEOUT_MS }, async (response) => {
        if (response.status === 404) return undefined;
        if (!response.ok) throw new AgentPluginError('marketplace_unavailable', `GitHub answered HTTP ${response.status}.`);
        return JSON.parse(await response.text());
      }).catch((error) => {
        if (error.code === 'marketplace_unavailable') throw error;
        throw new AgentPluginError('marketplace_unavailable', error.message);
      });
      if (data !== undefined) return parseList(data, id);
    }
    throw new AgentPluginError('no_marketplace', `${id} is not public or has no marketplace.json.`);
  }

  function load(id) {
    const known = cache.get(id);
    if (known && Date.now() - known.at < FRESH_MS) return known.loading;
    const loading = download(id);
    cache.set(id, { at: Date.now(), loading });
    // A failure is tried again at the next request.
    loading.catch(() => { if (cache.get(id)?.loading === loading) cache.delete(id); });
    return loading;
  }

  async function browse({ list = '', category = '', query = '', offset = 0 }) {
    const known = lists();
    const wanted = list === '' ? known : known.filter(({ id }) => id === list);
    if (wanted.length === 0) throw new AgentPluginError('not_found', `There is no list "${list}".`);
    const loaded = await Promise.all(wanted.map(async ({ id }) => {
      try {
        return { id, entries: (await load(id)).entries };
      } catch (error) {
        if (!(error instanceof AgentPluginError)) throw error;
        logger?.warn?.('agent-plugins: the list %s did not load: %s', id, error.message);
        return { id, entries: [], error };
      }
    }));
    const failed = loaded.filter(({ error }) => error);
    if (failed.length === loaded.length) throw failed[0].error;
    const places = new Map();
    for (const entry of loaded.flatMap(({ entries }) => entries)) {
      const place = `${entry.source.url} ${entry.source.path}`.toLowerCase();
      if (!places.has(place)) places.set(place, entry);
    }
    const entries = [...places.values()];
    const words = String(query).toLowerCase().split(/\s+/).filter(Boolean).slice(0, 10);
    const matches = entries
      .map((entry) => ({ entry, rank: category === '' || entry.category === category ? closeness(entry, words) : -1 }))
      .filter(({ rank }) => rank >= 0)
      .sort((a, b) => b.rank - a.rank)
      .map(({ entry }) => entry);
    const start = Number.isSafeInteger(offset) && offset > 0 ? offset : 0;
    return {
      lists: known,
      failed: failed.map(({ id }) => id),
      categories: [...new Set(entries.map((entry) => entry.category).filter(Boolean))].sort(),
      total: matches.length,
      entries: matches.slice(start, start + PAGE),
    };
  }

  return {
    browse,
    unreadable: () => stored.unreadable,
    /** Where a listed plugin is now, also after its list gave it another name. It keeps the name it was picked by, so an update still knows it. */
    async locate({ list, plugin }) {
      if (!lists().some(({ id }) => id === list)) throw new AgentPluginError('not_listed', `The list ${list} is no longer here.`);
      const { entries, renames } = await load(list);
      let name = plugin;
      for (let step = 0; step < 5 && !entries.some((entry) => entry.name === name) && Object.hasOwn(renames, name); step += 1) name = renames[name];
      const entry = entries.find((item) => item.name === name);
      if (!entry) throw new AgentPluginError('not_listed', `The list ${list} no longer has "${plugin}".`);
      return { ...entry.source, market: { list, plugin } };
    },
    async add(input) {
      const id = repositoryOf(input);
      const isKnown = () => lists().some((item) => byCase(item.id, id));
      if (isKnown()) throw new AgentPluginError('list_added', `${id} is already here.`);
      if (added.length >= MAX_LISTS) throw new AgentPluginError('too_many_lists', `Up to ${MAX_LISTS} lists can be added.`);
      await load(id);
      if (!isKnown()) save([...added, id]);
      return id;
    },
    remove(id) {
      if (!added.includes(id)) throw new AgentPluginError('not_found', `There is no list "${id}" to remove.`);
      save(added.filter((item) => item !== id));
      cache.delete(id);
    },
  };
}
