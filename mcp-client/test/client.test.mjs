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

const settle = () => new Promise((resolve) => { setTimeout(resolve, 20); });
const labelled = (tree, label) => findAll(tree, (node) => node.type === 'button' && node.props['aria-label'] === label)[0];

/** The Tools tab with `tool` open; `fill` types in its fields and `run` sends the form. */
async function use(tool, { locale, call = () => ({ ok: true, isTask: false, result: { content: [{ type: 'text', text: 'done' }] } }) } = {}) {
  const { client, posts } = await open({ '/api/mcp/tools': () => ({ ok: true, tools: [tool] }), '/api/mcp/call': call });
  const render = () => client.renderPanel(locale);
  tab(await render(), 'tools').props.onClick();
  findAll(await render(), (node) => node.type === 'button' && node.props.className.includes('Primary'))[0].props.onClick();
  await settle();
  labelled(await render(), `${locale === 'pt' ? 'Usar' : 'Use'}: ${tool.name}`).props.onClick();
  const field = async (name) => {
    const [label] = findAll(await render(), (node) => node.type === 'label' && node.props.htmlFor && textOf(node.children).split(' ')[0] === name);
    return findAll(await render(), (node) => node.props.id === label.props.htmlFor)[0];
  };
  return {
    client, posts, render, field,
    async fill(values) {
      for (const [name, value] of Object.entries(values)) (await field(name)).props.onChange({ target: { value } });
    },
    async run() {
      findAll(await render(), (node) => node.type === 'form')[0].props.onSubmit({ preventDefault() {} });
      await settle();
      return render();
    },
  };
}

const ORDER = {
  name: 'create_order',
  inputSchema: {
    type: 'object', required: ['item', 'count'], $defs: { Size: { enum: ['small', 'large'], type: 'string' } },
    properties: {
      note: { anyOf: [{ type: 'string' }, { type: 'null' }], default: null, description: 'Shown to the kitchen' },
      item: { type: 'string' }, count: { type: 'integer', default: 1 }, price: { type: ['number', 'null'] },
      size: { $ref: '#/$defs/Size' }, gift: { type: 'boolean' }, tags: { type: 'array', items: { type: 'string' } },
    },
  },
};

test('a tool opens as a form with what it takes, and sends each value with its type', async () => {
  const tool = await use(ORDER);
  const tree = await tool.render();
  const names = findAll(tree, (node) => node.type === 'label' && node.props.htmlFor).map((node) => textOf(node.children).trim());
  assert.deepEqual(names.map((text) => text.split(/\s+/).join(' ')), ['item required', 'count required', 'note', 'price', 'size', 'gift', 'tags']);
  assert.match(textOf(tree), /Whole number.*Shown to the kitchen/);
  assert.equal((await tool.field('count')).props.value, '1', 'the default is filled in');
  assert.deepEqual(findAll([await tool.field('size')], (node) => node.type === 'option').map((node) => textOf([node])), ['Choose…', 'small', 'large']);

  await tool.fill({ item: 'Pão\n"fresh"', count: '2', price: '0.5', size: '"large"', gift: 'false', tags: '["a"]' });
  assert.match(textOf(await tool.run()), /Answer\s+done/);
  assert.deepEqual(tool.posts, [{
    serverId: 'alpha', tool: 'create_order', asTask: false,
    arguments: { item: 'Pão\n"fresh"', count: 2, price: 0.5, size: 'large', gift: false, tags: ['a'] },
  }]);
  tool.client.dispose();
});

test('nothing is sent while a field is missing or wrong, and each one says why', async (t) => {
  const focused = [];
  globalThis.document = { getElementById: (id) => ({ focus: () => focused.push(id) }) };
  t.after(() => { delete globalThis.document; });
  const tool = await use(ORDER);
  assert.doesNotMatch(textOf(await tool.render()), /Fill in/, 'no complaint before the first try');
  await tool.fill({ count: '1.5', price: 'x', tags: '[' });
  const text = textOf(await tool.run());
  for (const message of ['Fill in this field.', 'Enter a whole number.', 'Enter a number.', 'Enter valid JSON.']) assert.ok(text.includes(message), message);
  assert.deepEqual([tool.posts, focused], [[], [(await tool.field('item')).props.id]]);
  button(await tool.render(), 'Edit as JSON').props.onClick();
  assert.equal((await tool.field('tags')).props.value, '[', 'what does not read stays in the form');
  tool.client.dispose();
});

test('the same arguments can be edited as JSON and brought back to the form', async () => {
  const tool = await use(ORDER);
  await tool.fill({ item: 'tea' });
  button(await tool.render(), 'Edit as JSON').props.onClick();
  const area = async () => findAll(await tool.render(), (node) => node.type === 'textarea')[0];
  assert.deepEqual(JSON.parse((await area()).props.value), { item: 'tea', count: 1 });
  for (const wrong of ['{', '[1]', 'null']) {
    (await area()).props.onChange({ target: { value: wrong } });
    assert.match(textOf(await tool.run()), /must be a valid JSON object/, wrong);
  }
  assert.deepEqual(tool.posts, []);
  for (const wrong of ['{"item":"a","constructor":1}', '{"item":"a","price":null}', '{"item":"a","count":"2"}', '{"item":"a","size":"huge"}']) {
    (await area()).props.onChange({ target: { value: wrong } });
    button(await tool.render(), 'Back to the form').props.onClick();
    assert.match(textOf(await tool.render()), /The form cannot hold all of these values/, wrong);
    assert.equal((await area()).props.value, wrong);
  }
  (await area()).props.onChange({ target: { value: '{"item":"coffee","size":"small"}' } });
  button(await tool.render(), 'Back to the form').props.onClick();
  assert.deepEqual([(await tool.field('item')).props.value, (await tool.field('size')).props.value, (await tool.field('count')).props.value], ['coffee', '"small"', '']);
  tool.client.dispose();
});

test('a tool that asks for nothing runs at once, and its error reads as one', async () => {
  const tool = await use({ name: 'close_month' }, { locale: 'pt', call: () => ({ ok: true, isTask: false, result: { isError: true, content: [{ type: 'text', text: 'mês aberto' }] } }) });
  assert.match(textOf(await tool.render()), /não pede nada/);
  assert.match(textOf(await tool.run()), /respondeu com um erro\s+mês aberto/);
  assert.deepEqual(tool.posts[0].arguments, {});
  tool.client.dispose();
});

test('odd schemas still open, and nothing is sent that the form does not show', async () => {
  const tool = await use({
    name: 'odd',
    inputSchema: {
      required: ['maybe'], $defs: { Loop: { anyOf: [{ $ref: '#/$defs/Loop' }, { type: 'null' }] } },
      properties: { loop: { $ref: '#/$defs/Loop' }, broken: { anyOf: {} }, always: true, env: { enum: ['dev', 'prod'], default: 'staging' }, maybe: { type: ['string', 'null'] } },
    },
  });
  await tool.run();
  assert.deepEqual(tool.posts[0].arguments, { maybe: null });
  tool.client.dispose();
});

test('what was typed survives a search and another tab', async () => {
  const tool = await use(ORDER);
  await tool.fill({ item: 'tea' });
  tab(await tool.render(), 'servers').props.onClick();
  await tool.render();
  tab(await tool.render(), 'tools').props.onClick();
  await tool.render();
  assert.equal((await tool.field('item')).props.value, 'tea');
  tool.client.dispose();
});

test('a long list of tools can be searched', async () => {
  const tools = Array.from({ length: 30 }, (_tool, n) => ({ name: `tool_${n}`, ...(n === 7 ? { description: 'Reads Invoices' } : {}) }));
  const { client } = await open({ '/api/mcp/tools': () => ({ ok: true, tools }) });
  tab(await client.renderPanel(), 'tools').props.onClick();
  button(await client.renderPanel(), 'Discover tools').props.onClick();
  await settle();
  const search = async (value) => {
    findAll(await client.renderPanel(), (node) => node.props.type === 'search')[0].props.onChange({ target: { value } });
    return textOf(await client.renderPanel());
  };
  const found = await search('invoices tool');
  assert.match(found, /1 of 30 tools/);
  assert.match(found, /tool_7/);
  assert.doesNotMatch(found, /tool_8/);
  assert.match(await search('zzz'), /No tool with these words/);
  await search('');
  labelled(await client.renderPanel(), 'Use: tool_8').props.onClick();
  assert.match(await search('zzz'), /tool_8.*Run tool/s, 'the open tool stays');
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
  labelled(await client.renderPanel(), 'Use: alpha_only').props.onClick();
  findAll(await client.renderPanel(), (node) => node.type === 'form')[0].props.onSubmit({ preventDefault() {} });
  button(await client.renderPanel(), 'Cancel').props.onClick();
  await new Promise((resolve) => { setTimeout(resolve, 20); });
  const tree = await client.renderPanel();
  assert.match(textOf(tree), /You stopped waiting for this tool/);
  assert.equal(button(tree, 'Run tool').props.disabled, false);
  client.dispose();
});
