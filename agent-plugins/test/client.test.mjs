import test from 'node:test';
import assert from 'node:assert/strict';
import { button, connect, findAll, loadClient, textOf } from '../../test/support/client.mjs';
import { nodeHook, skill, start, writePlugin } from './support.mjs';

const settle = () => new Promise((resolve) => { setTimeout(resolve, 30); });
const labelled = (tree, label) => findAll(tree, (node) => node.props['aria-label'] === label)[0];

async function open() {
  const app = start();
  connect(app.host);
  const client = await loadClient('agent-plugins');
  async function click(node) {
    node.props.onClick();
    await settle();
    return client.renderPanel();
  }
  async function review(source) {
    findAll(await client.renderPanel(), (node) => node.type === 'input')[0].props.onChange({ target: { value: source } });
    findAll(await client.renderPanel(), (node) => node.type === 'form')[0].props.onSubmit({ preventDefault() {} });
    await settle();
    return client.renderPanel();
  }
  return { ...app, client, click, review };
}

test('the review shows the commands, and installing takes a button that says so', async () => {
  const { client, click, review } = await open();
  const tree = await review(writePlugin({ mcpServers: { db: { type: 'stdio', command: 'npx', args: ['db'] } }, hooks: { Stop: [nodeHook('')] }, files: { 'skills/good/SKILL.md': skill('good') } }));
  assert.match(textOf(tree), /will run on this computer/);
  for (const target of ['npx db', 'node -e']) {
    const [details] = findAll(tree, (node) => node.type === 'details' && textOf(node.children).includes(target));
    assert.equal(details.props.open, true, `${target} is in sight`);
  }
  const done = await click(button(tree, 'Install and allow the commands'));
  assert.match(textOf(done), /demo is installed/);
  assert.doesNotMatch(textOf(done), /Review before installing/);
  client.dispose();
});

test('a plugin without commands installs without the warning', async () => {
  const { client, review } = await open();
  const tree = await review(writePlugin({ files: { 'skills/good/SKILL.md': skill('good') } }));
  assert.doesNotMatch(textOf(tree), /will run on this computer/);
  button(tree, 'Install');
  client.dispose();
});

test('removing asks first', async () => {
  const { client, click, install, list } = await open();
  await install(writePlugin());
  const asked = await click(labelled(await client.renderPanel(), 'Remove: demo'));
  assert.match(textOf(asked), /Your folder stays/);
  assert.equal((await list()).length, 1);
  await click(button(asked, 'Yes, remove'));
  assert.equal((await list()).length, 0);
  client.dispose();
});

test('an address that is not valid says what to type', async () => {
  const { client, review } = await open();
  const [alert] = findAll(await review('not a source'), (node) => node.props.role === 'alert');
  assert.match(textOf([alert]), /Enter owner\/repository/);
  client.dispose();
});
