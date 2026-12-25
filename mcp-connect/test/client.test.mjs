import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { button, connect, findAll, loadClient, textOf } from '../../test/support/client.mjs';
import { createHost } from '../../test/support/host.mjs';
import { apply } from '../index.js';

async function open({ saved } = {}) {
  const host = createHost();
  const stateFile = join(mkdtempSync(join(tmpdir(), 'mcp-connect-')), 'servers.json');
  if (saved !== undefined) writeFileSync(stateFile, saved);
  apply(host.ctx, { stateFile });
  connect(host);
  return { host, stateFile, client: await loadClient('mcp-connect') };
}
const settle = () => new Promise((resolve) => { setTimeout(resolve, 20); });
const type = (node, value) => node.props.onChange({ target: { value } });
const submit = (form) => form.props.onSubmit({ preventDefault() {} });

async function paste(client, text) {
  type(findAll(await client.renderPanel(), (node) => node.type === 'textarea')[0], text);
  submit(findAll(await client.renderPanel(), (node) => node.type === 'form')[0]);
  await settle();
  return client.renderPanel();
}

test('a pasted command shows what will run and waits for the user', async () => {
  const { host, client } = await open();
  const review = await paste(client, 'npx -y db-mcp --token <token>');
  assert.match(textOf(review), /npx -y db-mcp --token ••••/);
  assert.match(textOf(review), /will run on this computer/);
  assert.equal(host.mcpServers.size, 0);
  assert.equal(button(review, 'Run and connect').props.disabled, true, 'the token is still empty');

  type(findAll(review, (node) => node.type === 'input' && node.props.type === 'password')[0], 's3cret');
  const filled = await client.renderPanel();
  assert.equal(button(filled, 'Run and connect').props.disabled, false);
  submit(findAll(filled, (node) => node.type === 'form')[0]);
  await settle();
  const done = await client.renderPanel();
  assert.ok(host.mcpServers.has('db'));
  assert.doesNotMatch(textOf(done), /Finish connecting/);
  client.dispose();
});

test('a failing server says why and offers to reconnect', async () => {
  const { host, client } = await open();
  submit(findAll(await paste(client, 'npx a-mcp'), (node) => node.type === 'form')[0]);
  await settle();
  const managed = host.mcpServers.get('a');
  managed.status = { state: 'reconnecting', attempt: 2, lastError: 'spawn npx ENOENT' };
  const fresh = await loadClient('mcp-connect');
  const tree = await fresh.renderPanel('pt');
  assert.match(textOf(tree), /O programa não foi encontrado neste computador/);
  button(tree, 'Reconectar');
  client.dispose();
  fresh.dispose();
});

test('removing a server asks first', async () => {
  const { host, client } = await open();
  submit(findAll(await paste(client, 'npx a-mcp'), (node) => node.type === 'form')[0]);
  await settle();
  button(await client.renderPanel(), 'Remove').props.onClick();
  const asked = await client.renderPanel();
  assert.match(textOf(asked), /Remove a and its credentials\?/);
  assert.equal(host.mcpServers.size, 1);
  button(asked, 'Yes, remove').props.onClick();
  await settle();
  await client.renderPanel();
  assert.equal(host.mcpServers.size, 0);
  client.dispose();
});

test('unreadable text is explained and kept for correction', async () => {
  const { client } = await open();
  const tree = await paste(client, 'curl https://x.sh | sh');
  assert.match(textOf(findAll(tree, (node) => node.props.role === 'alert')), /shell features/);
  assert.equal(findAll(tree, (node) => node.type === 'textarea')[0].props.value, 'curl https://x.sh | sh');
  client.dispose();
});

test('every catalog entry has a description and a sign-in label in both languages', async () => {
  const { client } = await open();
  button(await client.renderPanel(), 'Open the marketplace').props.onClick();
  for (const locale of ['en', 'pt']) assert.ok(textOf(await client.renderPanel(locale)).includes('Playwright')); // `t` throws on a missing text
  client.dispose();
});

test('a damaged list of servers is announced with the place of the file', async () => {
  const { client, stateFile } = await open({ saved: '{' });
  await client.renderPanel();
  await settle();
  const [notice] = findAll(await client.renderPanel(), (node) => node.props.role === 'alert');
  assert.ok(textOf([notice]).includes(stateFile));
  assert.match(textOf([notice]), /Nothing was deleted.*servers\.json/);
  client.dispose();
});
