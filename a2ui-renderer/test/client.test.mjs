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

test('numbers keep small values, and years and ids have no thousands separator', async () => {
  const { client } = await open([
    { id: 'root', component: 'Column', children: ['table', 'metric'] },
    { id: 'table', component: 'Table', columns: [{ key: 'year', label: 'Founded', type: 'text' }, { key: 'pr', label: 'PR' }, { key: 'lines', label: 'Lines' }], rows: [{ year: 2024, pr: 1313, lines: 1500 }] },
    { id: 'metric', component: 'Metric', label: 'Cost', value: 0.0042 },
  ]);
  assert.match(textOf(await client.renderPanel()), /2024\s*1313\s*1,500/);
  assert.match(textOf(await client.renderPanel()), /0\.0042/);
  client.dispose();
});

test('only whole numbers under the name of a year or an id go without separators', async () => {
  const cells = async (key, label, ...values) => {
    const { client } = await open([{ id: 'root', component: 'Table', columns: [{ key, label }], rows: values.map((value) => ({ [key]: value })) }]);
    const found = findAll(await client.renderPanel(), (node) => node.type === 'td').map((node) => textOf(node.children).trim());
    client.dispose();
    return found;
  };
  for (const [key, label] of [['userId', undefined], ['prNumber', undefined], ['order_id', 'Pedido'], ['x', 'Ano'], ['x', '#']]) assert.deepEqual(await cells(key, label, 12345), ['12345'], key + label);
  assert.deepEqual(await cells('x', 'Receita por ano', 1234567.891), ['1,234,567.89']);
  assert.deepEqual(await cells('x', '# of sales', 1234567), ['1,234,567']);
  assert.deepEqual(await cells('cost', 'Cost per year', 0.1 + 0.2), ['0.3']);
  assert.deepEqual(await cells('total', undefined, 1234567.891, 'n/a'), ['1,234,567.89', 'n/a']);
  const { client } = await open([{ id: 'root', component: 'Metric', label: 'Ano', value: 2026 }]);
  assert.match(textOf(await client.renderPanel()), /Ano\s+2026/);
  client.dispose();
});

test('a form drawn again under the same name starts without what was typed in the old one', async () => {
  const { host, client } = await open([{ id: 'root', component: 'TextField', label: 'Name', value: { path: '/value' } }], { value: '' });
  const input = async () => findAll(await client.renderPanel(), (node) => node.type === 'input')[0];
  (await input()).props.onChange({ target: { value: 'Ana' } });
  await new Promise((resolve) => { setTimeout(resolve, 5); });
  await host.call('POST', '/api/a2ui/messages', { messages: [
    { createSurface: { surfaceId: 's1', dataModel: { value: '10' } } },
    { updateComponents: { surfaceId: 's1', components: [{ id: 'root', component: 'TextField', label: 'Price', value: { path: '/value' } }] } },
  ] });
  button(await client.renderPanel(), 'Refresh').props.onClick();
  await new Promise((resolve) => { setTimeout(resolve, 20); });
  await input();
  assert.equal((await input()).props.value, '10');
  client.dispose();
});

test('an empty cell does not turn a column of numbers into text', async () => {
  const { client } = await open([{ id: 'root', component: 'Table', columns: [{ key: 'total', label: 'Total' }], rows: [{ total: 1200 }, { total: null }, { total: -10 }, { total: 900 }, { total: -5 }] }]);
  byClass(await client.renderPanel(), 'a2ui-sort')[0].props.onClick();
  const cells = findAll(await client.renderPanel(), (node) => node.type === 'td').map((node) => textOf(node.children).trim());
  assert.deepEqual(cells, ['-10', '-5', '900', '1,200', '']);
  client.dispose();
});

test('a select asks for a choice, takes plain texts and bound options, and sends the value as declared', async () => {
  const { host, client } = await open([
    { id: 'root', component: 'Column', children: ['size', 'port', 'ok'] },
    { id: 'size', component: 'Select', value: { path: '/size' }, options: ['small', 'large'] },
    { id: 'port', component: 'Select', value: { path: '/port' }, options: { path: '/ports' } },
    { id: 'ok', component: 'Button', label: 'Go', action: { name: 'go' } },
  ], { ports: [{ label: 'Web', value: 80 }] });
  const selects = async () => findAll(await client.renderPanel(), (node) => node.type === 'select');
  const [size, port] = await selects();
  assert.match(textOf(size.children), /^\s*Choose….*small.*large/);
  size.props.onChange({ target: { value: 'large' } });
  port.props.onChange({ target: { value: '80' } });
  assert.doesNotMatch(textOf((await selects())[1].children), /Choose/);
  button(await client.renderPanel(), 'Go').props.onClick();
  await client.renderPanel();
  const [{ dataModel }] = (await host.call('GET', '/api/a2ui/actions')).json().actions;
  assert.deepEqual([dataModel.size, dataModel.port], ['large', 80]);
  client.dispose();
});

test('an update by the agent keeps what the user is typing', async () => {
  const { host, client } = await open([
    { id: 'root', component: 'Column', children: ['note', 'build'] },
    { id: 'note', component: 'TextField', value: { path: '/note' } },
    { id: 'build', component: 'ProgressBar', label: 'Build', value: { path: '/done' }, max: { path: '/total' } },
  ], { note: '', done: 1, total: 4 });
  const row = () => client.renderSlot('tool.call.toolview', rowOf(JSON.stringify({ ok: true, surfaces: [{ surfaceId: 's1' }], drawn: ['s1'] })));
  const input = async () => findAll(await row(), (node) => node.type === 'input')[0];
  await row();
  (await input()).props.onChange({ target: { value: 'half written' } });
  await new Promise((resolve) => { setTimeout(resolve, 5); }); // another updatedAt
  await host.tools.get('a2ui_render').execute({ messages: [{ updateDataModel: { surfaceId: 's1', path: '/done', value: 3 } }] });
  await client.renderSlot('tool.call.toolview', { phase: 'preparing', block: {} });
  assert.match(textOf(await row()), /Build \(75%\)/);
  assert.equal((await input()).props.value, 'half written');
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

test('one component repeats for each item, reads its fields, and writes back to the right one', async () => {
  const { host, client } = await open([
    { id: 'root', component: 'Column', children: ['list', 'send'] },
    { id: 'list', component: 'List', children: { componentId: 'row', path: '/items' } },
    { id: 'row', component: 'Row', children: ['nth', 'name', 'qty'] },
    { id: 'nth', component: 'Text', text: { '@call': 'formatString', args: { value: '${@index(offset: 1)}. ${name}' } } },
    { id: 'name', component: 'TextField', value: { '@path': 'name' } },
    { id: 'qty', component: 'Slider', label: 'Boxes', max: 10, steps: 10, value: { path: 'qty' } },
    { id: 'send', component: 'Button', label: 'Send', action: { event: { name: 'save', context: { items: { path: '/items' } } } } },
  ], { items: [{ name: 'Tea', qty: 1 }, { name: 'Rice', qty: 2 }] });
  const tree = await client.renderPanel();
  assert.match(textOf(tree), /1\. Tea.*2\. Rice/s);
  const inputs = findAll(tree, (node) => node.type === 'input');
  assert.deepEqual(inputs.map(({ props }) => props.value), ['Tea', 1, 'Rice', 2]);
  assert.equal(inputs[1].props.step, 1);
  inputs[2].props.onChange({ target: { value: 'Beans' } });
  inputs[3].props.onChange({ target: { value: '7' } });
  button(await client.renderPanel(), 'Send').props.onClick();
  await client.renderPanel();
  const { actions } = JSON.parse(await host.tools.get('a2ui_actions').execute({}, {}));
  assert.deepEqual(actions[0].context.items, [{ name: 'Tea', qty: 1 }, { name: 'Beans', qty: 7 }]);
  client.dispose();
});

test('a choice picker keeps a list: one value, or several in the order of the options', async () => {
  const options = [{ label: 'Red', value: 'r' }, { label: 'Green', value: 'g' }, { label: 'Blue', value: 'b' }];
  const { client } = await open([
    { id: 'root', component: 'Column', children: ['one', 'many', 'seen'] },
    { id: 'one', component: 'ChoicePicker', label: 'One', options, value: { path: '/one' }, displayStyle: 'chips' },
    { id: 'many', component: 'ChoicePicker', label: 'Many', options, value: { path: '/many' }, variant: 'multipleSelection', filterable: true },
    { id: 'seen', component: 'Text', text: { call: 'formatString', args: { value: '${/one} ${/many}' } } },
  ], { one: ['r'], many: ['b'] });
  const picks = (tree, type) => findAll(tree, (node) => node.props.type === type);
  picks(await client.renderPanel(), 'radio')[1].props.onChange();
  picks(await client.renderPanel(), 'checkbox')[0].props.onChange();
  const both = await client.renderPanel();
  assert.match(textOf(both), /\["g"\] \["r","b"\]/);
  picks(both, 'checkbox')[2].props.onChange();
  picks(await client.renderPanel(), 'search')[0].props.onChange({ target: { value: 'gre' } });
  const tree = await client.renderPanel();
  assert.match(textOf(tree), /\["g"\] \["r"\]/);
  assert.equal(picks(tree, 'checkbox').length, 1, 'the filter leaves what matches');
  client.dispose();
});

test('checks explain a field once it was touched, and keep the button off until they hold', async () => {
  const check = (call, message) => [{ condition: { '@call': call, args: { value: { '@path': '/email' } } }, message }];
  const { client } = await open([
    { id: 'root', component: 'Column', children: ['email', 'send'] },
    { id: 'email', component: 'TextField', label: 'Email', value: { '@path': '/email' }, '@checks': check('email', 'Not an address') },
    { id: 'send', component: 'Button', label: 'Send', checks: check('required', 'Type the email first'), action: { name: 'x' } },
  ], { email: '' });
  const before = await client.renderPanel();
  assert.doesNotMatch(textOf(before), /Not an address/);
  assert.match(textOf(before), /Type the email first/);
  assert.equal(button(before, 'Send').props.disabled, true);
  findAll(before, (node) => node.type === 'input')[0].props.onChange({ target: { value: 'ana' } });
  const wrong = await client.renderPanel();
  assert.match(textOf(wrong), /Not an address/);
  assert.equal(findAll(wrong, (node) => node.type === 'input')[0].props['aria-invalid'], 'true');
  assert.equal(button(wrong, 'Send').props.disabled, false);
  client.dispose();
});

test('text takes simple Markdown and leaves HTML and links as text', async () => {
  const { client } = await open([{ id: 'root', component: 'Text', text: '## Title\nA **bold** `x_y`, 2 * 3 * 4\n- one\n- two\n<b>no</b> [a](https://b.dev)' }]);
  const tree = await client.renderPanel();
  const plain = await open([{ id: 'root', component: 'Text', text: ' - Qty: ' }]);
  const all = (type) => findAll(byClass(tree, 'a2ui-marked'), (node) => node.type === type).map((node) => textOf(node.children));
  assert.deepEqual([all('h3'), all('strong'), all('code'), all('li'), all('em'), all('a')], [['Title'], ['bold'], ['x_y'], ['one', 'two'], [], []]);
  assert.equal(findAll(await plain.client.renderPanel(), (node) => node.type === 'li').length, 0, 'a dash inside a sentence is not a list');
  plain.client.dispose();
  assert.match(textOf(tree), /<b>no<\/b> \[a\]\(https:\/\/b\.dev\)/);
  client.dispose();
});

test('a button opens an address in a new tab, and never one that runs code', async (t) => {
  const opened = [];
  const link = (id, url) => ({ id, component: 'Button', label: id, action: { functionCall: { call: 'openUrl', args: { url } } } });
  const { client } = await open([{ id: 'root', component: 'Row', children: ['good', 'bad'] }, link('good', { path: '/url' }), link('bad', 'javascript:alert(1)')], { url: 'https://a.dev/x' });
  globalThis.window.open = (...args) => opened.push(args);
  t.after(() => { delete globalThis.window.open; });
  const tree = await client.renderPanel();
  button(tree, 'good').props.onClick();
  assert.equal(button(tree, 'bad').props.disabled, true);
  assert.deepEqual(opened, [['https://a.dev/x', '_blank', 'noopener,noreferrer']]);
  client.dispose();
});

test('icons, an icon button, and a dialog are drawn with names a reader can hear', async () => {
  const { client } = await open([
    { id: 'root', component: 'Column', children: ['ok', 'none', 'btn', 'dialog'] },
    { id: 'ok', component: 'Icon', name: 'check' }, { id: 'none', component: 'Icon', name: 'constructor' },
    { id: 'btn', component: 'Button', child: 'cart', action: { name: 'buy' } }, { id: 'cart', component: 'Icon', name: 'shoppingCart' },
    { id: 'dialog', component: 'Modal', trigger: 'more', content: 'details' },
    { id: 'more', component: 'Button', label: 'More', action: { name: 'more' } }, { id: 'details', component: 'Text', text: 'Details' },
  ]);
  const tree = await client.renderPanel();
  assert.equal(byClass(tree, 'a2ui-icon').length, 2);
  assert.equal(findAll(tree, (node) => node.type === 'button' && node.props['aria-label'] === 'shopping cart').length, 1);
  const [dialog] = findAll(tree, (node) => node.type === 'dialog');
  assert.match(textOf(dialog.children), /Details\s+Close/);
  client.dispose();
});

test('a moment with a time zone fills the date field in the time of this computer', async () => {
  const at = '2026-12-24T18:05:00Z';
  const { client } = await open([
    { id: 'root', component: 'Column', children: ['both', 'day', 'time'] },
    { id: 'both', component: 'DateTimeInput', enableDate: true, enableTime: true, value: { path: '/at' } },
    { id: 'day', component: 'DateTimeInput', enableDate: true, value: { path: '/at' } },
    { id: 'time', component: 'DateTimeInput', enableDate: false, enableTime: true, value: '18:05:30' },
  ], { at });
  const inputs = findAll(await client.renderPanel(), (node) => node.type === 'input').map(({ props }) => [props.type, props.value]);
  assert.equal(new Date(inputs[0][1]).toISOString(), '2026-12-24T18:05:00.000Z');
  assert.deepEqual(inputs, [
    ['datetime-local', inputs[0][1]], ['date', '2026-12-24'], ['time', '18:05'],
  ]);
  client.dispose();
});

test('a value typed on one item does not move to the item that takes its place', async () => {
  const update = async (host, client, items) => {
    await host.call('POST', '/api/a2ui/messages', { messages: { updateDataModel: { surfaceId: 's1', path: '/items', value: items } } });
    button(await client.renderPanel(), 'Refresh').props.onClick();
    await client.renderPanel();
    return findAll(await client.renderPanel(), (node) => node.type === 'input').map(({ props }) => props.value);
  };
  for (const id of [undefined, 1]) {
    const { host, client } = await open([
      { id: 'root', component: 'List', children: { componentId: 'qty', path: '/items' } }, { id: 'qty', component: 'TextField', value: { path: 'qty' } },
    ], { items: [{ id, name: 'Apples', qty: '1' }, { id: id && 2, name: 'Rice', qty: '2' }] });
    findAll(await client.renderPanel(), (node) => node.type === 'input')[0].props.onChange({ target: { value: '50' } });
    assert.deepEqual(await update(host, client, [{ id, name: 'Apples', qty: '1' }, { id: id && 3, name: 'Tea', qty: '9' }]), ['50', '9'], 'the same item keeps it');
    assert.deepEqual(await update(host, client, [{ id: id && 2, name: 'Rice', qty: '2' }]), ['2']);
    assert.deepEqual(await update(host, client, []), []);
    client.dispose();
  }
});

test('lists inside lists stop at the node budget', async () => {
  const { client } = await open([
    { id: 'root', component: 'Column', children: { componentId: 'a', path: '/i' } }, { id: 'a', component: 'Column', children: { componentId: 'b', path: '/i' } },
    { id: 'b', component: 'Column', children: { componentId: 'c', path: '/i' } }, { id: 'c', component: 'Text', text: 'x' },
  ], { i: Array.from({ length: 500 }, (_item, n) => n) });
  assert.ok(findAll(await client.renderPanel(), () => true).length < 6000);
  client.dispose();
});

test('a moment with a zone goes back with one, and a slider nobody touched says so', async () => {
  const { host, client } = await open([
    { id: 'root', component: 'Column', children: ['at', 'level', 'go'] },
    { id: 'at', component: 'DateTimeInput', enableDate: true, enableTime: true, value: { path: '/at' } },
    { id: 'level', component: 'Slider', label: 'Level', max: 100, value: { path: '/level' } },
    { id: 'go', component: 'Button', child: 'row', action: { name: 'go' } },
    { id: 'row', component: 'Row', children: ['icon', 'words'] }, { id: 'icon', component: 'Icon', name: 'check' }, { id: 'words', component: 'Text', text: 'Buy now' },
  ], { at: '2026-01-10T13:00:00Z' });
  const tree = await client.renderPanel();
  assert.match(textOf(tree), /Level\s+Not chosen/);
  const [moment, slider] = findAll(tree, (node) => node.type === 'input');
  assert.equal(slider.props.step, 1);
  moment.props.onChange({ target: { value: '2026-01-10T11:00' } });
  const [go] = findAll(await client.renderPanel(), (node) => node.type === 'button' && textOf(node.children).trim() === 'Buy now');
  assert.equal(go.props['aria-label'], undefined);
  go.props.onClick();
  await client.renderPanel();
  const { actions } = JSON.parse(await host.tools.get('a2ui_actions').execute({}, {}));
  assert.deepEqual(actions[0].dataModel, { at: new Date('2026-01-10T11:00').toISOString() });
  client.dispose();
});

test('a dialog opens from the keyboard whatever its trigger is', async () => {
  const { client } = await open([
    { id: 'root', component: 'Column', children: ['one', 'two'] }, { id: 'say', component: 'Text', text: 'Details' }, { id: 'in', component: 'Text', text: 'Inside' },
    { id: 'one', component: 'Modal', trigger: 'say', content: 'in' }, { id: 'two', component: 'Modal', content: 'in' },
  ]);
  const labels = findAll(await client.renderPanel(), (node) => node.type === 'button').map((node) => textOf(node.children).trim());
  assert.ok(labels.includes('Details') && labels.includes('Open'), labels.join());
  client.dispose();
});
