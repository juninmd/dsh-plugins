/**
 * Turns whatever people copy (address, command, JSON of another app, install
 * link) into plain entries: `{ name, url, headers }` or `{ name, command, args, env, cwd }`.
 */

import { headerPair, parseCommand, splitCommand } from './command.js';
import { McpConnectError } from './errors.js';

const MAX_SERVERS = 50;
const RUNNERS = /^(npx|bunx|pnpx|uvx|pipx|node|deno|docker|python3?)\s/;

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isEntry = (value) => isObject(value) && [value.command, value.url, value.serverUrl, value.httpUrl].some((field) => typeof field === 'string');

/** Drop comments and trailing commas, which editors allow in their settings files. */
export function parseLooseJson(text) {
  const clean = text
    .replace(/("(?:\\.|[^"\\])*")|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (_match, string) => string ?? '')
    .replace(/("(?:\\.|[^"\\])*")|,(?=\s*[}\]])/g, (_match, string) => string ?? '');
  return JSON.parse(clean);
}

const strings = (value) => Object.fromEntries(Object.entries(isObject(value) ? value : {})
  .filter(([, item]) => ['string', 'number', 'boolean'].includes(typeof item))
  .map(([key, item]) => [key, String(item)]));

/** `npx mcp-remote <url>` only exists for apps without remote servers; connect to the address itself. */
function unwrapRemote(entry) {
  const at = entry.args.findIndex((arg) => /^mcp-remote(@[\w.-]+)?$/.test(arg));
  const url = at === -1 ? undefined : entry.args.slice(at + 1).find((arg) => /^https?:\/\//.test(arg));
  if (!url) return entry;
  const headers = entry.args.flatMap((arg, i) => {
    const pair = entry.args[i - 1] === '--header' ? headerPair(arg) : null;
    // These headers name variables of the `env` block next to them.
    return pair ? [[pair[0], pair[1].replace(/\$\{(\w+)\}/g, (token, name) => entry.env[name] ?? token)]] : [];
  });
  return { name: entry.name, url, headers: Object.fromEntries(headers) };
}

/** Ids of VS Code `inputs` that are not marked as passwords. */
const plainInputs = (config) => (Array.isArray(config.inputs) ? config.inputs : [])
  .filter((input) => isObject(input) && input.password !== true).map((input) => String(input.id));

function toEntry(name, value) {
  if (!isEntry(value)) return null;
  const url = value.url ?? value.serverUrl ?? value.httpUrl;
  if (typeof url === 'string') return { name, url: url.trim(), headers: strings(value.headers) };
  let command = value.command.trim();
  let args = (Array.isArray(value.args) ? value.args : []).map(String);
  if (args.length === 0 && RUNNERS.test(command)) [command, ...args] = splitCommand(command);
  return unwrapRemote({ name, command, args, env: strings(value.env), cwd: typeof value.cwd === 'string' ? value.cwd : '' });
}

/** Servers of a parsed settings file, in any of the shapes MCP apps use. */
export function entriesFromConfig(config, fallbackName) {
  if (!isObject(config)) return [];
  if (isEntry(config)) return [toEntry(typeof config.name === 'string' ? config.name : fallbackName, config)];
  const map = [config.mcpServers, config.servers, config.mcp?.servers, config].find(isObject);
  const inputs = plainInputs(config.mcp?.servers ? config.mcp : config);
  return Object.entries(map).map(([name, value]) => toEntry(name, value)).filter(Boolean).slice(0, MAX_SERVERS)
    .map((entry) => ({ ...entry, plainInputs: inputs }));
}

function parseJsonText(text, name) {
  for (const candidate of [text, `{${text.replace(/,\s*$/, '')}}`]) {
    let config;
    try {
      config = parseLooseJson(candidate);
    } catch {
      continue; // a fragment such as `"mcpServers": { … }` parses once wrapped
    }
    const entries = entriesFromConfig(config, name);
    if (entries.length === 0) throw new McpConnectError('no_servers', 'The JSON has no MCP server.');
    return entries;
  }
  throw new McpConnectError('invalid_json_text', 'The JSON is incomplete or malformed.');
}

/** Cursor install links carry the entry as base64 JSON. */
function parseInstallLink(text) {
  const params = new URL(text).searchParams;
  const config = params.get('config');
  if (!config) throw new McpConnectError('no_servers', 'The link has no MCP server.');
  return parseJsonText(Buffer.from(config, 'base64').toString('utf8'), params.get('name') ?? undefined);
}

function decodeLink(text) {
  try {
    return decodeURIComponent(text);
  } catch {
    throw new McpConnectError('no_servers', 'The link has no MCP server.');
  }
}

export function parseText(input) {
  const text = String(input ?? '')
    .replace(/^\s*```\w*\n?|\n?```\s*$/g, '')
    .replace(/^(\s*(\/\/|#)[^\n]*(\n|$))+/, '')
    .replace(/^\s*\$ /, '')
    .trim();
  if (text === '') throw new McpConnectError('empty', 'Paste an address, a command, or a JSON configuration.');
  if (/^cursor:\/\/|^https:\/\/(www\.)?cursor\.com\/\S*install-mcp\?/.test(text)) return parseInstallLink(text);
  const vscode = /^vscode(?:-insiders)?:mcp\/install\?([\s\S]+)$/.exec(text);
  if (vscode) return parseJsonText(decodeLink(vscode[1]));
  if (/^[{"]/.test(text)) return parseJsonText(text);
  if (/^https?:\/\/(?:[^\s<]|<[^<>\n]*>)+$/i.test(text)) return [{ url: text, headers: {} }];
  if (/^(localhost|127\.0\.0\.1)(:\d+)?(\/\S*)?$/.test(text)) return [{ url: `http://${text}`, headers: {} }];
  if (/^[\w-]+(\.[\w-]+)*\.[a-z]{2,}(:\d+)?(\/\S*)?$/i.test(text)) return [{ url: `https://${text}`, headers: {} }];
  const line = text.replace(/\s*\\\r?\n\s*/g, ' ');
  if (/\n/.test(line)) throw new McpConnectError('many_commands', 'Paste one command at a time.');
  const entry = parseCommand(line, (name, json) => parseJsonText(json ?? '', name)[0]);
  return [entry.url ? entry : unwrapRemote({ cwd: '', ...entry })];
}

/** Tool namespace for a server: letters, digits, `-`, and `_`, 32 at most. */
export function suggestName(entry) {
  const clean = (text) => String(text ?? '').replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^[-_]+/, '').slice(0, 32).replace(/[-_]+$/, '');
  const named = clean(entry.name);
  if (named) return named;
  if (entry.url) {
    let host = '';
    try { host = new URL(entry.url).hostname; } catch { /* the address is checked when connecting */ }
    const labels = host.split('.').filter((label) => !/^(www|mcp|api|docs)$/.test(label));
    return clean(/^[\d.]+$/.test(host) ? '' : labels[0]) || 'server';
  }
  const target = entry.args.find((arg) => !arg.startsWith('-') && !/^(run|exec|dlx|tool)$/.test(arg)) ?? entry.command;
  const base = target.replace(/(?<=.)@[^@/]*$/, '');
  const [scope, last] = base.startsWith('@') ? base.slice(1).split('/') : ['', base.split(/[\\/]/).filter(Boolean).at(-1)];
  return clean((last ?? '').replace(/\.(m?js|py|ts|exe)$/, '').replace(/^(mcp-server|server|mcp)[-_]|[-_](mcp-server|mcp|server)$/g, '').replace(/^mcp$/, scope)) || 'server';
}
