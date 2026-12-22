/** Loads one Agent Plugin from its folder: the manifest, then each component it can run. */

import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { dirname, join, relative, isAbsolute, resolve, sep } from 'node:path';
import { AgentPluginError } from './errors.js';
import { parseFrontmatter } from './frontmatter.js';
import { expand, isAgentPlugin, isObject, parseHooks, parseManifest, parseMcp } from './manifest.js';

const MAX_FILE_BYTES = 1024 * 1024;
const MAX_FOUND = 100;

function isInside(root, path) {
  const rest = relative(root, path);
  return rest === '' || (rest !== '..' && !rest.startsWith(`..${sep}`) && !isAbsolute(rest));
}

/** The real path of a package file, or an error when it leaves the package. */
export function inside(root, path) {
  const real = realpathSync(resolve(root, path));
  if (!isInside(root, real)) throw new AgentPluginError('outside_package', `${path} points outside the plugin folder.`);
  return real;
}

export function readPackageFile(root, path) {
  const real = inside(root, path);
  const stats = statSync(real);
  if (!stats.isFile()) throw new AgentPluginError('invalid_file', `${path} is not a file.`);
  if (stats.size > MAX_FILE_BYTES) throw new AgentPluginError('invalid_file', `${path} is larger than 1 MB.`);
  return readFileSync(real, 'utf8');
}

const exists = (root, path) => {
  try {
    return readdirSync(root).includes(path);
  } catch {
    return false;
  }
};

/** What a failure means for the user; anything unexpected keeps its own text. */
const problem = (code, name, error) => ({ code, name, detail: error.message });

/**
 * @param folder - the plugin folder.
 * @param data - its `PLUGIN_DATA` folder, which may not exist yet.
 * @returns the manifest, `skills`, `servers`, `hooks`, and the `problems` that skipped a part.
 * @throws AgentPluginError when the manifest rejects the whole plugin.
 */
export function loadPackage(folder, data) {
  if (!existsSync(folder)) throw new AgentPluginError('folder_missing', `There is no folder ${folder}.`);
  const root = realpathSync(folder);
  if (!exists(root, 'plugin.json')) throw new AgentPluginError('no_plugin', 'There is no plugin.json in this folder.');
  const manifest = parseManifest(readPackageFile(root, 'plugin.json'));
  const problems = manifest.unknownFields.map((name) => ({ code: 'unknown_field', name, detail: '' }));
  const context = { root, data };

  function component(name, read) {
    if (!exists(root, name)) return [];
    try {
      return read();
    } catch (error) {
      problems.push(problem('component_disabled', name, error));
      return [];
    }
  }

  const skills = component('skills', () => {
    if (!statSync(inside(root, 'skills')).isDirectory()) throw new AgentPluginError('invalid_file', 'skills is not a folder.');
    return readdirSync(join(root, 'skills')).sort().flatMap((name) => {
      const file = join('skills', name, 'SKILL.md');
      if (!exists(join(root, 'skills', name), 'SKILL.md')) return [];
      try {
        return [{ ...describeSkill(readPackageFile(root, file), name), file, folder: dirname(join(root, file)) }];
      } catch (error) {
        problems.push(problem('skill_skipped', name, error));
        return [];
      }
    });
  });

  /** Resolve what only the file system can answer; a failure skips the entry. */
  function settle(entries, code, nameOf, change) {
    return entries.flatMap((entry) => {
      try {
        return [change(entry)];
      } catch (error) {
        problems.push(problem(code, nameOf(entry), error));
        return [];
      }
    });
  }

  const servers = component('mcp.json', () => {
    const parsed = parseMcp(readPackageFile(root, 'mcp.json'), manifest.formatVersion);
    problems.push(...parsed.problems);
    return settle(parsed.servers, 'server_skipped', ({ key }) => key, (server) => (server.type === 'stdio' ? settleStdio(server, context) : server));
  });

  const hooks = component('hooks.json', () => {
    const parsed = parseHooks(readPackageFile(root, 'hooks.json'), manifest.formatVersion);
    problems.push(...parsed.problems);
    return settle(parsed.handlers, 'hook_skipped', ({ event }) => event, (handler) => ({
      ...handler, program: programOf(handler.command, root), args: handler.args.map((arg) => expand(arg, context)),
    }));
  });

  return { ...manifest, root, data, skills, servers, hooks, problems };
}

function programOf(command, root) {
  if (!command.startsWith('./')) return command;
  const real = inside(root, command);
  if (!statSync(real).isFile()) throw new AgentPluginError('invalid_file', `${command} is not a file.`);
  return real;
}

function settleStdio(server, context) {
  const { root, data } = context;
  const cwd = resolve(root, expand(server.cwd ?? '${PLUGIN_ROOT}', context));
  if (server.cwd?.startsWith('${PLUGIN_DATA}')) {
    // The folder may only appear after the first start, so check the deepest part that is there.
    let known = cwd;
    while (!existsSync(known) && known !== dirname(known)) known = dirname(known);
    const isKnownInside = !existsSync(data) || isInside(realpathSync(data), realpathSync(known));
    if (!isInside(data, cwd) || !isKnownInside) throw new AgentPluginError('outside_package', '"cwd" points outside the data folder.');
  } else if (!statSync(inside(root, cwd)).isDirectory()) {
    throw new AgentPluginError('invalid_file', '"cwd" is not a folder.');
  }
  const settled = {
    ...server,
    program: programOf(server.command, root),
    args: (server.args ?? []).map((arg) => expand(arg, context)),
    env: Object.fromEntries(Object.entries(server.env ?? {}).map(([name, value]) => [name, expand(value, context)])),
    cwd,
  };
  // A link can lead to a folder whose name the harness would read as a credential.
  if ([settled.program, cwd].some((path) => path.includes('${'))) throw new AgentPluginError('outside_package', 'a path has "${", which the harness would expand.');
  return settled;
}

/** The variables every process of a plugin gets, and the folders they promise. */
export function processContext({ root, data }, cwd) {
  mkdirSync(data, { recursive: true, mode: 0o700 });
  if (cwd && isInside(data, cwd)) mkdirSync(cwd, { recursive: true, mode: 0o700 });
  return { PLUGIN_ROOT: root, PLUGIN_DATA: data };
}

/** Checks of the Agent Skills specification (https://agentskills.io/specification). */
function describeSkill(text, folder) {
  const { data } = parseFrontmatter(text);
  const { name, description, compatibility, metadata } = data;
  const fail = (detail) => { throw new AgentPluginError('invalid_skill', detail); };
  if (typeof name !== 'string' || name.length > 64 || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(name)) fail('"name" must have up to 64 lowercase letters, digits, and single "-".');
  if (name !== folder) fail(`"name" is "${name}", but the folder is "${folder}".`);
  if (typeof description !== 'string' || description.trim() === '' || description.length > 1024) fail('"description" must have 1 to 1024 characters.');
  if (compatibility !== undefined && (typeof compatibility !== 'string' || compatibility === '' || compatibility.length > 500)) fail('"compatibility" must have 1 to 500 characters.');
  if (metadata !== undefined && !isObject(metadata)) fail('"metadata" must map names to text.');
  for (const field of ['disable-model-invocation', 'user-invocable']) {
    if (data[field] !== undefined && typeof data[field] !== 'boolean') fail(`"${field}" must be true or false.`);
  }
  return {
    name,
    description: description.trim(),
    invocation: { modelInvocable: data['disable-model-invocation'] !== true, userInvocable: data['user-invocable'] !== false },
  };
}

/** Folders with an Agent Plugin, relative to `folder`: itself, or the ones inside a repository of plugins. */
export function findPackages(folder) {
  const root = realpathSync(folder);
  const found = [];
  let hasOtherFormat = false;
  function visit(path, depth) {
    if (found.length >= MAX_FOUND) return;
    const entries = readdirSync(join(root, path), { withFileTypes: true });
    if (entries.some(({ name }) => name === 'plugin.json')) {
      try {
        if (isAgentPlugin(readPackageFile(root, join(path, 'plugin.json')))) {
          found.push(path);
          return;
        }
      } catch (error) {
        if (!(error instanceof AgentPluginError) && !error.code) throw error;
      }
      hasOtherFormat = true;
    }
    hasOtherFormat ||= entries.some(({ name }) => /^\.(claude|codex|cursor)-plugin$/.test(name));
    if (depth === 0) return;
    for (const entry of entries) {
      if (entry.isDirectory() && !entry.name.startsWith('.') && entry.name !== 'node_modules') visit(join(path, entry.name), depth - 1);
    }
  }
  visit('.', 3);
  return { paths: found.sort(), hasOtherFormat };
}
