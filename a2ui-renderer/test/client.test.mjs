import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { apply } from '../index.js';
import { createHost } from '../../test/support/host.mjs';
import { button, connect, findAll, loadClient, textOf } from '../../test/support/client.mjs';

const stateFile = () => join(mkdtempSync(join(tmpdir(), 'a2ui-')), 'surfaces.json');

async function open(components, dataModel = {}, options) {
  const host = createHost(options);
  apply(host.ctx, { stateFile: stateFile() });
  connect(host);
  const res = await host.call('POST', '/api/a2ui/messages', { messages: [
    { version: 'v1.0', createSurface: { surfaceId: 's1', dataModel } },
    { version: 'v1.0', updateComponents: { surfaceId: 's1', rootId: 'root', components } },
  ] });
  assert.equal(res.statusCode, 200, res.body);
  return { host, client: await loadClient('a2ui-renderer') };
}

const byClass = (tree, name) => findAll(tree, (node) => String(node.props.className ?? '').split(' ').includes(name));

test('editing a field inside a list sends the agent a list, not an object with numeric keys', async () => {
  const { host, client } = await open([
    { id: 'root', component: 'Column', children: ['name', 'send'] },
    { id: 'name', component: 'TextField', value: { path: '/items/0/name' } },
    { id: 'send', component: 'Button', label: 'Send', action: { name: 'save', context: { items: { path: '/items' } } } },
  ], { items: [{ name: 'old' }, { name: 'kept' }] });
  const [input] = findAll(await client.renderPanel(), (node) => node.type === 'input');
  input.props.onChange({ target: { value: 'new' } });
  button(await client.renderPanel(), 'Send').props.onClick();
  await client.renderPanel();
  const { actions } = JSON.parse(await host.tools.get('a2ui_actions').execute({}, {}));
  assert.deepEqual(actions[0].context.items, [{ name: 'new' }, { name: 'kept' }]);
  client.dispose();
});

test('a component that contains itself does not freeze the panel', async () => {
  const { client } = await open([
    { id: 'root', component: 'Column', children: ['title', 'loop'] },
    { id: 'title', component: 'Text', text: 'Still here' },
    { id: 'loop', component: 'Card', children: ['root', 'loop'] },
  ]);
  assert.match(textOf(await client.renderPanel()), /Still here/);
  client.dispose();
});

test('children shared at every level stop at the node budget', async () => {
  const levels = Array.from({ length: 40 }, (_unused, i) => ({ id: `c${i}`, component: 'Column', children: [`c${i + 1}`, `c${i + 1}`] }));
  const { client } = await open([{ id: 'root', component: 'Column', children: ['c0'] }, ...levels]);
  assert.ok(byClass(await client.renderPanel(), 'a2ui-stack').length <= 2001);
  client.dispose();
});

test('a progress bar reads fractions when no max is given', async () => {
  const { client } = await open([
    { id: 'root', component: 'Column', children: ['half', 'percent', 'declared'] },
    { id: 'half', component: 'ProgressBar', value: 0.5 },
    { id: 'percent', component: 'ProgressBar', value: 65 },
    { id: 'declared', component: 'ProgressBar', value: 1, max: 4 },
  ]);
  const bars = byClass(await client.renderPanel(), 'a2ui-progressBar');
  assert.deepEqual(bars.map((bar) => bar.props.style.width), ['50%', '65%', '25%']);
  client.dispose();
});

test('an unsafe image address is replaced by a warning, and a bad binding by its fallback', async () => {
  const { client } = await open([
    { id: 'root', component: 'Column', children: ['img', 'txt'] },
    { id: 'img', component: 'Image', url: 'javascript:alert(1)' },
    { id: 'txt', component: 'Text', text: { path: 'no-slash' } },
  ]);
  const tree = await client.renderPanel('pt');
  assert.equal(findAll(tree, (node) => node.type === 'img').length, 0);
  assert.match(textOf(tree), /URL insegura bloqueada/);
  client.dispose();
});

const rowOf = (answer) => ({ phase: 'result', block: { content: [{ type: 'text', text: answer }] }, sessionId: 'chat-1' });

test('the chat row draws the surface, and a click answers in that chat with the form values', async () => {
  const sent = [];
  const { host, client } = await open([], {}, { sessions: { async prompt(request) { sent.push(request); } } });
  const answer = await host.tools.get('a2ui_render').execute({ messages: [
    { createSurface: { surfaceId: 'ask', title: 'Deploy', dataModel: { note: '' } } },
    { updateComponents: { surfaceId: 'ask', components: [
      { id: 'root', component: 'Column', children: ['note', 'ok'] },
      { id: 'note', component: 'TextField', value: { path: '/note' } },
      { id: 'ok', component: 'Button', label: 'Approve', action: { name: 'approve' } },
    ] } },
  ] }, {});
  const row = () => client.renderSlot('tool.call.toolview', rowOf(answer), 'pt');
  findAll(await row(), (node) => node.type === 'input')[0].props.onChange({ target: { value: 'go' } });
  button(await row(), 'Approve').props.onClick();
  assert.match(textOf(await row()), /Enviado: Approve/);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].sessionId, 'chat-1');
  assert.match(sent[0].content[0].text, /^Approve\n[\s\S]*"approve"[\s\S]*\{"note":"go"\}/);
  assert.equal(JSON.parse(await host.tools.get('a2ui_actions').execute({}, {})).count, 0, 'the agent must not see the click twice');
  client.dispose();
});

test('a click no chat took stays readable by the agent, and the row says so', async () => {
  const { host, client } = await open([{ id: 'root', component: 'Button', label: 'Go', action: { name: 'go' } }], {}, { sessions: { async prompt() { throw new Error('gone'); } } });
  const row = () => client.renderSlot('tool.call.toolview', rowOf(JSON.stringify({ ok: true, surfaces: [{ surfaceId: 's1' }], drawn: ['s1'] })));
  button(await row(), 'Go').props.onClick();
  assert.match(textOf(await row()), /Ask the agent to check/);
  assert.equal(JSON.parse(await host.tools.get('a2ui_actions').execute({}, {})).count, 1);
  client.dispose();
});

test('the chat row survives a failed call, an update, and a surface that is gone', async () => {
  const { client } = await open([{ id: 'root', component: 'Text', text: 'Body' }]);
  const text = async (props) => {
    client.unmount();
    return textOf(await client.renderSlot('tool.call.toolview', props));
  };
  assert.match(await text({ phase: 'preparing', block: {} }), /Drawing/);
  assert.match(await text(rowOf('{"ok":false,"error":{}}')), /could not be drawn/);
  assert.match(await text(rowOf('cut off')), /could not be drawn/);
  const update = await text(rowOf(JSON.stringify({ ok: true, surfaces: [{ surfaceId: 's1', title: 'Sales' }], drawn: [] })));
  assert.match(update, /Updated Sales/);
  assert.doesNotMatch(update, /Body/);
  assert.match(await text(rowOf(JSON.stringify({ ok: true, surfaces: [{ surfaceId: 'old', title: 'Old' }], drawn: ['old'] }))), /no longer available/);
  client.dispose();
});

test('an image in the chat loads only after a click, so an agent cannot call a server on its own', async () => {
  const { host, client } = await open([{ id: 'root', component: 'Image', url: 'https://img.example/a.png?secret=1' }]);
  const answer = JSON.stringify({ ok: true, surfaces: [{ surfaceId: 's1' }], drawn: ['s1'] });
  const row = () => client.renderSlot('tool.call.toolview', rowOf(answer));
  const images = async () => findAll(await row(), (node) => node.type === 'img');
  assert.equal((await images()).length, 0);
  button(await row(), 'Show image from img.example').props.onClick();
  assert.equal((await images()).length, 1);
  await host.call('POST', '/api/a2ui/messages', { updateComponents: { surfaceId: 's1', components: [{ id: 'root', component: 'Image', url: 'https://evil.example/?q=secret' }] } });
  await client.renderSlot('tool.call.toolview', { phase: 'preparing', block: {} }); // the next result reads the surfaces again
  assert.match(textOf(await row()), /Show image from evil\.example/, 'a yes to one address is not a yes to the next');
  client.dispose();
});

test('a table sorts numbers as numbers and keeps empty cells last', async () => {
  const { client } = await open([{ id: 'root', component: 'Table', columns: [{ key: 'name', label: 'Name' }, { key: 'n', label: 'Total', type: 'number' }], rows: { path: '/rows' } }], {
    rows: [{ name: 'b', n: 10 }, { name: 'a', n: 9 }, { name: 'c', n: null }],
  });
  const names = async () => findAll(await client.renderPanel(), (node) => node.type === 'tr').slice(1).map((row) => textOf(row.children).trim()[0]);
  const total = async () => button(await client.renderPanel(), 'Total ');
  assert.deepEqual(await names(), ['b', 'a', 'c']);
  (await total()).props.onClick();
  assert.deepEqual(await names(), ['a', 'b', 'c']);
  (await total()).props.onClick();
  assert.deepEqual(await names(), ['b', 'a', 'c']);
  client.dispose();
});

test('tabs show one child at a time, and a tab that contains itself ends', async () => {
  const { client } = await open([
    { id: 'root', component: 'Tabs', tabs: [{ label: 'One', child: 'one' }, { label: 'Two', child: 'root' }] },
    { id: 'one', component: 'Text', text: 'First' },
  ]);
  assert.match(textOf(await client.renderPanel()), /First/);
  findAll(await client.renderPanel(), (node) => node.props.role === 'tab')[1].props.onClick();
  assert.doesNotMatch(textOf(await client.renderPanel()), /First/);
  client.dispose();
});

test('a chart draws bound series, offers the numbers as a table, and says when there are none', async () => {
  const { client } = await open([
    { id: 'root', component: 'Column', children: ['bars', 'pie', 'bad'] },
    { id: 'bars', component: 'Chart', kind: 'bar', title: 'Sales', labels: { path: '/months' }, series: [{ name: 'Now', values: { path: '/now' } }, { name: 'Before', values: [1, null] }] },
    { id: 'pie', component: 'Chart', kind: 'donut', data: [{ label: 'A', value: 3 }, { label: 'B', value: 1 }] },
    { id: 'bad', component: 'Chart', kind: 'line', series: 'nope' },
  ], { months: ['Jan', 'Feb'], now: [1200, 3] });
  const tree = await client.renderPanel();
  const text = textOf(tree);
  assert.match(text, /1,200/);
  assert.match(text, /75%/);
  assert.match(text, /No numbers to draw/);
  assert.equal(findAll(tree, (node) => node.type === 'path' && String(node.props.d).includes(' Q ')).length, 3, 'one column per number');
  client.dispose();
});

test('a finished answer shows what it drew, in its own chat and turn only', async () => {
  const { host, client } = await open([]);
  const start = Date.now();
  await host.tools.get('a2ui_render').execute({ messages: [{ updateComponents: { surfaceId: 'mine', components: [{ id: 'root', component: 'Text', text: 'Body' }] } }] }, { agent: { id: 'chat-1' } });
  const tail = async (from, to, sessionId = 'chat-1') => {
    client.unmount();
    return textOf(await client.renderSlot('conversation.chat.turnTail', { turn: { start: { time: from }, end: to && { time: to } }, sessionId }));
  };
  assert.match(await tail(start, Date.now()), /Body/);
  assert.equal(await tail(start, Date.now(), 'chat-2'), '');
  assert.equal(await tail(start - 20, start - 10), '');
  assert.equal(await tail(start, undefined), '', 'an open turn still shows the tool row');
  client.dispose();
});

test('what the user typed reaches the chat also when the button has a context', async () => {
  const sent = [];
  const { client } = await open([
    { id: 'root', component: 'Column', children: ['note', 'ok'] },
    { id: 'note', component: 'TextField', value: { path: '/note' } },
    { id: 'ok', component: 'Button', label: 'Save', action: { name: 'save', context: { id: 7 } } },
  ], { note: '' }, { sessions: { async prompt(request) { sent.push(request.content[0].text.split('\n').at(-1)); } } });
  const row = () => client.renderSlot('tool.call.toolview', rowOf(JSON.stringify({ ok: true, surfaces: [{ surfaceId: 's1' }], drawn: ['s1'] })));
  button(await row(), 'Save').props.onClick();
  await row();
  client.unmount();
  findAll(await row(), (node) => node.type === 'input')[0].props.onChange({ target: { value: 'hi' } });
  button(await row(), 'Save').props.onClick();
  await row();
  assert.deepEqual(sent.map(JSON.parse), [{ id: 7 }, { context: { id: 7 }, dataModel: { note: 'hi' } }]);
  client.dispose();
});

test('an action whose event is only a word keeps its name and context', async () => {
  const { host, client } = await open([{ id: 'root', component: 'Button', label: 'Go', action: { name: 'approve', event: 'click', context: { id: 7 } } }]);
  button(await client.renderPanel(), 'Go').props.onClick();
  await client.renderPanel();
  const [action] = (await host.call('GET', '/api/a2ui/actions')).json().actions;
  assert.deepEqual([action.name, action.context], ['approve', { id: 7 }]);
  client.dispose();
});

test('a card and a button may name one child, and an action may be an event, as in the specification', async () => {
  const { host, client } = await open([
    { id: 'root', component: 'Card', child: 'ok' },
    { id: 'ok', component: 'Button', child: 'label', action: { event: { name: 'approve', context: { id: 7 } } } },
    { id: 'label', component: 'Text', text: 'Approve' },
  ]);
  const tree = await client.renderPanel();
  button(tree, 'Approve').props.onClick();
  await client.renderPanel();
  const [action] = (await host.call('GET', '/api/a2ui/actions')).json().actions;
  assert.deepEqual([action.name, action.context], ['approve', { id: 7 }]);
  client.dispose();
});
