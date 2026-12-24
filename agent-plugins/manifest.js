/**
 * Reads the three JSON files of the Agent Plugins format (https://agent-plugins.org/specification):
 * `plugin.json`, `mcp.json`, and `hooks.json`. Each reader keeps the failure
 * boundary the specification sets: a bad manifest rejects the plugin, a bad
 * component file disables that component, and a bad entry skips only itself.
 */

import { validateHeaderName, validateHeaderValue } from 'node:http';
import { isIP } from 'node:net';
import { AgentPluginError } from './errors.js';

/** Supported versions of the format and the files each one defines. */
const VERSIONS = { '1.0.0': ['plugin', 'mcp'], '1.1.0': ['plugin', 'mcp', 'hooks'] };
const STRING_FIELDS = ['version', 'description', 'homepage', 'repository', 'license'];
const NEW_STRING_FIELDS = ['displayName', 'privacyPolicyUrl', 'termsOfServiceUrl'];
export const HOOK_EVENTS = ['SessionStart', 'UserPromptSubmit', 'PreToolUse', 'PostToolUse', 'Stop'];

export const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isStrings = (value) => Array.isArray(value) && value.every((item) => typeof item === 'string');
const isStringMap = (value) => isObject(value) && Object.values(value).every((item) => typeof item === 'string');
const areExtensions = (value) => isObject(value) && Object.values(value).every(isObject);

/** The format version a `$schema` names for one kind of file, or undefined. */
function versionOf(schema, kind) {
  return Object.keys(VERSIONS).find((version) => VERSIONS[version].includes(kind) && schema === `https://agent-plugins.org/schemas/${version}/${kind}.schema.json`);
}

export function parseObject(text, file) {
  let value;
  try {
    value = JSON.parse(text);
  } catch (error) {
    throw new AgentPluginError('invalid_file', `${file} is not valid JSON: ${error.message}`);
  }
  if (!isObject(value)) throw new AgentPluginError('invalid_file', `${file} must hold a JSON object.`);
  return value;
}

/** Whether a parsed `plugin.json` claims to be an Agent Plugin of any version. */
export function isAgentPlugin(text) {
  try {
    return /^https:\/\/agent-plugins\.org\/schemas\//.test(JSON.parse(text).$schema);
  } catch {
    return false;
  }
}

/** The name is also the plugin's folder, so it must be safe as one. */
export const isPluginName = (name) => typeof name === 'string' && /^[a-z0-9](?:[a-z0-9.-]{0,62}[a-z0-9])?$/.test(name) && !/--|\.\./.test(name);

export function parseManifest(text) {
  const manifest = parseObject(text, 'plugin.json');
  const version = versionOf(manifest.$schema, 'plugin');
  if (!version) {
    throw new AgentPluginError('unsupported_version', `plugin.json targets a version of the format this plugin does not support: ${JSON.stringify(manifest.$schema)}.`);
  }
  const invalid = (detail) => new AgentPluginError('invalid_manifest', `plugin.json: ${detail}`);
  const { name, author, keywords, extensions } = manifest;
  if (!isPluginName(name)) {
    throw invalid('"name" must have 1 to 64 lowercase letters, digits, single "-", or single ".".');
  }
  const strings = version === '1.0.0' ? STRING_FIELDS : [...STRING_FIELDS, ...NEW_STRING_FIELDS];
  for (const field of strings) {
    if (manifest[field] !== undefined && typeof manifest[field] !== 'string') throw invalid(`"${field}" must be text.`);
  }
  if (author !== undefined && (!isStringMap(author) || Object.keys(author).some((key) => !['name', 'email', 'url'].includes(key)))) {
    throw invalid('"author" accepts only "name", "email", and "url", as text.');
  }
  if (keywords !== undefined && !isStrings(keywords)) throw invalid('"keywords" must be a list of text.');
  if (extensions !== undefined && !areExtensions(extensions)) throw invalid('"extensions" must hold one object per namespace.');
  const known = ['$schema', 'name', 'author', 'keywords', 'extensions', ...strings];
  return {
    formatVersion: version,
    name,
    title: (version !== '1.0.0' && manifest.displayName?.trim()) || name,
    version: manifest.version ?? '',
    description: manifest.description ?? '',
    author: author?.name ?? '',
    unknownFields: Object.keys(manifest).filter((key) => !known.includes(key)),
  };
}

/** Top-level checks `mcp.json` and `hooks.json` share; returns the `field` object. */
function parseComponent(text, kind, field, formatVersion) {
  const file = `${kind}.json`;
  const document = parseObject(text, file);
  if (versionOf(document.$schema, kind) !== formatVersion) {
    throw new AgentPluginError('invalid_file', `${file} must target the same format version as plugin.json (${formatVersion}).`);
  }
  const extra = Object.keys(document).filter((key) => key !== '$schema' && key !== field);
  if (extra.length > 0) throw new AgentPluginError('invalid_file', `${file} has unknown fields: ${extra.join(', ')}.`);
  if (!isObject(document[field])) throw new AgentPluginError('invalid_file', `${file} needs an object in "${field}".`);
  return document[field];
}

/** `{ servers, problems }`; relative paths are still as written. */
export function parseMcp(text, formatVersion) {
  const servers = [];
  const problems = [];
  for (const [key, entry] of Object.entries(parseComponent(text, 'mcp', 'mcpServers', formatVersion))) {
    const failure = checkServer(entry, formatVersion);
    if (failure) problems.push({ code: 'server_skipped', name: key, detail: failure });
    else servers.push({ key, ...entry });
  }
  return { servers, problems };
}

const SERVER_FIELDS = {
  stdio: ['type', 'command', 'args', 'env', 'cwd'],
  'streamable-http': ['type', 'url', 'headers'],
  sse: ['type', 'url', 'headers'],
};

/** What keeps a server of either kind of package from running here, or undefined. */
export function checkServer(entry, formatVersion) {
  if (!isObject(entry) || !Object.hasOwn(SERVER_FIELDS, entry.type)) return '"type" must be "stdio", "streamable-http", or "sse".';
  const allowed = [...SERVER_FIELDS[entry.type], ...(formatVersion === '1.0.0' ? [] : ['extensions'])];
  const extra = Object.keys(entry).filter((field) => !allowed.includes(field));
  if (extra.length > 0) return `unknown fields for ${entry.type}: ${extra.join(', ')}.`;
  if (entry.extensions !== undefined && !areExtensions(entry.extensions)) return '"extensions" must hold one object per namespace.';
  const failure = entry.type === 'stdio' ? checkStdio(entry) : checkRemote(entry);
  if (failure) return failure;
  if (entry.type === 'sse') return 'the harness does not support the old HTTP+SSE transport.';
  // The harness reads `${credential:NAME}` in these texts and refuses any other `${…}`. The format says both
  // are plain text, and passing the first one on would hand a stored secret to the package.
  const texts = entry.type === 'stdio'
    ? [entry.command, ...[...(entry.args ?? []), ...Object.values(entry.env ?? {}), entry.cwd ?? ''].map((value) => expand(value, { root: '', data: '' }))]
    : [entry.url, ...Object.values(entry.headers ?? {})];
  const placeholder = texts.map((value) => /\$\{[^}]*\}/.exec(value)?.[0]).find(Boolean);
  return placeholder ? `the harness cannot pass the text ${placeholder} to a server.` : undefined;
}

function checkCommand({ command, args }) {
  if (typeof command !== 'string' || !(/^\.\/./.test(command) || /^[^\s/\\]+$/.test(command)) || command.includes('\0') || /^\.\.?$/.test(command)) {
    return '"command" must be one program name or a path that starts with "./".';
  }
  if (args !== undefined && !isStrings(args)) return '"args" must be a list of text.';
  return undefined;
}

function checkStdio(entry) {
  const { env, cwd } = entry;
  const failure = checkCommand(entry);
  if (failure) return failure;
  if (env !== undefined && !isStringMap(env)) return '"env" must map names to text.';
  const reserved = Object.keys(env ?? {}).find((name) => ['PLUGIN_ROOT', 'PLUGIN_DATA'].includes(process.platform === 'win32' ? name.toUpperCase() : name));
  if (reserved) return `"env" must not set ${reserved}.`;
  if (cwd !== undefined && !(typeof cwd === 'string' && /^(\.\/|\$\{PLUGIN_(ROOT|DATA)\}(\/|$))/.test(cwd))) {
    return '"cwd" must start with "./", "${PLUGIN_ROOT}", or "${PLUGIN_DATA}".';
  }
  return undefined;
}

const isLoopback = (host) => host === 'localhost' || (isIP(host) === 4 && host.startsWith('127.')) || host === '[::1]';

function checkRemote({ url, headers }) {
  const parsed = typeof url === 'string' && URL.canParse(url) ? new URL(url) : undefined;
  if (!parsed || !/^https?:\/\//i.test(url)) return '"url" must be a full http(s) address.';
  if (parsed.username || parsed.password || url.includes('#')) return '"url" must not have a user, a password, or a "#" part.';
  if (parsed.protocol === 'http:' && !isLoopback(parsed.hostname)) return '"url" must use https outside this computer.';
  if (headers === undefined) return undefined;
  if (!isStringMap(headers)) return '"headers" must map names to text.';
  const names = Object.keys(headers).map((name) => name.toLowerCase());
  if (new Set(names).size !== names.length) return '"headers" repeats a name.';
  try {
    for (const [name, value] of Object.entries(headers)) {
      validateHeaderName(name);
      validateHeaderValue(name, value);
    }
  } catch (error) {
    return error.message;
  }
  return undefined;
}

/** `{ handlers, problems }`, each handler with its event. */
export function parseHooks(text, formatVersion) {
  const handlers = [];
  const problems = [];
  const skip = (name, detail) => problems.push({ code: 'hook_skipped', name, detail });
  for (const [event, entries] of Object.entries(parseComponent(text, 'hooks', 'hooks', formatVersion))) {
    if (!HOOK_EVENTS.includes(event)) skip(event, 'the format does not define this event.');
    else if (!Array.isArray(entries) || entries.length === 0) skip(event, 'it needs a list with at least one handler.');
    else {
      for (const entry of entries) {
        const extra = isObject(entry) ? Object.keys(entry).filter((field) => !['command', 'args', 'extensions'].includes(field)) : [];
        const failure = !isObject(entry) ? 'a handler must be an object.'
          : extra.length > 0 ? `unknown fields: ${extra.join(', ')}.`
            : entry.extensions !== undefined && !areExtensions(entry.extensions) ? '"extensions" must hold one object per namespace.'
              : checkCommand(entry);
        if (failure) skip(event, failure);
        else handlers.push({ event, command: entry.command, args: entry.args ?? [] });
      }
    }
  }
  return { handlers, problems };
}

/** Replace the two placeholders of the format once; everything else stays as written. */
export function expand(text, { root, data }) {
  return text.replace(/\$\{PLUGIN_(ROOT|DATA)\}/g, (_match, name) => (name === 'ROOT' ? root : data));
}
