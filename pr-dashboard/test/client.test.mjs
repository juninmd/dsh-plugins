import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { findAll, loadClient, textOf } from '../../test/support/client.mjs';

const pull = { id: 'github:h:a/b#1', provider: 'github', hostId: 'h', hostLabel: 'GH', repo: 'a/b', number: 1, title: 'Add it', url: 'https://github.com/a/b/pull/1', status: 'checks_failing', checks: 'failing' };
const event = (kind, second) => ({ kind, at: `2026-12-24T10:00:0${second}.000Z`, itemId: pull.id, title: pull.title, url: pull.url, repo: pull.repo, number: 1, provider: 'github', author: 'ana' });

let client;
/** A browser with its storage and notifications, over a Host that answers `state.events`. */
async function open(state, stored = {}, lists = {}) {
  const items = new Map(Object.entries(stored).map(([key, value]) => [`pr-dashboard:${key}`, value]));
  globalThis.localStorage = { getItem: (key) => items.get(key) ?? null, setItem: (key, value) => items.set(key, value) };
  const shown = [];
  globalThis.Notification = class { static permission = 'granted'; constructor(title, options) { shown.push([title, options.tag]); } };
  globalThis.fetch = async () => new Response(JSON.stringify({ ok: true, hosts: [{ id: 'h', provider: 'github', label: 'GH', error: null }], authored: [pull], reviewRequested: [], ...lists, errors: [], truncated: {}, events: state.events, fetchedAt: '2026-12-24T10:00:00Z' }));
  client = await loadClient('pr-dashboard');
  return { shown, items };
}
const icon = async () => findAll(await client.renderSlot('sidebar.panellist', {}), ({ props }) => props.role === 'img').length;
afterEach(() => {
  client.dispose();
  delete globalThis.localStorage;
  delete globalThis.Notification;
});

test('what happened before the first visit is not news', async () => {
  const { shown } = await open({ events: [event('approved', 1)] }, { notify: 'on' });
  assert.equal(await icon(), 0);
  assert.deepEqual(shown, []);
  assert.doesNotMatch(textOf(await client.renderPanel()), /New since/);
});

test('news marks the sidebar until the panel shows it, and notifies only once', async () => {
  const { shown, items } = await open({ events: [event('checks_failed', 3), event('review_requested', 2), event('approved', 1)] }, { notify: 'on', opened: event('', 1).at, notified: event('', 2).at });
  assert.equal(await icon(), 1);
  assert.equal(shown.length, 1);
  const text = textOf(await client.renderPanel());
  assert.match(text, /New since your last visit CI failed Add it a\/b #1 ana asked for your review/);
  assert.equal(items.get('pr-dashboard:opened'), event('', 3).at);
  assert.equal(await icon(), 0);
  assert.equal(shown.length, 1);
});

test('no notification without the choice of the user', async () => {
  const { shown } = await open({ events: [event('approved', 1)] }, { opened: '', notified: '' });
  await icon();
  assert.deepEqual(shown, []);
  findAll(await client.renderPanel(), (node) => node.type === 'button' && textOf(node.children).trim() === 'Servers')[0].props.onClick();
  const [box] = findAll(await client.renderPanel(), ({ props }) => props.type === 'checkbox');
  assert.equal(box.props.checked, false);
  box.props.onChange({ target: { checked: true } });
  assert.equal(findAll(await client.renderPanel(), ({ props }) => props.type === 'checkbox')[0].props.checked, true);
});

test('the CI badge takes the place of the merge state that repeats it', async () => {
  await open({ events: [] });
  const badges = findAll(await client.renderPanel('pt'), ({ props }) => props.className === 'prd-badge').map((badge) => textOf([badge]).trim());
  assert.deepEqual(badges, ['CI falhou']);
});

const many = [
  { title: 'Botão da navegação', status: 'ready', checks: 'passing' }, { title: 'Fix login', status: 'checks_failing', checks: 'failing' },
  { title: 'Update docs', repo: 'a/docs', status: 'conflict', checks: 'failing' }, { title: 'Try it', isDraft: true, status: 'draft' },
  { title: 'Menu', repo: 'a/docs', status: 'ready', reviewDecision: 'changes_requested' }, { title: 'Old', hostId: 'other', status: 'behind', author: 'ana' },
].map((fields, index) => ({ ...pull, checks: null, ...fields, id: `p${index}`, number: index + 10 }));
const titles = (tree) => findAll(tree, ({ props }) => props.className === 'prd-rowTitle').map((link) => textOf([link]).trim());
const chips = (tree) => findAll(tree, ({ props }) => 'aria-pressed' in props);
const chip = (tree, text) => findAll(tree, ({ props }) => props.className === 'prd-chip').find((node) => textOf([node]).includes(text));
const field = (tree, type) => findAll(tree, (node) => node.type === type && String(node.props.className).includes('prd-input'))[0];

test('a long list can be searched and narrowed to a repository and a state', async () => {
  await open({ events: [] }, {}, { authored: many });
  const show = () => client.renderPanel();
  assert.deepEqual(chips(await show()).map((node) => textOf([node]).replace(/\s+/g, ' ').trim()), ['Ready to merge 2', 'CI failing 2', 'Conflicts 1', 'Changes requested 1', 'Drafts 1']);
  for (const [search, expected] of [['botao NAVEG', ['Botão da navegação']], ['#11', ['Fix login']], ['ana', ['Old']], ['a/b#13', ['Try it']], ['GH', []], ['a/docs', ['Update docs', 'Menu']]]) {
    field(await show(), 'input').props.onChange({ target: { value: search } });
    assert.deepEqual(titles(await show()), expected, search);
  }
  chip(await show(), 'CI failing').props.onClick();
  assert.deepEqual(titles(await show()), ['Update docs']);
  assert.match(textOf(await show()), /1 of 6/);
  chip(await show(), 'Clear').props.onClick();
  assert.equal(titles(await show()).length, 6);

  const options = findAll([field(await show(), 'select')], (node) => node.type === 'option').map((node) => textOf([node]).trim());
  assert.deepEqual(options, ['All repositories', 'a/b (3)', 'a/b (1)', 'a/docs (2)'], 'the same name on two servers is two repositories');
  field(await show(), 'select').props.onChange({ target: { value: 'other a/b' } });
  assert.deepEqual(titles(await show()), ['Old']);
  field(await show(), 'input').props.onChange({ target: { value: 'zzz' } });
  assert.match(textOf(await show()), /No pull request matches these filters/);
});

test('a short list has no filter, and the other list keeps the one chosen', async () => {
  await open({ events: [] }, {}, { authored: many, reviewRequested: [pull] });
  const tree = await client.renderPanel();
  assert.equal(findAll(tree, ({ props }) => props.role === 'search').length, 1);
  field(tree, 'select').props.onChange({ target: { value: 'h a/docs' } });
  const selects = findAll(await client.renderPanel(), (node) => node.type === 'select');
  assert.deepEqual(selects.map(({ props }) => props.value), ['h a/docs', 'h a/docs']);
  assert.match(textOf([selects[1]]), /a\/docs \(0\)/, 'the menu says which repository hides the list');
});
