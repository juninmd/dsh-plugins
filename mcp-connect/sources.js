/** MCP settings files of other apps on this computer. Read only when the user asks. */

import { readFile, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { entriesFromConfig, parseLooseJson } from './parse.js';

const MAX_FILE_BYTES = 32 * 1024 * 1024; // Claude Code keeps its history in the same file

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
  ];
}

/** `{ app, entries }` per app that has servers, `{ app, file, unreadable }` for a file that cannot be read. */
export async function scanApps(options) {
  const results = await Promise.all(settingsFiles(options).map(async ({ app, file }) => {
    try {
      if ((await stat(file)).size > MAX_FILE_BYTES) return { app, file, unreadable: true };
      const config = parseLooseJson(await readFile(file, 'utf8'));
      // Only the server lists count: these files also hold unrelated settings.
      const entries = entriesFromConfig({ mcpServers: config?.mcpServers ?? config?.servers ?? {} });
      return { app, entries };
    } catch (error) {
      return error.code === 'ENOENT' || error.code === 'ENOTDIR' ? null : { app, file, unreadable: true };
    }
  }));
  return results.filter((result) => result && (result.unreadable || result.entries.length > 0));
}
