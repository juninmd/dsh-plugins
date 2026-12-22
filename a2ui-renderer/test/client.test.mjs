import test from 'node:test';
import assert from 'node:assert/strict';
import { apply } from '../index.js';
import { createHost } from '../../test/support/host.mjs';
import { button, connect, findAll, loadClient, textOf } from '../../test/support/client.mjs';

async function open(components, dataModel = {}) {
  const host = createHost();
  apply(host.ctx);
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
