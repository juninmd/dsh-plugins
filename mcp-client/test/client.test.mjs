import test from 'node:test';
import assert from 'node:assert/strict';
import { createHost } from '../../test/support/host.mjs';
import { button, connect, findAll, loadClient, textOf } from '../../test/support/client.mjs';

const SERVERS = ['alpha', 'beta'].map((id) => ({
  id, name: id, url: `https://${id}.dev/mcp`, protocolVersion: '2026-07-28', extensions: { tasks: false, ui: true }, hasToken: true,
}));

/** Panel in front of scripted routes; `posts` records what it sent. */
async function open(overrides = {}) {
  const posts = [];
  const replies = {
    '/api/mcp/servers': () => ({ ok: true, servers: SERVERS }),
    '/api/mcp/tasks': () => ({ ok: true, tasks: [] }),
    '/api/mcp/tools': () => ({ ok: true, tools: [{ name: 'alpha_only' }] }),
    ...overrides,
  };
  const host = createHost();
  for (const [path, reply] of Object.entries(replies)) {
    host.ctx.webServer.register({
      path,
      async handler(req, res) {
        if (req.method === 'POST') {
          let text = '';
          for await (const chunk of req) text += chunk;
          posts.push(JSON.parse(text));
        }
        const payload = reply(req);
        res.statusCode = payload.ok ? 200 : 502;
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify(payload));
      },
    });
  }
  connect(host);
  return { client: await loadClient('mcp-client'), posts };
}

const tab = (tree, id) => findAll(tree, (node) => node.props.role === 'tab' && node.props.id.endsWith(`-tab-${id}`))[0];

test('editing keeps the server id and its settings, and an empty token field means "keep"', async () => {
  const { client, posts } = await open();
  button(await client.renderPanel(), 'Edit').props.onClick();
  const forms = findAll(await client.renderPanel(), (node) => node.type === 'form');
  const editor = forms.find((form) => textOf(form.children).includes('Edit alpha'));
  assert.match(textOf(editor.children), /keep the saved token/);
  findAll(editor.children, (node) => node.type === 'input')[0].props.onChange({ target: { value: 'Renamed' } });
  const changed = findAll(await client.renderPanel(), (node) => node.type === 'form').find((form) => textOf(form.children).includes('Edit alpha'));
  changed.props.onSubmit({ preventDefault() {} });
  const tree = await client.renderPanel();
  assert.deepEqual(posts, [{
    action: 'save', id: 'alpha', name: 'Renamed', url: 'https://alpha.dev/mcp', protocolVersion: '2026-07-28', token: '', extensions: { tasks: false, ui: true },
  }]);
  assert.equal(findAll(tree, (node) => node.type === 'form').length, 1, 'the editor closes');
  client.dispose();
});

test('removing a server asks first', async () => {
  const { client, posts } = await open();
  button(await client.renderPanel(), 'Remove').props.onClick();
  const asked = await client.renderPanel();
  assert.match(textOf(asked), /Remove alpha\?/);
  assert.deepEqual(posts, []);
  button(asked, 'Yes, remove').props.onClick();
  await client.renderPanel();
  assert.deepEqual(posts, [{ action: 'delete', id: 'alpha' }]);
  client.dispose();
});

test('tools of one server are never offered against another', async () => {
  const { client } = await open();
  tab(await client.renderPanel(), 'tools').props.onClick();
  button(await client.renderPanel(), 'Discover tools').props.onClick();
  const found = await client.renderPanel();
  assert.match(textOf(found), /alpha_only/);
  findAll(found, (node) => node.type === 'select')[0].props.onChange({ target: { value: 'beta' } });
  assert.doesNotMatch(textOf(await client.renderPanel()), /alpha_only/);
  client.dispose();
});

test('failures are explained in the user\'s language', async () => {
  const { client } = await open({
    '/api/mcp/tasks': () => ({ ok: false, error: { code: 'network', reason: 'refused', message: 'raw english detail' } }),
  });
  const [alert] = findAll(await client.renderPanel('pt'), (node) => node.props.role === 'alert');
  assert.match(textOf([alert]), /O servidor recusou a conexão/);
  client.dispose();
});

test('tabs follow the keyboard pattern: one stop, arrows wrap, Home and End jump', async () => {
  const { client } = await open();
  const press = async (key) => {
    const [list] = findAll(await client.renderPanel(), (node) => node.props.role === 'tablist');
    const focused = [];
    list.props.onKeyDown({ key, preventDefault() {}, currentTarget: { children: list.children.map((child, i) => ({ focus: () => focused.push(i) })) } });
    const tabs = findAll(await client.renderPanel(), (node) => node.props.role === 'tab');
    assert.equal(tabs.filter((node) => node.props.tabIndex === 0).length, 1);
    return [tabs.findIndex((node) => node.props['aria-selected'] === 'true'), focused[0]];
  };
  assert.deepEqual(await press('ArrowLeft'), [3, 3]);
  assert.deepEqual(await press('ArrowRight'), [0, 0]);
  assert.deepEqual(await press('End'), [3, 3]);
  assert.deepEqual(await press('Home'), [0, 0]);
  assert.deepEqual(await press('a'), [0, undefined]);
  client.dispose();
});

test('a tool that is taking long can be cancelled', async () => {
  const { client } = await open();
  tab(await client.renderPanel(), 'tools').props.onClick();
  button(await client.renderPanel(), 'Discover tools').props.onClick();
  await new Promise((resolve) => { setTimeout(resolve, 20); });
  const answer = globalThis.fetch;
  globalThis.fetch = (url, init) => (url === '/api/mcp/call'
    ? new Promise((_resolve, reject) => { init.signal.addEventListener('abort', () => reject(init.signal.reason)); }) : answer(url, init));
  button(await client.renderPanel(), 'Run tool').props.onClick();
  button(await client.renderPanel(), 'Cancel').props.onClick();
  await new Promise((resolve) => { setTimeout(resolve, 20); });
  const tree = await client.renderPanel();
  assert.match(textOf(tree), /You stopped waiting for this tool/);
  assert.equal(button(tree, 'Run tool').props.disabled, false);
  client.dispose();
});
