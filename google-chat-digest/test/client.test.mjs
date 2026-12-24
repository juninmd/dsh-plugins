import test from 'node:test';
import assert from 'node:assert/strict';
import { button, findAll, loadClient, textOf } from '../../test/support/client.mjs';

const DIGEST = {
  id: 'd1', from: '2026-12-24T09:00:00Z', to: '2026-12-24T13:00:00Z', messageCount: 8, incomplete: false, headline: 'Deploy adiado',
  topics: [{
    emoji: '🚨', title: 'Fila', priority: 'high', summary: '**Bruno** achou', actions: ['aprovar'],
    media: [{ kind: 'image', name: 'a.png', url: 'https://drive.google.com/open?id=1', thumb: 'https://drive.google.com/thumbnail?id=1' }],
    sources: [{ conversation: 'Ana', direct: true, url: 'https://chat.google.com/dm/S' }],
  }],
};
const hostState = (over = {}) => ({
  ok: true, account: { state: 'connected', clientId: 'x', signInUrl: null, error: null }, times: ['09:00', '13:00', '18:00'],
  nextRunAt: '2026-12-24T18:00:00Z', coveredUntil: DIGEST.to, running: false, error: null, unread: true, digests: [{ id: 'd1', to: DIGEST.to, topicCount: 1 }], ...over,
});

async function setup(t, state) {
  const posts = [];
  const keys = new Set();
  const body = {};
  globalThis.document = {
    activeElement: null,
    body,
    addEventListener: (_type, listener) => keys.add(listener),
    removeEventListener: (_type, listener) => keys.delete(listener),
  };
  const escape = (target) => { for (const listener of keys) listener({ key: 'Escape', target }); };
  globalThis.fetch = async (url, init) => {
    if (init.body) posts.push(JSON.parse(init.body));
    return Response.json(url.includes('/digest?') ? { ok: true, digest: DIGEST } : state);
  };
  const client = await loadClient('google-chat-digest');
  t.after(() => client.dispose());
  /** What pressing the sidebar row does. */
  const press = async () => {
    client.layout.selectPanel('google-chat-digest');
    await new Promise((resolve) => { setImmediate(resolve); });
  };
  return { client, posts, press, escape, body };
}

test('the button opens and closes the sidebar and leaves the center as it was', async (t) => {
  const { client, press, posts } = await setup(t, hostState());
  client.layout.selectPanel('plugins');
  assert.deepEqual(await client.renderSlot('shell.overlay', {}, 'pt'), []);
  await press();
  assert.equal(client.layout.panelInfo.getSnapshot().activePanelId, 'plugins');
  const tree = await client.renderSlot('shell.overlay', {}, 'pt');
  const text = textOf(tree);
  for (const part of ['Deploy adiado', '🚨', 'Fila', 'Pede atenção', '**Bruno** achou', 'aprovar', 'a.png', 'Direta: Ana']) assert.ok(text.includes(part), part);
  assert.deepEqual(posts, [{ action: 'seen', id: 'd1' }]);
  for (const link of findAll(tree, (node) => node.type === 'a')) assert.equal(link.props.rel, 'noopener noreferrer');
  await press();
  assert.deepEqual(await client.renderSlot('shell.overlay', {}, 'pt'), []);
});

test('Escape closes the sidebar, also when the focus was lost with a screen, but not from the chat', async (t) => {
  const { client, press, escape, body } = await setup(t, hostState());
  await press();
  await client.renderSlot('shell.overlay');
  escape({ closest: () => null });
  assert.equal((await client.renderSlot('shell.overlay')).length, 1);
  escape(body);
  assert.deepEqual(await client.renderSlot('shell.overlay'), []);
});

test('the row shows a dot only for a digest that was not opened', async (t) => {
  const { client } = await setup(t, hostState());
  const [dot] = await client.renderSlot('sidebar.panellist.trailing', {}, 'pt');
  assert.equal(dot.props['aria-label'], 'Resumo novo');
  const seen = await setup(t, hostState({ unread: false }));
  assert.deepEqual(await seen.client.renderSlot('sidebar.panellist.trailing'), []);
});

test('a signed-out account shows the setup, and then the sign-in link', async (t) => {
  const account = { state: 'signed_out', clientId: null, signInUrl: null, error: null };
  const first = await setup(t, hostState({ account, digests: [], coveredUntil: null }));
  const tree = await first.client.renderPanel('pt');
  assert.equal(button(tree, 'Continuar').props.disabled, true);
  assert.ok(findAll(tree, (node) => node.type === 'a')[0].props.href.includes('clientType=desktop'));
  const second = await setup(t, hostState({ account: { ...account, signInUrl: 'https://accounts.google.com/x' }, digests: [] }));
  const [link] = findAll(await second.client.renderPanel('pt'), (node) => node.type === 'a');
  assert.equal(link.props.href, 'https://accounts.google.com/x');
});

test('a failed run is explained in the panel', async (t) => {
  const { client } = await setup(t, hostState({ error: { code: 'model_failed', message: 'no credit' } }));
  const [alert] = findAll(await client.renderPanel('pt'), (node) => node.props.role === 'alert');
  assert.equal(textOf([alert]), 'O modelo não respondeu: no credit');
});
