/**
 * Reads plugins made for one app, Claude Code, Codex, or Cursor, as far as their parts
 * mean the same here: skills, commands, and MCP servers. Everything else is
 * named and left out, because it expects the events and tools of that app.
 *
 * - https://code.claude.com/docs/en/plugins-reference
 * - https://developers.openai.com/plugins/build/plugins
 * - https://cursor.com/docs/reference/plugins
 */

import { existsSync, readdirSync, statSync } from 'node:fs';
import { basename, dirname, extname, join, normalize } from 'node:path';
import { AgentPluginError } from './errors.js';
import { exists, inside, readPackageFile } from './files.js';
import { parseFrontmatter } from './frontmatter.js';
import { checkServer, isObject, isPluginName, parseObject } from './manifest.js';

/** In order of preference, for a plugin that ships more than one. */
const APPS = [
  { app: 'Claude Code', folder: '.claude-plugin', mcp: '.mcp.json', replaces: ['commands'] },
  { app: 'Codex', folder: '.codex-plugin', mcp: '.mcp.json', replaces: ['commands'] },
  { app: 'Cursor', folder: '.cursor-plugin', mcp: 'mcp.json', replaces: ['commands', 'skills', 'mcpServers'] },
];
/** Parts only the app itself can run: the manifest field and where it is without one. */
const APP_ONLY = {
  hooks: 'hooks/hooks.json', agents: 'agents', rules: 'rules', apps: '.app.json', lspServers: '.lsp.json',
  outputStyles: 'output-styles', workflows: 'workflows',
};
/** Server settings that change neither what runs nor who may use it. */
const IGNORED_SERVER_FIELDS = [
  'description', 'note', 'title', 'icons', 'placement', 'timeout', 'startup_timeout_sec', 'tool_timeout_sec', 'alwaysLoad',
  'oauth_resource', // the harness asks the server itself where to sign in
];
const VARIABLES = /\$\{(?:CLAUDE|CURSOR)_PLUGIN_(ROOT|DATA)\}/g;
const MAX_DESCRIPTION = 1024;
const MAX_COMMANDS = 200;
const MAX_SKILL_DEPTH = 3;
/** Folders looked into for skills; the largest public collection needs fewer than 100. */
const MAX_VISITED = 5000;

export const appOf = (folder) => APPS.find((item) => exists(join(folder, item.folder), 'plugin.json'));
const listOf = (value) => (value === undefined ? [] : Array.isArray(value) ? value : [value]);
const textOf = (value) => (typeof value === 'string' ? value : '');
/** Apps accept `clean_gone`; the harness only takes lowercase letters, digits, and "-". */
const cleanName = (name) => name.toLowerCase().replace(/[_\s.]+/g, '-');

/** Whether the list of plugins in `folder` names others besides the folder itself. */
export function listsPlugins(folder) {
  return APPS.some((item) => {
    if (!exists(join(folder, item.folder), 'marketplace.json')) return false;
    try {
      const { plugins } = parseObject(readPackageFile(folder, join(item.folder, 'marketplace.json')), 'marketplace.json');
      return Array.isArray(plugins) && plugins.some((plugin) => typeof plugin?.source === 'string' && normalize(`${plugin.source}/.`) !== normalize('./.'));
    } catch {
      return false;
    }
  });
}

/** Folders with a `SKILL.md`, relative to `root`: itself, or the ones under `skills/`, also in groups such as `skills/.curated/`. */
export function skillFolders(root) {
  if (exists(root, 'SKILL.md')) return ['.'];
  const found = [];
  let visited = 0;
  /** A repository can link anywhere, so a folder is only entered when it really is inside. */
  const isOwnFolder = (path) => {
    try {
      return statSync(inside(root, path)).isDirectory();
    } catch {
      return false; // a broken link, a link to outside, or a folder this user cannot read
    }
  };
  const visit = (path, depth) => {
    let entries;
    try {
      entries = readdirSync(join(root, path), { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1));
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.isFile() || entry.name === 'node_modules' || entry.name === '.git') continue;
      const folder = join(path, entry.name);
      visited += 1;
      if (visited > MAX_VISITED) return;
      if (!isOwnFolder(folder)) continue;
      if (exists(join(root, folder), 'SKILL.md')) found.push(folder);
      // Links are followed to a skill, not to more folders, so they cannot go round in circles.
      else if (depth > 1 && !entry.isSymbolicLink()) visit(folder, depth - 1);
    }
  };
  if (isOwnFolder('skills')) visit('skills', MAX_SKILL_DEPTH);
  return found;
}

/** A repository or folder of skills with no manifest of any app. `name` is what its address suggests. */
export function readSkillCollection(root, name) {
  const skills = new Map();
  const problems = [];
  for (const folder of skillFolders(root)) {
    const skillName = cleanName(folder === '.' ? name : basename(folder));
    try {
      if (skills.has(skillName)) throw new AgentPluginError('invalid_skill', 'another skill has the same name.');
      skills.set(skillName, { ...describe(root, join(folder, 'SKILL.md'), skillName), folder: join(root, folder) });
    } catch (error) {
      problems.push({ code: 'skill_skipped', name: skillName, detail: error.message });
    }
  }
  return { app: 'Agent Skills', name, title: name, version: '', description: '', author: '', skills: [...skills.values()], servers: [], problems };
}

/** @returns the parts of the plugin in `root`, with server entries already in the shape of the open format. */
export function readAppPlugin(root, item) {
  const manifest = parseObject(readPackageFile(root, join(item.folder, 'plugin.json')), `${item.folder}/plugin.json`);
  if (!isPluginName(manifest.name)) {
    throw new AgentPluginError('invalid_manifest', `${item.folder}/plugin.json: "name" must have 1 to 64 lowercase letters, digits, single "-", or single ".".`);
  }
  const problems = [];
  const attempt = (code, name, read) => {
    try {
      return read();
    } catch (error) {
      problems.push({ code, name, detail: error.message });
      return [];
    }
  };
  /** The default place of a part, unless the app lets the manifest replace it, and then what the manifest names. */
  const placesOf = (field, standard) => {
    const own = listOf(manifest[field]);
    const hasDefault = existsSync(join(root, standard)) && !(own.length > 0 && item.replaces.includes(field));
    return [...new Map([...(hasDefault ? [standard] : []), ...own].map((place) => [typeof place === 'string' ? normalize(`${place}/.`) : place, place])).values()];
  };

  const skills = new Map();
  const add = (code, name, read) => attempt(code, name, () => {
    const skill = read(cleanName(name));
    if (skills.has(skill.name)) throw new AgentPluginError('invalid_skill', `another skill or command is already called "${skill.name}".`);
    skills.set(skill.name, skill);
  });
  const addSkill = (folder, name) => add('skill_skipped', name, (clean) => ({ ...describe(root, join(folder, 'SKILL.md'), clean), folder: join(root, folder) }));

  const skillPlaces = placesOf('skills', 'skills');
  if (skillPlaces.length === 0 && exists(root, 'SKILL.md')) addSkill('.', manifest.name);
  for (const place of skillPlaces) {
    attempt('component_disabled', String(place), () => {
      const folder = placeInside(root, place);
      if (exists(join(root, folder), 'SKILL.md')) return addSkill(folder, basename(join(root, folder)));
      return readdirSync(join(root, folder)).sort().filter((name) => exists(join(root, folder, name), 'SKILL.md')).forEach((name) => addSkill(join(folder, name), name));
    });
  }
  // A map from a command's name to its text exists only in Claude Code.
  const commandPlaces = isObject(manifest.commands) ? Object.entries(manifest.commands).map(([name, entry]) => ({ name, source: entry?.source })) : placesOf('commands', 'commands');
  for (const place of commandPlaces) {
    const label = isObject(place) ? place.name : String(place);
    attempt('component_disabled', label, () => {
      for (const file of commandFiles(root, isObject(place) ? place.source : place)) {
        const name = isObject(place) ? place.name : basename(file, extname(file));
        add('command_skipped', name, (clean) => ({ ...describe(root, file, clean), folder: root }));
      }
    });
  }

  const servers = new Map();
  for (const place of placesOf('mcpServers', item.mcp)) {
    const label = typeof place === 'string' ? place : 'mcpServers';
    attempt('component_disabled', label, () => {
      const document = typeof place === 'string' ? parseObject(readPackageFile(root, placeInside(root, place)), place) : place;
      const entries = document?.mcpServers ?? document;
      if (!isObject(entries)) throw new AgentPluginError('invalid_file', `${label} needs an object with servers.`);
      for (const [key, entry] of Object.entries(entries)) servers.set(key, entry);
    });
  }

  for (const [field, standard] of Object.entries(APP_ONLY)) {
    if (manifest[field] !== undefined || existsSync(join(root, standard))) problems.push({ code: 'app_only', name: field, detail: '' });
  }

  return {
    app: item.app,
    name: manifest.name,
    title: textOf(manifest.displayName).trim() || textOf(manifest.interface?.displayName).trim() || manifest.name,
    version: textOf(manifest.version),
    description: textOf(manifest.description),
    author: textOf(manifest.author) || textOf(manifest.author?.name),
    skills: [...skills.values()],
    servers: [...servers].flatMap(([key, entry]) => {
      const server = toOpenServer(entry);
      const failure = checkServer(server, '1.1.0');
      if (failure) problems.push({ code: 'server_skipped', name: key, detail: failure });
      return failure ? [] : [{ key, ...server }];
    }),
    problems,
  };
}

/** A path of the manifest, as one relative to the plugin. */
function placeInside(root, place) {
  if (typeof place !== 'string' || /^[a-z]+:/i.test(place)) throw new AgentPluginError('invalid_file', 'only a path inside the plugin can be read.');
  inside(root, place);
  return normalize(place);
}

function commandFiles(root, place) {
  const path = placeInside(root, place);
  if (statSync(join(root, path)).isFile()) return [path];
  const files = [];
  const visit = (folder, depth) => {
    for (const entry of readdirSync(join(root, folder), { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      if (entry.isDirectory() && depth > 0) visit(join(folder, entry.name), depth - 1);
      else if (/\.(md|mdc|markdown)$/i.test(entry.name) && !/^readme\./i.test(entry.name) && files.length < MAX_COMMANDS) files.push(join(folder, entry.name));
    }
  };
  visit(path, 2);
  return files;
}

/** The apps accept a file with no frontmatter, no name, or no description, and text with ": " and no quotes. */
function parseLoose(text) {
  return /^\uFEFF?---[ \t]*\r?\n/.test(text) ? parseFrontmatter(text, { isLoose: true }) : { data: {}, body: text };
}

function describe(root, file, name) {
  if (name.length > 64 || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(name)) throw new AgentPluginError('invalid_skill', 'its name must have up to 64 lowercase letters, digits, and single "-".');
  const { data, body } = parseLoose(readPackageFile(root, file));
  const firstLine = body.split('\n').map((line) => line.replace(/^#+\s*/, '').trim()).find(Boolean) ?? '';
  const description = (textOf(data.description).trim() || firstLine).slice(0, MAX_DESCRIPTION);
  if (!description) throw new AgentPluginError('invalid_skill', 'it has no text.');
  return {
    name,
    file,
    description,
    invocation: { modelInvocable: data['disable-model-invocation'] !== true, userInvocable: data['user-invocable'] !== false },
  };
}

/** The instructions of a skill or command, with what its app would have filled in. */
export function appSkillText(plugin, skill) {
  const folders = { ROOT: plugin.root, DATA: plugin.data };
  return parseLoose(readPackageFile(plugin.root, skill.file)).body
    .replace(VARIABLES, (_match, name) => folders[name])
    .replaceAll('${CLAUDE_SKILL_DIR}', () => dirname(join(plugin.root, skill.file)))
    .replaceAll('$ARGUMENTS', 'the text the user sent with this request');
}

/** The apps guess the transport and name it differently; what is unknown stays, so the check refuses it. */
function toOpenServer(entry) {
  if (!isObject(entry)) return entry;
  const change = (value) => (typeof value === 'string' ? value.replace(VARIABLES, (_match, name) => `\${PLUGIN_${name}}`) : value);
  const changeMap = (value) => (isObject(value) ? Object.fromEntries(Object.entries(value).map(([key, text]) => [key, change(text)])) : value);
  const server = Object.fromEntries(Object.entries(entry).filter(([field]) => !IGNORED_SERVER_FIELDS.includes(field)));
  server.type ??= server.url === undefined ? 'stdio' : 'streamable-http';
  if (server.type === 'http') server.type = 'streamable-http';
  if (Array.isArray(server.args)) server.args = server.args.map(change);
  if (server.command !== undefined) server.command = textOf(change(server.command)).replace(/^\$\{PLUGIN_ROOT\}\//, './');
  if (server.env !== undefined) server.env = changeMap(server.env);
  if (server.headers !== undefined) server.headers = changeMap(server.headers);
  if (typeof server.cwd === 'string') {
    const cwd = change(server.cwd);
    server.cwd = /^(\.\/|\/|\$|\.\.)/.test(cwd) ? cwd : `./${cwd === '.' ? '' : cwd}`;
  }
  return server;
}
