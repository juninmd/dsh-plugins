/** Writes Agent Plugins to temporary folders and starts the plugin on the fake Host. */

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createHost } from '../../test/support/host.mjs';
import { apply } from '../index.js';

export const schema = (kind, version = '1.1.0') => `https://agent-plugins.org/schemas/${version}/${kind}.schema.json`;
export const skill = (name, body = 'Do it well.') => `---\nname: ${name}\ndescription: Helps with ${name}.\n---\n${body}\n`;
export const temp = () => realpathSync(mkdtempSync(join(tmpdir(), 'agent-plugins-')));

export function writeFiles(folder, files) {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(folder, path)), { recursive: true });
    writeFileSync(join(folder, path), typeof content === 'string' ? content : JSON.stringify(content));
  }
  return folder;
}

/** A package; `mcpServers` and `hooks` become its component files. */
export function writePlugin({ manifest = {}, mcpServers, hooks, files = {} } = {}, folder = temp()) {
  return writeFiles(folder, {
    'plugin.json': { $schema: schema('plugin'), name: 'demo', version: '1.0.0', ...manifest },
    ...(mcpServers ? { 'mcp.json': { $schema: schema('mcp'), mcpServers } } : {}),
    ...(hooks ? { 'hooks.json': { $schema: schema('hooks'), hooks } } : {}),
    ...files,
  });
}

/** A hook that runs JavaScript with `input` in scope. */
export const nodeHook = (code) => ({
  command: 'node',
  args: ['-e', `let raw='';process.stdin.on('data',(c)=>{raw+=c}).on('end',()=>{const input=JSON.parse(raw);const answer=(v)=>console.log(JSON.stringify(v));${code}})`],
});

export function commit(folder, message = 'change') {
  const git = (...args) => execFileSync('git', ['-C', folder, '-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', ...args], { encoding: 'utf8' }).trim();
  if (!existsSync(join(folder, '.git'))) git('init', '-q', '-b', 'main');
  git('add', '-A');
  git('commit', '-qm', message);
  return git('rev-parse', 'HEAD');
}

/** Let `https://git.example/<path>` reach a local folder, so tests clone without a network. */
export function serveRepositories(folder) {
  Object.assign(process.env, { GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: `url.file://${folder}/.insteadOf`, GIT_CONFIG_VALUE_0: 'https://git.example/' });
}

export function start({ stateFile = join(temp(), 'plugins.json'), ...config } = {}) {
  const host = createHost();
  apply(host.ctx, { stateFile, ...config });
  const post = async (body) => {
    const res = await host.call('POST', '/api/agent-plugins/packages', body);
    return { status: res.statusCode, ...res.json() };
  };
  const list = async () => (await host.call('GET', '/api/agent-plugins/packages')).json().plugins;
  async function install(source, path = '.') {
    const { review, error } = await post({ action: 'inspect', source });
    if (error) throw new Error(error.message);
    return post({ action: 'install', reviewId: review.id, path, allowCommands: true });
  }
  return { host, post, list, install, stateFile };
}
