/**
 * Finds servers in two public registries that speak the same API, and turns one
 * into the same kind of entry a pasted configuration gives:
 *
 * - `github`: GitHub's MCP Registry (https://github.com/mcp), the most starred first.
 * - `official`: the MCP Registry (https://registry.modelcontextprotocol.io). Anyone can publish there.
 *
 * Both say who owns a name, not what the server does, so nothing from them
 * connects before the user reviews it.
 */

import { McpConnectError } from './errors.js';
import { fetchWithDeadline } from './host-kit.js';

const REGISTRIES = {
  github: 'https://api.mcp.github.com/v0.1/servers',
  official: 'https://registry.modelcontextprotocol.io/v0.1/servers',
};
/** GitHub sends the whole page of each repository along, so a page is about 1 MB. */
const GITHUB_PAGE = 24;
const GITHUB_DETAILS = 'io.modelcontextprotocol.registry/publisher-provided';
const TIMEOUT_MS = 15_000;
const MAX_RESULTS = 30;
/** The API refuses shorter searches. */
const MIN_QUERY = 3;
const GENERIC = /^(mcp|server|mcp-server)$/i;
/** Publishers named after an account, not after a domain they own. */
const HOSTED = /^(io|com)\.github\./;
const EXACT_VERSION = /^\d[\w.+-]*$/;

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const listOf = (value) => (Array.isArray(value) ? value.filter(isObject) : []);
const textOf = (value) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '');

async function request(registry, path) {
  if (!Object.hasOwn(REGISTRIES, registry)) throw new McpConnectError('bad_request', `registry must be ${Object.keys(REGISTRIES).join(' or ')}.`);
  try {
    return await fetchWithDeadline(`${REGISTRIES[registry]}${path}`, { headers: { accept: 'application/json' } }, { ErrorClass: McpConnectError, timeoutMs: TIMEOUT_MS }, async (response) => {
      if (response.status === 404) throw new McpConnectError('not_found', 'The registry no longer has this server.');
      if (!response.ok) throw new McpConnectError('registry_unavailable', `The registry answered HTTP ${response.status}.`);
      return response.json();
    });
  } catch (error) {
    if (error.code === 'not_found' || error.code === 'registry_unavailable') throw error;
    throw new McpConnectError('registry_unavailable', error.message);
  }
}

/** Collects the values a server asks for, as `${…}` blanks that a draft turns into fields. */
function createBlanks() {
  const hints = {};
  const blank = (name, { description, isSecret, isRequired, default: preset }) => {
    const label = String(name).replace(/^-+|[${}:]/g, '').trim() || 'value';
    if (textOf(description)) hints[label] = textOf(description).slice(0, 300);
    if (isSecret === true) return `\${input:${label}${isRequired === true ? '' : ':-'}}`;
    return `\${${label}${isRequired === true && preset === undefined ? '' : `:-${preset ?? ''}`}}`;
  };
  /** A fixed value, whose `{name}` parts may be asked too, or a blank; undefined when it can be left out. */
  const valueOf = (input, name) => {
    if (typeof input.value === 'string' && input.value !== '') {
      return input.value.replace(/\{([\w.-]+)\}/g, (match, key) => (
        isObject(input.variables?.[key]) ? blank(key, { ...input.variables[key], isRequired: input.variables[key].default === undefined }) : match));
    }
    if (input.isRequired === true) return blank(name, input);
    return undefined;
  };
  return { hints, blank, valueOf };
}

/** Headers or environment: the required ones, and the optional ones that have no default of their own. */
function namedValues(inputs, { blank, valueOf }) {
  return Object.fromEntries(listOf(inputs).filter(({ name }) => typeof name === 'string' && name !== '')
    .map((input) => [input.name, valueOf(input, input.name) ?? (input.default === undefined ? blank(input.name, input) : undefined)])
    .filter(([, value]) => value !== undefined));
}

function commandArguments(inputs, { valueOf }) {
  return listOf(inputs).flatMap((input) => {
    const isNamed = typeof input.name === 'string' && input.name.startsWith('-');
    if (isNamed && input.value === undefined && (input.format === 'boolean' || input.isRequired !== true)) return input.isRequired === true ? [input.name] : [];
    const value = valueOf(input, isNamed ? input.name : input.valueHint ?? input.name ?? 'argument');
    if (value === undefined) return [];
    return isNamed ? [input.name, value] : [value];
  });
}

/** How each kind of package starts at exactly the version that was reviewed. */
const RUNNERS = {
  npm({ identifier, version }, runtime) {
    if (!/^(@[\w.-]+\/)?[\w.-]+$/.test(identifier) || !EXACT_VERSION.test(version)) return undefined;
    return { command: 'npx', args: ['-y', ...runtime.filter((arg) => !/^(-y|--yes)$/.test(arg)), `${identifier}@${version}`] };
  },
  pypi({ identifier, version }, runtime) {
    if (!/^[\w.-]+$/.test(identifier) || !EXACT_VERSION.test(version)) return undefined;
    return { command: 'uvx', args: [...runtime, `${identifier}@${version}`] };
  },
  oci({ identifier, version }, runtime, env) {
    const image = /@sha256:[0-9a-f]{64}$|:[\w.-]+$/.test(identifier) ? identifier : `${identifier}:${version}`;
    if (!/^[a-z0-9][\w./:@-]*$/.test(image) || /:(latest|undefined)?$/.test(image)) return undefined;
    // An empty `-e NAME=` would replace the default of the image, so only what must be there is passed.
    const variables = Object.entries(env).filter(([, value]) => !/:-\}$/.test(value)).flatMap(([name, value]) => ['-e', `${name}=${value}`]);
    return { command: 'docker', args: ['run', '-i', '--rm', ...runtime.filter((arg) => !/^(-i|--interactive|--rm|run)$/.test(arg)), ...variables, image], env: {} };
  },
};

/** `com.notion/mcp` and `io.github.ana/server` are known by who made them. */
function shortName(name) {
  const [publisher, own = publisher] = String(name).split('/');
  if (!GENERIC.test(own)) return own;
  return publisher.split('.')[HOSTED.test(publisher) ? 2 : 1] ?? own;
}

/** @returns `{ kind, entry }`, or undefined when nothing the server offers can run here. */
export function toEntry(server) {
  const name = shortName(server.name);
  const remote = listOf(server.remotes).find(({ type, url }) => type === 'streamable-http' && /^https:\/\/[^\s]+$/i.test(url));
  if (remote) {
    const blanks = createBlanks();
    const url = blanks.valueOf({ value: remote.url, variables: remote.variables });
    return { kind: 'remote', entry: { name, isPublic: true, url, headers: namedValues(remote.headers, blanks), hints: blanks.hints } };
  }
  for (const item of listOf(server.packages)) {
    if (item.transport?.type !== 'stdio' || !Object.hasOwn(RUNNERS, item.registryType) || typeof item.identifier !== 'string') continue;
    const blanks = createBlanks();
    const env = namedValues(item.environmentVariables, blanks);
    const run = RUNNERS[item.registryType]({ identifier: item.identifier, version: String(item.version) }, commandArguments(item.runtimeArguments, blanks), env);
    if (!run) continue;
    return { kind: item.registryType, entry: { name, isPublic: true, env, cwd: '', ...run, args: [...run.args, ...commandArguments(item.packageArguments, blanks)], hints: blanks.hints } };
  }
  return undefined;
}

/** The API answers in alphabetical order, so the closest names have to be brought up here. */
function closeness({ name }, query) {
  const [publisher, own = ''] = name.toLowerCase().split('/');
  const isDomain = !HOSTED.test(publisher);
  const bare = own.replace(/^(mcp-server|server|mcp)[-_]|[-_](mcp-server|mcp|server)$/g, '');
  // `com.notion/mcp`: the owner of the domain itself, not a site that lists the servers of others.
  if (isDomain && publisher.split('.')[1] === query) return bare === query || GENERIC.test(own) ? 5 : 4;
  if (bare === query) return isDomain ? 3 : 2;
  if (own.includes(query)) return 1;
  return isDomain && publisher.includes(query) ? 0 : -1;
}

const activeServers = (page) => listOf(page?.servers)
  .filter((item) => isObject(item.server) && typeof item.server.name === 'string' && (item._meta?.['io.modelcontextprotocol.registry/official']?.status ?? 'active') === 'active')
  .map(({ server }) => server);

function viewOf(server, { kind }) {
  const details = server._meta?.[GITHUB_DETAILS]?.github;
  const stars = details?.stargazerCount;
  return {
    id: server.name,
    version: String(server.version),
    title: textOf(server.title) || textOf(details?.displayName) || shortName(server.name),
    about: textOf(server.description).slice(0, 300),
    kind,
    ...(Number.isSafeInteger(stars) ? { stars } : {}),
  };
}

/** A page of GitHub's registry, the most starred first; without words, all of it. `next` asks for the following page. */
export async function browseRegistry({ query = '', cursor = '' } = {}) {
  const search = String(query).trim();
  if (search.length > 100) throw new McpConnectError('bad_request', 'The search is too long.');
  const page = await request('github', `?${new URLSearchParams({ limit: String(GITHUB_PAGE), version: 'latest', ...(search ? { search } : {}), ...(cursor ? { cursor: String(cursor) } : {}) })}`);
  const results = activeServers(page).flatMap((server) => {
    const found = toEntry(server);
    return found ? [viewOf(server, found)] : [];
  });
  return { results, next: textOf(page?.metadata?.nextCursor) };
}

/** Servers of the official registry whose name has the words, the closest first. */
export async function searchRegistry(text) {
  const query = String(text ?? '').trim().toLowerCase().replace(/\s+/g, '-');
  if (query.length < MIN_QUERY || query.length > 100) throw new McpConnectError('short_query', `Type at least ${MIN_QUERY} letters.`);
  // The second search finds servers called that; the first is full of publishers whose address has the word, like `io.github`.
  const pages = await Promise.all([query, `/${query}`].map((search) => request('official', `?${new URLSearchParams({ search, version: 'latest', limit: '100' })}`)));
  const servers = new Map(pages.flatMap(activeServers).map((server) => [server.name, server]));
  return [...servers.values()]
    .map((server) => ({ server, rank: closeness(server, query), found: toEntry(server) }))
    .filter(({ rank, found }) => rank >= 0 && found)
    .sort((a, b) => b.rank - a.rank || a.server.name.length - b.server.name.length || (a.server.name < b.server.name ? -1 : 1))
    .slice(0, MAX_RESULTS)
    .map(({ server, found }) => viewOf(server, found));
}

/** The entry of one server, read again so that the reviewed version is the one that connects. */
export async function readRegistry(registry, id, version) {
  if (typeof id !== 'string' || typeof version !== 'string') throw new McpConnectError('bad_request', 'id and version are required.');
  const { server } = await request(registry, `/${encodeURIComponent(id)}/versions/${encodeURIComponent(version)}`);
  const found = isObject(server) && server.name === id ? toEntry(server) : undefined;
  if (!found) throw new McpConnectError('not_found', 'The registry no longer has this server.');
  return { entry: found.entry, title: viewOf(server, found).title };
}
