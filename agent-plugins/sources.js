/** Where a plugin comes from: a git repository over HTTPS or a folder of this computer. */

import { existsSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, isAbsolute, join } from 'node:path';
import { AgentPluginError } from './errors.js';

const CLONE_TIMEOUT_MS = 120_000;
const HELP = 'Enter owner/repository, an https address of a git repository, or a full folder path.';

function decode(text) {
  try {
    return decodeURIComponent(text);
  } catch {
    throw new AgentPluginError('invalid_source', HELP);
  }
}

/**
 * Read what the user typed.
 * @returns `{ kind: 'folder', folder }` or `{ kind: 'git', url, ref?, path? }`.
 */
export function parseSource(input) {
  const text = String(input ?? '').trim();
  const folder = text.replace(/^~(?=$|[\\/])/, homedir());
  if (isAbsolute(folder)) {
    if (!statSync(folder, { throwIfNoEntry: false })?.isDirectory()) throw new AgentPluginError('folder_missing', `There is no folder ${text}.`);
    return { kind: 'folder', folder };
  }
  return parseRepository(text);
}

/** The git half of `parseSource`. It never looks at this computer's disk, so it is safe for an address somebody else wrote. */
export function parseRepository(text) {
  const address = /^\w[\w.-]*\/\w[\w.-]*(#.+)?$/.test(text) ? `https://github.com/${text}` : text;
  if (!/^https:\/\//i.test(address) || !URL.canParse(address)) throw new AgentPluginError('invalid_source', HELP);
  const url = new URL(address);
  if (url.username || url.password) throw new AgentPluginError('source_has_password', 'Remove the user and password from the address; git uses its own sign-in.');
  let ref = decode(url.hash.slice(1));
  let path;
  url.hash = '';
  url.search = '';
  const tree = /^\/([^/]+\/[^/]+)\/tree\/([^/]+)(?:\/(.+?))?\/?$/.exec(url.pathname);
  if (tree && url.hostname === 'github.com') {
    url.pathname = `/${tree[1]}`;
    ref ||= decode(tree[2]);
    path = tree[3] && decode(tree[3]);
  }
  if (url.pathname.length < 2 || (ref !== '' && !/^[\w][\w./+@-]*$/.test(ref))) throw new AgentPluginError('invalid_source', HELP);
  return { kind: 'git', url: url.href.replace(/\/$/, ''), ...(ref ? { ref } : {}), ...(path ? { path } : {}) };
}

/** Folder names git takes literally when asked for only that folder. */
const isPlainPath = (path) => /^[\w@][\w@.+/ -]*$/.test(path) && !path.split('/').includes('..');

/** Download one version of a repository into `folder`, only `path` when the server allows it; answers its commit. */
export async function cloneRepository(subprocess, { url, ref, path = '.', sha }, folder) {
  const deadline = AbortSignal.timeout(CLONE_TIMEOUT_MS);
  let git;
  try {
    git = await subprocess.resolveExecutable('git');
  } catch {
    throw new AgentPluginError('git_missing', 'Install git to add plugins from a repository.');
  }
  // The harness drops variables whose names look like credentials, GIT_CONFIG_KEY_0 among them, and git refuses half a configuration.
  const settings = Object.fromEntries(Object.entries(process.env).filter(([name]) => /^GIT_CONFIG_(COUNT|KEY_\d+|VALUE_\d+)$/.test(name)));
  async function run(...args) {
    const child = subprocess.spawn({
      argv: [git, ...args],
      cwd: homedir(),
      stdio: { stdin: 'ignore', stdout: { maxBytes: 4096 }, stderr: { maxBytes: 4096 } },
      graceMs: 2000,
      signal: deadline,
      // Fail instead of waiting for a password nobody can type.
      env: { ...settings, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' },
    });
    const { exitCode } = await child.done;
    if (deadline.aborted) throw new AgentPluginError('timeout', 'The download took too long.');
    return { exitCode, stdout: child.collected.stdout.readFrom(0).text.trim(), stderr: child.collected.stderr.readFrom(0).text.trim() };
  }
  async function must(...args) {
    const { exitCode, stderr } = await run(...args);
    if (exitCode === 0) return;
    const last = stderr.split('\n').filter((line) => /^(fatal|error|remote):/.test(line)).at(-1) ?? stderr.split('\n').at(-1);
    if (/not found|does not (exist|appear)|could not read Username|Authentication failed|403|terminal prompts disabled/i.test(stderr) && !/Remote branch/.test(stderr)) {
      throw new AgentPluginError('repository_unavailable', `The repository does not exist or git has no access to it. ${last}`);
    }
    throw new AgentPluginError('clone_failed', last || 'git could not download the repository.');
  }
  const isPartial = isPlainPath(path);
  const isLate = isPartial || sha !== undefined;
  await must('clone', '--quiet', '--depth', '1', '--no-recurse-submodules', ...(isLate ? ['--no-checkout'] : []), ...(isPartial ? ['--filter=blob:none', '--sparse'] : []),
    ...(ref && !sha ? ['--branch', ref] : []), '--', url, folder);
  if (isPartial) await must('-C', folder, 'sparse-checkout', 'set', path);
  if (sha) await must('-C', folder, 'fetch', '--quiet', '--depth', '1', '--no-recurse-submodules', 'origin', sha);
  if (isLate) await must('-C', folder, 'checkout', '--quiet', '--detach', sha ?? 'HEAD');
  // The folder may be a link to another one, which only the whole repository has.
  if (isPartial && !existsSync(join(folder, path))) await must('-C', folder, 'sparse-checkout', 'disable');
  return (await run('-C', folder, 'rev-parse', 'HEAD')).stdout;
}

/** Whether two sources are the same plugin, whatever its version. A list may move its plugin to another address. */
export function isSameSource(left, right) {
  if (left.market && left.market.list === right.market?.list && left.market.plugin === right.market.plugin) return true;
  return left.kind === right.kind && left.folder === right.folder && left.url === right.url && join(left.path ?? '.') === join(right.path ?? '.');
}

/** A plugin name for a source with no manifest: `anthropics-skills`, or the last folder of a longer address. */
export function nameOfSource({ folder, url, path }) {
  const isWhole = !path || join(path) === '.';
  const words = folder ? [basename(folder)] : isWhole ? new URL(url).pathname.replace(/\.git$/, '').split('/').slice(-2) : [basename(path)];
  return words.join('-').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 64).replace(/-$/, '') || 'skills';
}
