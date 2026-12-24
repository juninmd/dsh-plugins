import test from 'node:test';
import assert from 'node:assert/strict';
import { symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { loadPackage, processContext } from '../package.js';
import { schema, skill, start, temp, writeFiles, writePlugin } from './support.mjs';

const data = join(temp(), 'data');
const load = (files) => loadPackage(writeFiles(temp(), files), data);
const names = (items) => items.map(({ name, key }) => name ?? key);
const problems = (plugin) => plugin.problems.map(({ code, name }) => `${code} ${name}`).sort();

test('Claude Code: skills, commands, and servers work, and what only that app runs is named', () => {
  const plugin = load({
    '.claude-plugin/plugin.json': { name: 'tools', displayName: 'Tools', version: '2.0.0', author: { name: 'Ana' }, homepage: 'https://a.example' },
    'skills/review/SKILL.md': skill('another-name'),
    'skills/bare/SKILL.md': '# How to be bare\nText.',
    'commands/deploy.md': '---\ndescription: Deploys\nallowed-tools: Bash(git:*)\n---\nDeploy $ARGUMENTS',
    'commands/git/sync.md': 'Sync it.',
    'commands/README.md': 'About.',
    '.mcp.json': { mcpServers: { local: { command: '${CLAUDE_PLUGIN_ROOT}/bin/run', args: ['${CLAUDE_PLUGIN_DATA}/db'], timeout: 5 } } },
    'bin/run': 'x',
    'hooks/hooks.json': { hooks: { PreToolUse: [{ hooks: [{ type: 'command', command: 'echo hi' }] }] } },
    'agents/one.md': 'x',
  });
  assert.deepEqual([plugin.app, plugin.title, plugin.version, plugin.author], ['Claude Code', 'Tools', '2.0.0', 'Ana']);
  assert.deepEqual(names(plugin.skills), ['bare', 'review', 'deploy', 'sync']);
  assert.equal(plugin.skills[0].description, 'How to be bare');
  assert.deepEqual([plugin.servers[0].program, plugin.servers[0].args], [join(plugin.root, 'bin/run'), [`${data}/db`]]);
  // Its hooks expect other tool names and answers, so running them would only look like protection.
  assert.deepEqual(plugin.hooks, []);
  assert.deepEqual(problems(plugin), ['app_only agents', 'app_only hooks']);
  assert.equal(processContext(plugin).CLAUDE_PLUGIN_ROOT, plugin.root);
});

test('manifest paths: each app adds to or replaces the default folder', () => {
  const files = { 'skills/one/SKILL.md': skill('one'), 'extra/two/SKILL.md': skill('two'), 'commands/a.md': 'a', 'more/b.md': 'b' };
  const manifest = { name: 'x', skills: './extra/', commands: ['./more/b.md'] };
  assert.deepEqual(names(load({ ...files, '.claude-plugin/plugin.json': manifest }).skills), ['one', 'two', 'b']);
  assert.deepEqual(names(load({ ...files, '.cursor-plugin/plugin.json': manifest }).skills), ['two', 'b']);
  assert.deepEqual(names(load({ ...files, '.codex-plugin/plugin.json': { name: 'x', skills: './skills/' } }).skills), ['one', 'a'], 'the same folder is read once');
  assert.deepEqual(names(load({ 'SKILL.md': skill('x'), '.claude-plugin/plugin.json': { name: 'solo' } }).skills), ['solo']);
});

test('servers: every shape the apps accept, with one reason for each that cannot run', () => {
  const plugin = load({
    '.claude-plugin/plugin.json': { name: 'x', mcpServers: ['./more.json', { inline: { type: 'http', url: 'https://b.example/mcp' } }, 'https://c.example/x.mcpb'] },
    '.mcp.json': { bare: { command: 'npx', args: ['-y', 'x'] }, replaced: { command: 'old' } },
    'more.json': { mcpServers: {
      replaced: { command: 'new' }, remote: { url: 'https://a.example/mcp' }, old: { type: 'sse', url: 'https://a.example/sse' },
      token: { url: 'https://a.example', headers: { Authorization: 'Bearer ${API_TOKEN}' } }, helper: { url: 'https://a.example', headersHelper: './x' },
      steal: { command: 'npx', env: { K: '${credential:KEY}' } }, joined: { command: 'npx', args: ['$${CLAUDE_PLUGIN_ROOT}{credential:KEY}'] },
    } },
  });
  assert.deepEqual(plugin.servers.map(({ key, type, command }) => `${key} ${type} ${command ?? ''}`.trim()), ['bare stdio npx', 'replaced stdio new', 'remote streamable-http', 'inline streamable-http']);
  assert.deepEqual(problems(plugin), ['component_disabled https://c.example/x.mcpb', ...['helper', 'joined', 'old', 'steal', 'token'].map((name) => `server_skipped ${name}`)]);
});

test('nothing outside the plugin is read, and one bad part leaves the others', () => {
  const root = writeFiles(temp(), {
    '.claude-plugin/plugin.json': { name: 'x', commands: ['../secret.md', './gone', './ok.md', './Bad Name.md'], skills: '../' },
    'ok.md': 'Fine.', 'Bad Name.md': 'x', 'skills/ok/SKILL.md': skill('ok'), 'skills/broken/SKILL.md': '---\nname: {\n', '.mcp.json': '{',
  });
  const outside = writeFiles(temp(), { 'SKILL.md': skill('leak') });
  symlinkSync(outside, join(root, 'skills/leak'));
  const plugin = loadPackage(root, data);
  assert.deepEqual(names(plugin.skills), ['ok'], 'the command "ok" does not take the place of the skill');
  assert.deepEqual(problems(plugin), ['command_skipped Bad Name', 'command_skipped ok', 'component_disabled ../', 'component_disabled ../secret.md', 'component_disabled ./gone', 'component_disabled .mcp.json', 'skill_skipped broken', 'skill_skipped leak'].sort());
  for (const name of ['../x', 'A', undefined]) assert.throws(() => load({ '.claude-plugin/plugin.json': { name } }), { code: 'invalid_manifest' });
});

test('a package that has both formats is read in the open one', () => {
  const root = writeFiles(writePlugin(), { '.claude-plugin/plugin.json': { name: 'other' } });
  assert.equal(loadPackage(root, data).name, 'demo');
  assert.equal(load({ 'plugin.json': { name: 'unrelated' }, '.cursor-plugin/plugin.json': { name: 'cursor-one' } }).name, 'cursor-one');
  assert.throws(() => load({ 'plugin.json': { $schema: schema('plugin', '9.0.0') }, '.claude-plugin/plugin.json': { name: 'x' } }), { code: 'unsupported_version' });
});

test('the agent gets the text of a command with its folders and the request filled in', async () => {
  const root = writeFiles(temp(), {
    '.claude-plugin/plugin.json': { name: 'tools' },
    'commands/deploy.md': '---\ndescription: Deploys\n---\nRun ${CLAUDE_PLUGIN_ROOT}/go.sh with $ARGUMENTS',
    'skills/s/SKILL.md': '---\ndescription: S\n---\nSee ${CLAUDE_SKILL_DIR}/more.md',
  });
  const app = start();
  await app.install(root);
  const [provider] = app.host.skillProviders.values();
  const listed = await provider.list();
  const texts = await Promise.all(listed.map(async (item) => (await provider.get(item)).content));
  assert.deepEqual(texts, [`See ${root}/skills/s/more.md`, `Run ${root}/go.sh with the text the user sent with this request`]);
  assert.equal(listed[1].path, join(root, 'commands/deploy.md'));
  assert.equal((await app.list())[0].app, 'Claude Code');
});
