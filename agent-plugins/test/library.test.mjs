import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { serverName } from '../components.js';
import { parseRepository, parseSource } from '../sources.js';
import { commit, nodeHook, schema, serveRepositories, skill, start, temp, writeFiles, writePlugin } from './support.mjs';

const remote = { type: 'streamable-http', url: 'https://mcp.example/mcp' };

test('sources: accepts what people copy and refuses the rest', () => {
  assert.deepEqual(parseSource('awslabs/agent-plugins'), { kind: 'git', url: 'https://github.com/awslabs/agent-plugins' });
  assert.deepEqual(parseSource(' a/b#v1.2 '), { kind: 'git', url: 'https://github.com/a/b', ref: 'v1.2' });
  assert.deepEqual(parseSource('https://github.com/a/b/tree/main/plugins/x/'), { kind: 'git', url: 'https://github.com/a/b', ref: 'main', path: 'plugins/x' });
  assert.throws(() => parseSource('https://me:token@git.example/a'), { code: 'source_has_password' });
  assert.throws(() => parseSource('/no/such/folder'), { code: 'folder_missing' });
  assert.throws(() => parseRepository(temp()), { code: 'invalid_source' }, 'an address from a list never reaches a folder of this computer');
  for (const text of ['', 'http://git.example/a', 'ext::sh -c id', 'file:///etc', 'git@github.com:a/b', '--upload-pack=x', 'a/b#--upload-pack=x', './relative',
    'a/b#%E0%A4%A', 'https://github.com/a/b/tree/%E0%A4%A', 'https://github.com/a/b/tree/main/%E0%A4%A']) {
    assert.throws(() => parseSource(text), { code: 'invalid_source' }, text);
  }
});

test('install: shows every command first and refuses to run them without a yes', async () => {
  const { host, post, list } = start();
  const source = writePlugin({
    mcpServers: { db: { type: 'stdio', command: 'npx', args: ['db', 'two words', '\u202Etxt'], env: { NODE_OPTIONS: '--require=./x.js' } }, web: remote },
    hooks: { Stop: [nodeHook('')] },
    files: { 'skills/good/SKILL.md': skill('good', 'The body.') },
  });
  const { review } = await post({ action: 'inspect', source });
  const [item] = review.packages;
  assert.equal(item.runsCommands, true);
  assert.equal(item.servers[0].target, 'NODE_OPTIONS=--require=./x.js npx db "two words" "\\u{202e}txt"', 'environment and invisible characters are in sight');
  assert.equal(host.mcpServers.size, 0);
  assert.deepEqual(await list(), []);

  const refused = await post({ action: 'install', reviewId: review.id, path: '.' });
  assert.equal(refused.error.code, 'confirm_commands');
  assert.equal(host.mcpServers.size, 0);

  const { plugins } = await post({ action: 'install', reviewId: review.id, path: '.', allowCommands: true });
  assert.equal(plugins[0].name, 'demo');
  const { entry } = host.mcpServers.get('demo-db');
  assert.equal(entry.env.PLUGIN_ROOT, source);
  assert.equal(entry.env.NODE_OPTIONS, '--require=./x.js');
  assert.ok(statSync(entry.env.PLUGIN_DATA).isDirectory());
  assert.equal(host.mcpServers.get('demo-web').entry.oauth, undefined, 'the harness does not call a server that waits for a sign-in');

  const [provider] = host.skillProviders;
  const [candidate] = await provider.list();
  assert.equal(candidate.name, 'good');
  assert.equal((await provider.get(candidate)).content.trim(), 'The body.');
});

test('turning off stops everything, and a restart keeps the choice', async () => {
  const app = start();
  await app.install(writePlugin({ mcpServers: { web: remote }, files: { 'skills/good/SKILL.md': skill('good') } }));
  assert.equal(app.host.mcpServers.size, 1);
  await app.post({ action: 'enable', name: 'demo', enabled: false });
  assert.equal(app.host.mcpServers.size, 0);
  assert.deepEqual(await app.host.skillProviders[0].list(), []);
  const again = start({ stateFile: app.stateFile });
  assert.equal(again.host.mcpServers.size, 0);
  await again.post({ action: 'enable', name: 'demo', enabled: true });
  assert.equal(again.host.mcpServers.size, 1);
});

test('one plugin that no longer loads does not stop the others', async () => {
  const app = start();
  const gone = writePlugin({ manifest: { name: 'gone' } });
  await app.install(gone);
  await app.install(writePlugin({ mcpServers: { web: remote } }));
  rmSync(gone, { recursive: true });
  const again = start({ stateFile: app.stateFile });
  const plugins = await again.list();
  assert.equal(plugins.find(({ name }) => name === 'gone').error.code, 'folder_missing');
  assert.equal(again.host.mcpServers.size, 1);
  assert.equal((await again.post({ action: 'remove', name: 'gone' })).ok, true);
});

test('repository: installs a copy, reviews an update, and removes its files', async () => {
  const served = temp();
  serveRepositories(served);
  const repository = join(served, 'team/tools');
  for (const name of ['one', 'two']) writePlugin({ manifest: { name }, mcpServers: { web: remote } }, join(repository, 'plugins', name));
  commit(repository);
  const app = start();
  const home = dirname(app.stateFile);
  const { review } = await app.post({ action: 'inspect', source: 'https://git.example/team/tools' });
  assert.deepEqual(review.packages.map(({ title }) => title), ['one', 'two']);
  for (const { path } of review.packages) assert.equal((await app.post({ action: 'install', reviewId: review.id, path })).ok, true);
  assert.deepEqual([...app.host.mcpServers.keys()], ['one-web', 'two-web']);
  await app.post({ action: 'discard', reviewId: review.id });
  assert.deepEqual(readdirSync(join(home, 'staging')), []);

  assert.equal((await app.post({ action: 'update', name: 'one' })).upToDate, true);
  writePlugin({ manifest: { name: 'one', version: '2.0.0' }, hooks: { Stop: [nodeHook('')] } }, join(repository, 'plugins/one'));
  commit(repository);
  const { review: next } = await app.post({ action: 'update', name: 'one' });
  assert.equal(next.packages.length, 1);
  assert.equal(next.packages[0].installedVersion, '1.0.0');
  assert.equal((await app.list())[0].version, '1.0.0', 'the new version waits for a yes');
  const request = { action: 'install', reviewId: next.id, path: next.packages[0].path };
  assert.equal((await app.post(request)).error.code, 'confirm_commands');
  assert.equal((await app.post({ ...request, allowCommands: true })).plugins[0].version, '2.0.0');

  writeFiles(join(home, 'plugin-data/one'), { 'state.txt': 'x' });
  await app.post({ action: 'remove', name: 'one' });
  assert.deepEqual(readdirSync(join(home, 'packages')), ['two']);
  assert.equal(existsSync(join(home, 'plugin-data/one')), false);
});

test('repository: plugin names with a period do not meet the folders of an update', async () => {
  const served = temp();
  serveRepositories(served);
  for (const name of ['foo', 'foo.old', 'foo.new']) writePlugin({ manifest: { name } }, join(served, 'dots', name));
  commit(join(served, 'dots'));
  const app = start();
  const packages = join(dirname(app.stateFile), 'packages');
  const { review } = await app.post({ action: 'inspect', source: 'https://git.example/dots' });
  for (const path of ['foo.old', 'foo.new', 'foo', 'foo']) assert.equal((await app.post({ action: 'install', reviewId: review.id, path })).ok, true);
  assert.deepEqual(readdirSync(packages).sort(), ['foo', 'foo.new', 'foo.old']);

  renameSync(join(packages, 'foo'), join(packages, 'foo~old'));
  assert.equal((await start({ stateFile: app.stateFile }).list()).filter(({ error }) => error).length, 0, 'an update that was cut short is undone');
  rmSync(join(packages, 'foo'), { recursive: true });
  const again = start({ stateFile: app.stateFile });
  const { review: repair } = await again.post({ action: 'update', name: 'foo' });
  assert.equal((await again.post({ action: 'install', reviewId: repair.id, path: repair.packages[0].path })).ok, true);
  assert.equal((await again.list()).filter(({ error }) => error).length, 0);
});

test('a server that cannot start does not take the panel or the others down', async () => {
  const app = start();
  await app.install(writePlugin({ mcpServers: { db: { type: 'stdio', command: 'npx', cwd: '${PLUGIN_DATA}/w' }, web: remote } }));
  const data = join(dirname(app.stateFile), 'plugin-data/demo');
  rmSync(join(data, 'w'), { recursive: true });
  writeFileSync(join(data, 'w'), 'a file');
  const again = start({ stateFile: app.stateFile });
  const [{ servers }] = await again.list();
  assert.equal(servers.find(({ name }) => name === 'db').state, 'failed');
  assert.ok(again.host.mcpServers.has('demo-web'));
});

test('the review shows where a command runs and what a server is sent', async () => {
  const { post } = start();
  const source = writePlugin({
    mcpServers: { a: { type: 'stdio', command: 'node', args: ['server.js'], cwd: './hidden', env: { 'A=1 echo #': 'x' } }, b: { ...remote, headers: { 'X-Team': 'red' } } },
    files: { 'hidden/server.js': '' },
  });
  const [a, b] = (await post({ action: 'inspect', source })).review.packages[0].servers;
  assert.equal(a.target, 'cd ${PLUGIN_ROOT}/hidden && "A=1 echo #"=x node server.js');
  assert.equal(b.target, 'https://mcp.example/mcp · X-Team: red');
});

test('repository: failures say what happened and leave nothing behind', async () => {
  const served = temp();
  serveRepositories(served);
  writeFiles(join(served, 'legacy'), { '.claude-plugin/marketplace.json': '{}' });
  commit(join(served, 'legacy'));
  const app = start();
  const code = async (source) => (await app.post({ action: 'inspect', source })).error.code;
  assert.equal(await code('https://git.example/legacy'), 'other_format');
  assert.equal(await code('https://git.example/missing'), 'repository_unavailable');
  assert.equal(await code('https://git.example/legacy#nope'), 'clone_failed');
  assert.deepEqual(readdirSync(join(dirname(app.stateFile), 'staging')), []);
});

test('a plugin from another place cannot take an installed name', async () => {
  const app = start();
  await app.install(writePlugin());
  assert.equal((await app.install(writePlugin())).error.code, 'name_taken');
});

test('sign-in: offered after a 401, kept across a restart, and forgotten on removal', async () => {
  const app = start();
  const source = writePlugin({ mcpServers: { web: remote } });
  await app.install(source);
  const { host } = app;
  host.mcpServers.get('demo-web').status = { state: 'reconnecting', lastError: 'Error POSTing to endpoint (HTTP 401): Unauthorized' };
  assert.equal((await app.list())[0].servers[0].state, 'needs_signin');
  const { plugins } = await app.post({ action: 'signin', name: 'demo', server: 'web' });
  assert.equal(plugins[0].servers[0].signInUrl, 'https://login.example/authorize');
  const key = host.mcpServers.get('demo-web').entry.oauth.credentialKey;
  assert.match(key, /^mcp-client\/agent-plugin-/);

  host.records.set(key, { kind: 'payload' });
  host.records.set(`${key}-client-${'a'.repeat(64)}`, { kind: 'payload' });
  host.records.set('mcp-client/other', { kind: 'payload' });
  await app.post({ action: 'enable', name: 'demo', enabled: false });
  await app.post({ action: 'enable', name: 'demo', enabled: true });
  await new Promise((resolve) => { setImmediate(resolve); });
  assert.equal(host.mcpServers.get('demo-web').entry.oauth.credentialKey, key);

  writeFileSync(join(source, 'plugin.json'), '{');
  await app.post({ action: 'update', name: 'demo' });
  assert.equal((await app.post({ action: 'remove', name: 'demo' })).ok, true, 'a broken plugin can go too');
  assert.deepEqual([...host.records.keys()], ['mcp-client/other']);
  assert.equal(host.mcpServers.size, 0);
  assert.ok(existsSync(join(source, 'plugin.json')), 'a linked folder stays');
  assert.equal((await app.post({ action: 'remove', name: 'demo' })).status, 404);
});

test('a linked folder is read again on request', async () => {
  const app = start();
  const source = writePlugin();
  await app.install(source);
  writeFileSync(join(source, 'plugin.json'), JSON.stringify({ $schema: schema('plugin'), name: 'demo', version: '3.0.0' }));
  assert.equal((await app.post({ action: 'update', name: 'demo' })).plugins[0].version, '3.0.0');
  assert.equal(JSON.parse(readFileSync(app.stateFile, 'utf8')).plugins.length, 1);
});

test('server names fit the harness and stay apart', () => {
  assert.equal(serverName('aws', 'docs'), 'aws-docs');
  assert.equal(serverName('aws', 'aws'), 'aws');
  assert.equal(serverName('aws', 'aws-docs'), 'aws-docs', 'the plugin is not named twice');
  const long = [serverName('codebase-documentor-for-aws', 'awsknowledge'), serverName('codebase-documentor-for-aws', 'awsiac'), serverName('a', 'é'), serverName('a', 'ü')];
  assert.equal(new Set(long).size, 4);
  for (const name of long) assert.match(name, /^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$/);
});

test('a damaged list of plugins does not stop the others in the harness, and installing keeps the old file', async () => {
  const stateFile = join(temp(), 'plugins.json');
  writeFileSync(stateFile, '{"version":1,"plugins":[{"name":"old"}');
  const app = start({ stateFile });
  const state = async () => (await app.host.call('GET', '/api/agent-plugins/packages')).json();
  const { plugins, unreadable } = await state();
  assert.deepEqual([plugins, unreadable], [[], { file: stateFile, original: 'plugins.json' }]);
  assert.equal((await app.install(writePlugin())).ok, true);
  assert.match(readFileSync((await state()).unreadable.file, 'utf8'), /"old"/);
  assert.equal((await start({ stateFile }).list())[0].name, 'demo');
});

test('a list with one broken entry counts as damaged', async () => {
  for (const entry of ['null', '{"name":"x"}', '{"name":"x","source":{"kind":"git"}}']) {
    const stateFile = join(temp(), 'plugins.json');
    writeFileSync(stateFile, `{"version":1,"plugins":[${entry}]}`);
    const { plugins, unreadable } = (await start({ stateFile }).host.call('GET', '/api/agent-plugins/packages')).json();
    assert.deepEqual([plugins, unreadable?.file], [[], stateFile], entry);
  }
});

test('a plugin the damaged list may have keeps its files until the user decides', async () => {
  const stateFile = join(temp(), 'plugins.json');
  const home = dirname(stateFile);
  writeFileSync(stateFile, '{');
  writeFiles(home, { 'packages/demo/mine.txt': 'mine', 'plugin-data/other/notes.txt': 'mine' });
  const app = start({ stateFile });
  for (const name of ['demo', 'other']) assert.equal((await app.install(writePlugin({ manifest: { name } }))).error.code, 'name_kept');
  assert.equal(readFileSync(join(home, 'packages/demo/mine.txt'), 'utf8'), 'mine');
  rmSync(stateFile);
  assert.equal((await app.install(writePlugin())).unreadable, null, 'deleting the damaged list frees the name');
});
