/** MCP settings files of other apps on this computer. Read only when the user asks. */

import { readFile, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { entriesFromConfig, parseLooseJson } from './parse.js';
import { parseToml } from './toml.js';

const MAX_FILE_BYTES = 32 * 1024 * 1024; // Claude Code keeps its history in the same file

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

function appData(home, platform, env) {
  if (platform === 'darwin') return join(home, 'Library', 'Application Support');
  if (platform === 'win32') return env.APPDATA || join(home, 'AppData', 'Roaming');
  return env.XDG_CONFIG_HOME || join(home, '.config');
}

export function settingsFiles({ home = homedir(), platform = process.platform, env = process.env } = {}) {
  const data = appData(home, platform, env);
  return [
    { app: 'Claude Desktop', file: join(data, 'Claude', 'claude_desktop_config.json') },
    { app: 'Claude Code', file: env.CLAUDE_CONFIG_DIR ? join(env.CLAUDE_CONFIG_DIR, '.claude.json') : join(home, '.claude.json') },
    { app: 'Cursor', file: join(home, '.cursor', 'mcp.json') },
    { app: 'VS Code', file: join(data, 'Code', 'User', 'mcp.json') },
    { app: 'Windsurf', file: join(home, '.codeium', 'windsurf', 'mcp_config.json') },
    { app: 'Gemini CLI', file: join(home, '.gemini', 'settings.json') },
    { app: 'Codex CLI', file: join(env.CODEX_HOME || join(home, '.codex'), 'config.toml'), format: 'toml' },
  ];
}

/** `mcp_servers` tables of Codex's TOML, translated to the shared entry shape. */
function codexEntries(config) {
  if (!isObject(config) || !isObject(config.mcp_servers)) return [];
  const servers = Object.create(null);
  for (const [name, raw] of Object.entries(config.mcp_servers)) {
    if (!isObject(raw)) continue;
    const entry = {};
    if (typeof raw.url === 'string') entry.url = raw.url;
    if (typeof raw.command === 'string') entry.command = raw.command;
    if (Array.isArray(raw.args)) entry.args = raw.args.filter((arg) => typeof arg === 'string');
    if (isObject(raw.env)) entry.env = raw.env;
    if (typeof raw.cwd === 'string') entry.cwd = raw.cwd;
    const headers = Object.create(null);
    if (isObject(raw.http_headers)) Object.assign(headers, raw.http_headers);
    if (isObject(raw.env_http_headers)) {
      for (const [header, variable] of Object.entries(raw.env_http_headers)) {
        if (typeof variable === 'string' && variable !== '' && headers[header] === undefined) headers[header] = `\${${variable}}`;
      }
    }
    const bearer = typeof raw.bearer_token_env_var === 'string' ? raw.bearer_token_env_var.trim() : '';
    if (headers.Authorization === undefined && bearer !== '') headers.Authorization = `Bearer \${${bearer}}`;
    if (Object.keys(headers).length > 0) entry.headers = headers;
    servers[name] = entry;
  }
  return entriesFromConfig({ mcpServers: servers });
}

/** `{ app, entries }` per app that has servers, `{ app, file, unreadable }` for a file that cannot be read. */
export async function scanApps(options) {
  const results = await Promise.all(settingsFiles(options).map(async ({ app, file, format }) => {
    try {
      if ((await stat(file)).size > MAX_FILE_BYTES) return { app, file, unreadable: true };
      const text = await readFile(file, 'utf8');
      if (format === 'toml') return { app, entries: codexEntries(parseToml(text)) };
      const config = parseLooseJson(text);
      // Only the server lists count: these files also hold unrelated settings.
      const entries = entriesFromConfig({ mcpServers: config?.mcpServers ?? config?.servers ?? {} });
      return { app, entries };
    } catch (error) {
      return error.code === 'ENOENT' || error.code === 'ENOTDIR' ? null : { app, file, unreadable: true };
    }
  }));
  return results.filter((result) => result && (result.unreadable || result.entries.length > 0));
}
