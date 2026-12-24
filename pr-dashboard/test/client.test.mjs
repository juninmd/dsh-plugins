import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { findAll, loadClient, textOf } from '../../test/support/client.mjs';

const pull = { id: 'github:h:a/b#1', provider: 'github', hostId: 'h', hostLabel: 'GH', repo: 'a/b', number: 1, title: 'Add it', url: 'https://github.com/a/b/pull/1', status: 'checks_failing', checks: 'failing' };
const event = (kind, second) => ({ kind, at: `2026-12-24T10:00:0${second}.000Z`, itemId: pull.id, title: pull.title, url: pull.url, repo: pull.repo, number: 1, provider: 'github', author: 'ana' });

let client;
/** A browser with its storage and notifications, over a Host that answers `state.events`. */
async function open(state, stored = {}) {
  const items = new Map(Object.entries(stored).map(([key, value]) => [`pr-dashboard:${key}`, value]));
  globalThis.localStorage = { getItem: (key) => items.get(key) ?? null, setItem: (key, value) => items.set(key, value) };
  const shown = [];
  globalThis.Notification = class { static permission = 'granted'; constructor(title, options) { shown.push([title, options.tag]); } };
  globalThis.fetch = async () => new Response(JSON.stringify({ ok: true, hosts: [{ id: 'h', provider: 'github', label: 'GH', error: null }], authored: [pull], reviewRequested: [], errors: [], truncated: {}, events: state.events, fetchedAt: '2026-12-24T10:00:00Z' }));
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
