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
const pendingItem = (over = {}) => ({ id: 'd1:0:0', text: 'aprovar', to: DIGEST.to, topic: 'Fila', emoji: '🚨', priority: 'high', sources: DIGEST.topics[0].sources, ...over });
const hostState = (over = {}) => ({
  ok: true, account: { state: 'connected', clientId: 'x', signInUrl: null, error: null }, times: ['09:00', '13:00', '18:00'],
  nextRunAt: '2026-12-24T18:00:00Z', coveredUntil: DIGEST.to, running: false, error: null, unread: true, digests: [{ id: 'd1', to: DIGEST.to, topicCount: 1 }], pending: [pendingItem()], done: [], ...over,
  pendingCount: (over.pending ?? [0]).length + (over.hidden ?? 0), doneIds: (over.done ?? []).map(({ id }) => id),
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

const boxes = (tree) => findAll(tree, (node) => node.props.type === 'checkbox');

test('the pending items of every digest are one list, and a tick tells the Host', async (t) => {
  const { client, posts } = await setup(t, hostState({ unread: false, pending: [pendingItem(), pendingItem({ id: 'd0:2:1', text: 'enviar guia', priority: 'normal', topic: 'Checkout' })], done: [pendingItem({ id: 'd0:0:0', text: 'comprar bolo' })] }));
  const tree = await client.renderPanel('pt');
  const [, tab] = findAll(tree, (node) => node.props.role === 'tab');
  assert.equal(textOf([tab]).replace(/\s+/g, ' '), 'Pendências 2');
  tab.props.onClick();
  const list = await client.renderPanel('pt');
  const text = textOf(list);
  for (const part of ['aprovar', '🚨 Fila', 'Pede atenção', 'enviar guia', 'Checkout', 'Direta: Ana', 'Feitas (1)', 'comprar bolo']) assert.ok(text.includes(part), part);
  assert.doesNotMatch(text, /Deploy adiado/, 'the digest is on the other tab');
  assert.deepEqual(boxes(list).map(({ props }) => props.checked), [false, false, true]);
  boxes(list)[1].props.onChange({ target: { checked: true } });
  boxes(list)[2].props.onChange({ target: { checked: false } });
  assert.deepEqual(posts, [{ action: 'done', id: 'd0:2:1', isDone: true }, { action: 'done', id: 'd0:0:0', isDone: false }]);
});

test('a list longer than what came says so', async (t) => {
  const { client } = await setup(t, hostState({ hidden: 40 }));
  const [, tab] = findAll(await client.renderPanel('pt'), (node) => node.props.role === 'tab');
  assert.match(textOf([tab]), /41/);
  tab.props.onClick();
  assert.match(textOf(await client.renderPanel('pt')), /Mostrando 1 de 41/);
});

test('a digest shows which of its items are done', async (t) => {
  const open = await setup(t, hostState());
  assert.deepEqual(boxes(await open.client.renderPanel('pt')).map(({ props }) => props.checked), [false]);
  const done = await setup(t, hostState({ pending: [], done: [pendingItem()] }));
  const tree = await done.client.renderPanel('pt');
  assert.deepEqual(boxes(tree).map(({ props }) => props.checked), [true]);
  findAll(tree, (node) => node.props.role === 'tab')[1].props.onClick();
  assert.match(textOf(await done.client.renderPanel('pt')), /Nada pendente/);
});

test('a damaged file of digests is announced with its place', async (t) => {
  const { client, press } = await setup(t, hostState({ unreadable: { file: '/data/digests.json.unreadable-1', original: 'digests.json' } }));
  await press();
  const [notice] = findAll(await client.renderSlot('shell.overlay', {}, 'pt'), (node) => node.props.role === 'alert');
  assert.match(textOf([notice]), /Nada foi apagado.*\/data\/digests\.json\.unreadable-1/);
});
