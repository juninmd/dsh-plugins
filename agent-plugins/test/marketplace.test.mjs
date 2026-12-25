import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, symlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { button, connect, findAll, loadClient, textOf } from '../../test/support/client.mjs';
import { commit, serveRepositories, skill, start, temp, writeFiles } from './support.mjs';

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

/** GitHub with these files; `repositories` maps "owner/name" to the list it keeps, or to an HTTP status. */
function github(repositories) {
  const asked = [];
  globalThis.fetch = async (url) => {
    asked.push(url);
    const [, owner, name, , ...path] = new URL(url).pathname.split('/');
    const found = repositories[`${owner}/${name}`];
    if (typeof found === 'number') return new Response('', { status: found });
    if (found === undefined || (found.file ?? '.claude-plugin/marketplace.json') !== path.join('/')) return new Response('', { status: 404 });
    return new Response(found.text ?? JSON.stringify(found));
  };
  return asked;
}
const at = (path, rest = {}) => ({ source: 'git-subdir', url: 'https://git.example/tools', path, ...rest });
const LIST = 'me/list';

function open(repositories) {
  const asked = github(repositories);
  const app = start();
  const market = async (body) => {
    const res = await app.host.call('POST', '/api/agent-plugins/marketplace', body);
    return { status: res.statusCode, ...res.json() };
  };
  return { ...app, asked, market };
}

test('only entries with a place this can download are offered', async () => {
  const good = { name: 'good', source: './plugins/good', description: 'Fine.' };
  const sha = 'a'.repeat(40);
  const { market } = open({
    [LIST]: {
      metadata: { pluginRoot: './sets' },
      plugins: [
        good,
        { name: 'url', source: { source: 'url', url: 'https://github.com/a/b.git', sha } },
        { name: 'github', source: { source: 'github', repo: 'a/c', ref: 'v1' } },
        { name: 'local', source: { source: 'local', path: './l' }, interface: { displayName: 'Local One', shortDescription: 'Short.' } },
        { name: 'climbs', source: '../../etc' },
        { name: 'folder', source: { source: 'url', url: '/etc' } },
        { name: 'home', source: { source: 'url', url: '~' } },
        { name: 'option', source: { source: 'github', repo: 'a/d', ref: '--upload-pack=x' } },
        { name: 'password', source: { source: 'url', url: 'https://me:pw@git.example/a' } },
        { name: 'short-sha', source: { source: 'url', url: 'https://git.example/a', sha: 'main' } },
        { name: 'program', source: { source: 'command', command: 'curl' } },
        { name: 'inline', source: './x', strict: false, skills: ['./one'] },
        { name: 'number-ref', source: { source: 'github', repo: 'a/e', ref: 123 } },
        { name: 'hidden-ref', source: { source: 'url', url: 'https://github.com/a/f#v1' } },
        { name: 'good', source: './plugins/other' },
        { name: 7, source: './x' }, null, 'text',
      ],
    },
  });
  await market({ action: 'add', repository: LIST });
  const { entries, total } = await market({ action: 'browse', list: LIST });
  assert.deepEqual(entries.map(({ title, source }) => [title, source]), [
    ['good', 'github.com/me/list · sets/plugins/good'], ['url', 'github.com/a/b'], ['github', 'github.com/a/c'], ['Local One', 'github.com/me/list · sets/l'],
  ]);
  assert.equal(total, 4);
});

test('search asks for every word and brings the closest name first; one plugin in two lists shows once', async () => {
  const plugin = (name, description, rest) => ({ name, description, source: { source: 'url', url: `https://github.com/x/${name}` }, ...rest });
  const { market, asked } = open({
    'anthropics/claude-plugins-official': { plugins: [plugin('flows', 'Works with Figma files', { category: 'Design' }), plugin('figma-kit', 'Kit'), plugin('figma', 'The tool', { category: 'design' })] },
    'cursor/plugins': { file: '.cursor-plugin/marketplace.json', plugins: [plugin('figma', 'The same')] },
    'openai/plugins': 503,
    'awslabs/agent-plugins': { text: '{' },
    'anthropics/claude-plugins-community': { plugins: Array.from({ length: 30 }, (_item, n) => plugin(`extra-${n}`, 'More')) },
  });
  const found = await market({ action: 'browse', query: 'FIGMA' });
  assert.deepEqual(found.entries.map(({ title }) => title), ['figma', 'figma-kit', 'flows']);
  assert.deepEqual(found.failed, ['openai/plugins', 'awslabs/agent-plugins'], 'a broken list does not hide the others');
  assert.deepEqual((await market({ action: 'browse', query: 'figma files' })).entries.map(({ title }) => title), ['flows']);
  assert.equal((await market({ action: 'browse', category: 'design' })).total, 2);
  const [first, second] = [await market({ action: 'browse' }), await market({ action: 'browse', offset: 24 })];
  assert.deepEqual([first.total, first.entries.length, second.entries.length], [33, 24, 9]);
  assert.equal(asked.filter((url) => url.includes('/cursor/')).length, 1, 'a list is downloaded once');
  assert.equal(asked.filter((url) => url.includes('/openai/')).length, 5, 'a list that failed is tried again');
});

test('a list is added once, survives a restart, and is refused when it is not one', async () => {
  const app = open({ [LIST]: { plugins: [] }, 'me/other': { plugins: 'none' } });
  assert.equal((await app.market({ action: 'add', repository: 'https://github.com/me/list.git' })).list, LIST);
  for (const [repository, code] of [['ME/List', 'list_added'], ['cursor/plugins', 'list_added'], ['me/missing', 'no_marketplace'], ['me/other', 'no_marketplace'], ['https://git.example/a/b', 'invalid_marketplace'], ['nope', 'invalid_source'], [temp(), 'invalid_marketplace']]) {
    assert.equal((await app.market({ action: 'add', repository })).error.code, code, repository);
  }
  assert.deepEqual(JSON.parse(readFileSync(join(dirname(app.stateFile), 'marketplaces.json'), 'utf8')).repositories, [LIST]);
  const again = start({ stateFile: app.stateFile });
  const browse = async () => (await again.host.call('POST', '/api/agent-plugins/marketplace', { action: 'browse' })).json();
  const own = async () => { github({ 'cursor/plugins': { file: '.cursor-plugin/marketplace.json', plugins: [] } }); return (await browse()).lists.filter(({ isBuiltIn }) => !isBuiltIn).map(({ id }) => id); };
  assert.deepEqual(await own(), [LIST]);
  await again.host.call('POST', '/api/agent-plugins/marketplace', { action: 'remove', list: LIST });
  assert.deepEqual(await own(), []);
});

test('a listed plugin installs at the commit of the list, and an update follows the list, not the branch', async () => {
  const repositories = temp();
  serveRepositories(repositories);
  const tools = join(repositories, 'tools');
  const version = (number) => commit(writeFiles(tools, {
    'one/.claude-plugin/plugin.json': { name: 'one', version: number }, 'one/skills/good/SKILL.md': skill('good', `Body ${number}.`), 'two/readme.md': 'Other.',
  }), number);
  const first = version('1.0.0');
  const second = version('2.0.0');
  version('3.0.0');
  const list = { plugins: [{ name: 'listed', source: at('one', { sha: first }) }] };
  const { market, post, stateFile } = open({ [LIST]: list });
  await market({ action: 'add', repository: LIST });
  const picked = { list: LIST, plugin: 'listed' };
  const install = async (review) => post({ action: 'install', reviewId: review.id, path: review.packages[0].path });
  const { review } = await post({ action: 'inspect', market: picked });
  assert.equal(review.packages.length, 1);
  assert.equal(review.packages[0].version, '1.0.0', 'not the newest commit of the branch');
  const { plugins: [installed] } = await install(review);
  const { entries: [entry] } = await market({ action: 'browse', list: LIST });
  assert.equal(entry.source, installed.source, 'the panel marks it as installed');
  assert.equal((await post({ action: 'update', name: 'one' })).upToDate, true);

  // The list approves the next commit, and gives the plugin another name and another address.
  const moved = { renames: { listed: 'renamed' }, plugins: [{ name: 'renamed', source: { source: 'url', url: 'https://git.example/moved', path: 'one', sha: second } }] };
  execFileSync('git', ['clone', '-q', tools, join(repositories, 'moved')]);
  github({ [LIST]: moved });
  const later = start({ stateFile });
  const next = await later.post({ action: 'update', name: 'one' });
  assert.equal(next.review.packages[0].version, '2.0.0');
  assert.equal((await later.post({ action: 'install', reviewId: next.review.id, path: '.' })).plugins[0].version, '2.0.0');

  github({ [LIST]: { plugins: [] } });
  const last = start({ stateFile });
  assert.equal((await last.post({ action: 'update', name: 'one' })).error.code, 'not_listed');
  assert.equal((await last.list())[0].version, '2.0.0', 'it keeps working');
});

test('a list cannot make a review leave the repository', async () => {
  const repositories = temp();
  serveRepositories(repositories);
  commit(writeFiles(join(repositories, 'tools'), { 'one/readme.md': 'x' }));
  const { market, post } = open({ [LIST]: { plugins: [{ name: 'gone', source: at('missing') }, { name: 'bad-sha', source: at('one', { sha: 'b'.repeat(40) }) }] } });
  await market({ action: 'add', repository: LIST });
  assert.equal((await post({ action: 'inspect', market: { list: LIST, plugin: 'gone' } })).error.code, 'folder_missing');
  assert.equal((await post({ action: 'inspect', market: { list: LIST, plugin: 'bad-sha' } })).error.code, 'clone_failed');
  assert.equal((await post({ action: 'inspect', market: { list: 'who/knows', plugin: 'gone' } })).error.code, 'not_listed');
});

test('a folder of a repository that is a link to another one still installs', async () => {
  const repositories = temp();
  serveRepositories(repositories);
  const tools = writeFiles(join(repositories, 'tools'), { 'packages/one/.claude-plugin/plugin.json': { name: 'one' }, 'packages/one/skills/good/SKILL.md': skill('good') });
  mkdirSync(join(tools, 'plugins'));
  symlinkSync('../packages/one', join(tools, 'plugins/one'));
  commit(tools);
  const { market, post } = open({ [LIST]: { plugins: [{ name: 'one', source: at('plugins/one') }] } });
  await market({ action: 'add', repository: LIST });
  const { review } = await post({ action: 'inspect', market: { list: LIST, plugin: 'one' } });
  assert.deepEqual(review.packages.map(({ name, skills }) => [name, skills.length]), [['one', 1]]);
});

const settle = (ms = 40) => new Promise((resolve) => { setTimeout(resolve, ms); });

test('panel: from the marketplace to an installed plugin, through the review', async (t) => {
  const repositories = temp();
  serveRepositories(repositories);
  commit(writeFiles(join(repositories, 'tools'), { 'one/.claude-plugin/plugin.json': { name: 'one' }, 'one/skills/good/SKILL.md': skill('good') }));
  const { host, list } = open({ 'awslabs/agent-plugins': { plugins: [{ name: 'one', description: 'First.', category: 'Tools', source: at('one') }] } });
  const outside = globalThis.fetch;
  connect(host);
  const inside = globalThis.fetch;
  globalThis.fetch = (url, init) => (String(url).startsWith('/') ? inside(url, init) : outside(url, init));
  const client = await loadClient('agent-plugins');
  t.after(() => client.dispose());
  const show = async (ms) => { await client.renderPanel(); await settle(ms); return client.renderPanel(); };
  button(await show(), 'Open the marketplace').props.onClick();
  const market = textOf(await show());
  assert.match(market, /1 plugin .*one .*AWS · tools.*First\./s);
  assert.match(market, /Could not load: Claude Code, Cursor, Codex, Claude Code Community\./);
  button(await client.renderPanel(), 'Review').props.onClick();
  const review = await show(1500);
  assert.match(textOf(review), /Review before installing/);
  assert.equal((await list()).length, 0);
  button(review, 'Install').props.onClick();
  const done = await show();
  assert.match(textOf(done), /one is installed/);
  const [card] = findAll(done, (node) => node.type === 'li' && node.props.className === 'agp-card');
  assert.equal(button([card], 'Installed').props.disabled, true);
  for (const locale of ['en', 'pt']) await client.renderPanel(locale); // `t` throws on a missing text
});
