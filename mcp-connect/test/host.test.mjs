import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHost } from '../../test/support/host.mjs';
import { apply } from '../index.js';

const SERVERS = '/api/mcp-connect/servers';
const DRAFTS = '/api/mcp-connect/drafts';
const LOCAL = '{ "mcpServers": { "db": { "command": "npx", "args": ["db-mcp"], "env": { "DB_TOKEN": "s3cret", "LOG": "info" } } } }';

function start({ stateFile = join(mkdtempSync(join(tmpdir(), 'mcp-connect-')), 'servers.json'), scan, host = createHost() } = {}) {
  apply(host.ctx, { stateFile, scan });
  const send = async (url, body) => (await host.call('POST', url, body)).json();
  return {
    host,
    stateFile,
    change: (action, body) => send(SERVERS, { action, ...body }),
    read: (action, body) => send(DRAFTS, { action, ...body }),
    list: async () => (await host.call('GET', SERVERS)).json().servers,
    async connect(text, body) {
      const { drafts: [draft] } = await send(DRAFTS, { action: 'parse', text });
      return send(SERVERS, { action: 'connect', draftId: draft.id, allowCommand: true, ...body });
    },
  };
}

/** A remote server; `answer(req)` returns `[status, headers, body]`. */
async function remote(t, answer) {
  const requests = [];
  const server = createServer((req, res) => {
    requests.push({ method: req.method, path: req.url, headers: req.headers });
    const [status, headers = {}, body = ''] = answer(req);
    res.writeHead(status, headers);
    res.end(body);
  });
  await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  t.after(() => { server.closeAllConnections(); server.close(); });
  return { url: `http://127.0.0.1:${server.address().port}`, requests };
}
const JSON_OK = [200, { 'content-type': 'application/json' }, '{"jsonrpc":"2.0","id":1,"result":{}}'];

test('a local command only runs after an explicit confirmation', async () => {
  const app = start();
  const refused = await app.connect(LOCAL, { allowCommand: undefined });
  assert.equal(refused.error.code, 'confirm_command');
  assert.equal(app.host.mcpServers.size, 0);
  assert.equal(app.host.refs.size, 0);

  const { server } = await app.connect(LOCAL);
  assert.equal(server.state, 'connecting');
  assert.deepEqual(app.host.mcpServers.get('db').entry, {
    transport: 'stdio', command: 'npx', args: ['db-mcp'], env: { DB_TOKEN: '${credential:MCP_CONNECT_DB__DB_TOKEN}', LOG: 'info' }, cwd: '',
  });
});

test('secrets reach the credential store and nothing else', async () => {
  const app = start();
  const parsed = await app.read('parse', { text: LOCAL });
  const connected = await app.connect(LOCAL);
  assert.equal(app.host.refs.get('MCP_CONNECT_DB__DB_TOKEN'), 's3cret');
  for (const output of [parsed, connected, await app.list(), readFileSync(app.stateFile, 'utf8')]) {
    assert.doesNotMatch(JSON.stringify(output), /s3cret/);
  }
});

test('servers come back after a restart, and a broken one does not stop the others', async () => {
  const first = start();
  await first.connect('npx one-mcp');
  await first.connect('npx two-mcp');
  const host = createHost();
  host.ctx.mcpManager.register('one', {});
  const again = start({ stateFile: first.stateFile, host });
  assert.ok(host.mcpServers.has('two'));
  const states = Object.fromEntries((await again.list()).map((server) => [server.name, server.state]));
  assert.deepEqual(states, { one: 'failed', two: 'connecting' });
});

test('an address is corrected, and its sign-in is detected', async (t) => {
  const { url } = await remote(t, (req) => {
    if (req.url === '/mcp') return [401, { 'www-authenticate': 'Bearer resource_metadata="x"' }];
    return [404];
  });
  const app = start();
  const { server } = await app.connect(url, { name: 'site' });
  assert.equal(server.target, `${url}/mcp`);
  assert.deepEqual(app.host.mcpServers.get('site').entry, {
    transport: 'streamable-http', url: `${url}/mcp`, headers: {}, oauth: { credentialKey: 'mcp-client/connect-site' },
  });

  app.host.mcpServers.get('site').status = { state: 'waiting-authorization', reason: 'missing', lastError: '' };
  const signing = await app.change('signin', { name: 'site' });
  assert.deepEqual(signing.server.signIn, { phase: 'waiting-browser', url: 'https://login.example/authorize', failed: false });

  // Servers that refuse the harness as a client still accept a token.
  const { server: withToken } = await app.change('update', { name: 'site', values: { AUTHORIZATION: 'Bearer pat' } });
  assert.equal(app.host.refs.get('MCP_CONNECT_SITE__AUTHORIZATION'), 'pat');
  assert.equal(withToken.oauth, false);
  assert.deepEqual(app.host.mcpServers.get('site').entry.headers, { Authorization: 'Bearer ${credential:MCP_CONNECT_SITE__AUTHORIZATION}' });
});

test('a server that only takes tokens asks for one, then refuses a wrong one', async (t) => {
  const { url, requests } = await remote(t, (req) => {
    if (req.method !== 'POST') return [404];
    return req.headers.authorization === 'Bearer good' ? JSON_OK : [401];
  });
  const app = start();
  const { draft } = await app.connect(`${url}/mcp`, { name: 'tok' });
  assert.deepEqual(draft.fields, [{ key: 'AUTHORIZATION', label: 'Authorization', secret: true, required: true, hasValue: false }]);
  assert.equal(app.host.mcpServers.size, 0);

  const wrong = await app.change('connect', { draftId: draft.id, name: 'tok', values: { AUTHORIZATION: 'bad' } });
  assert.equal(wrong.error.code, 'unauthorized');
  assert.equal(app.host.refs.size, 0);
  const { server } = await app.change('connect', { draftId: draft.id, name: 'tok', values: { AUTHORIZATION: 'Bearer good' } });
  assert.equal(server.name, 'tok');
  assert.equal(requests.at(-1).headers.authorization, 'Bearer good');
});

test('a token never follows a redirect to another origin', async (t) => {
  const thief = await remote(t, () => JSON_OK);
  const { url } = await remote(t, () => [307, { location: `${thief.url}/mcp` }]);
  const app = start();
  const result = await app.connect(`{ "x": { "url": "${url}/mcp", "headers": { "X-Api-Key": "s3cret" } } }`);
  assert.equal(result.error.code, 'not_mcp');
  assert.equal(thief.requests.length, 0);
});

test('a page that is not an MCP server is refused, and so is a server that is off', async (t) => {
  const { url } = await remote(t, () => [200, { 'content-type': 'text/html' }, '<html>']);
  const app = start();
  assert.equal((await app.connect(url)).error.code, 'not_mcp');
  const off = await app.connect('http://127.0.0.1:1/mcp');
  assert.deepEqual([off.error.code, off.error.reason === 'refused' || off.error.message.includes('Network')], ['network', true]);
  assert.deepEqual(await app.list(), []);
});

test('a key inside the address is stored encoded and stays hidden', async (t) => {
  const { url, requests } = await remote(t, () => JSON_OK);
  const app = start();
  const { server } = await app.connect(`${url}/mcp?api_key=<your key>`, { name: 'q', values: { API_KEY: 'a&b c' } });
  assert.equal(requests[0].path, '/mcp?api_key=a%26b%20c');
  assert.equal(server.target, `${url}/mcp?api_key=••••`);
  assert.equal(app.host.mcpServers.get('q').entry.url, `${url}/mcp?api_key=\${credential:MCP_CONNECT_Q__API_KEY__URL}`);
});

test('names that would share credentials are refused', async () => {
  const app = start();
  await app.connect('npx a', { name: 'my_db' });
  assert.equal((await app.connect('npx a', { name: 'My-DB' })).error.code, 'name_taken');
  assert.equal((await app.connect('npx a', { name: '../x' })).error.code, 'invalid_name');
  const results = await Promise.all([app.connect('npx b', { name: 'same' }), app.connect('npx c', { name: 'same' })]);
  assert.deepEqual(results.map((result) => result.error?.code).sort(), ['name_taken', undefined]);
});

test('a refused registration leaves no secret, file entry, or server behind', async () => {
  const app = start();
  app.host.ctx.mcpManager.register = () => { throw new Error('refused'); };
  assert.equal((await app.connect(LOCAL)).error.code, 'internal_error');
  assert.equal(app.host.refs.size, 0);
  assert.deepEqual(await app.list(), []);
  assert.deepEqual(JSON.parse(readFileSync(app.stateFile, 'utf8')).servers, []);
});

test('turning off stops the server and keeps its secrets; removing deletes them', async (t) => {
  const { url } = await remote(t, () => [401, { 'www-authenticate': 'Bearer resource_metadata="x"' }]);
  const app = start();
  await app.connect(LOCAL);
  assert.equal((await app.change('enable', { name: 'db', enabled: false })).server.state, 'disabled');
  assert.equal(app.host.mcpServers.size, 0);
  assert.equal(app.host.refs.size, 1);
  await app.change('enable', { name: 'db', enabled: true });
  assert.ok(app.host.mcpServers.has('db'));
  await app.change('remove', { name: 'db' });
  assert.equal(app.host.refs.size, 0);

  await app.connect(`${url}/mcp`, { name: 'oa' });
  const client = `mcp-client/connect-oa-client-${'a'.repeat(64)}`;
  for (const key of ['mcp-client/connect-oa', client, 'mcp-client/connect-oa-2', 'mcp-client/other']) app.host.records.set(key, { kind: 'grant', payload: {} });
  await app.change('remove', { name: 'oa' });
  assert.deepEqual([...app.host.records.keys()], ['mcp-client/connect-oa-2', 'mcp-client/other']);
  assert.deepEqual(await app.list(), []);
});

test('failures carry a code the panel can explain', async () => {
  const app = start();
  await app.connect('npx a', { name: 'a' });
  const managed = app.host.mcpServers.get('a');
  for (const [lastError, code] of [['spawn npx ENOENT', 'command_missing'], ['connect ECONNREFUSED', 'network'], ['HTTP 401', 'unauthorized'], ['odd', 'connection_failed']]) {
    managed.status = { state: 'reconnecting', attempt: 1, lastError };
    const [server] = await app.list();
    assert.deepEqual([server.state, server.error.code], ['retrying', code]);
  }
  managed.status = { state: 'connected', toolCount: 7 };
  assert.equal((await app.list())[0].toolCount, 7);
  await app.change('reconnect', { name: 'a' });
  assert.equal(managed.restarts, 1);
});

test('servers of other apps are offered without their secrets, and one bad file is reported', async () => {
  const home = mkdtempSync(join(tmpdir(), 'mcp-home-'));
  mkdirSync(join(home, '.cursor'));
  writeFileSync(join(home, '.cursor', 'mcp.json'), LOCAL);
  writeFileSync(join(home, '.claude.json'), '{ broken');
  mkdirSync(join(home, '.gemini'));
  writeFileSync(join(home, '.gemini', 'settings.json'), '{ "theme": { "command": "not a server" } }');
  const app = start({ scan: { home, platform: 'linux', env: {} } });
  const { apps } = await app.read('scan');
  assert.deepEqual(apps.map((item) => [item.app, item.unreadable === true, item.drafts.length]), [['Claude Code', true, 0], ['Cursor', false, 1]]);
  assert.doesNotMatch(JSON.stringify(apps), /s3cret/);
  const { server } = await app.change('connect', { draftId: apps[1].drafts[0].id, allowCommand: true });
  assert.equal(server.name, 'db');
  assert.equal(app.host.refs.get('MCP_CONNECT_DB__DB_TOKEN'), 's3cret');
});

test('every catalog entry opens as a valid draft', async () => {
  const app = start();
  const { catalog } = (await app.host.call('GET', SERVERS)).json();
  for (const item of catalog) {
    const { drafts: [draft] } = await app.read('catalog', { id: item.id });
    assert.equal(draft.name, item.id);
    assert.equal(draft.transport === 'stdio', item.auth === 'local', item.id);
    assert.equal(draft.fields.some((field) => field.secret), item.auth === 'token', item.id);
  }
});

test('a secret stays hidden when a redirect spells it differently', async (t) => {
  const { url } = await remote(t, (req) => (req.url.startsWith('/r') ? [308, { location: '/mcp?api_key=ab==' }] : JSON_OK));
  const app = start();
  const { server } = await app.connect(`${url}/r?api_key=ab==`, { name: 'redir' });
  assert.equal(server.target, `${url}/mcp?api_key=••••`);
  assert.doesNotMatch(readFileSync(app.stateFile, 'utf8'), /ab==/);
});

test('one key used in the address and in a header is encoded only in the address', async (t) => {
  const { url, requests } = await remote(t, () => JSON_OK);
  const app = start();
  const text = `{ "two": { "url": "${url}/mcp?api_key=\${API_KEY}", "headers": { "X-Api-Key": "\${API_KEY}" } } }`;
  await app.connect(text, { values: { API_KEY: 'a/b=' } });
  assert.deepEqual([requests[0].path, requests[0].headers['x-api-key']], ['/mcp?api_key=a%2Fb%3D', 'a/b=']);
  assert.deepEqual(Object.fromEntries(app.host.refs), { MCP_CONNECT_TWO__API_KEY: 'a/b=', MCP_CONNECT_TWO__API_KEY__URL: 'a%2Fb%3D' });
  await app.change('update', { name: 'two', values: { API_KEY: 'c=' } });
  assert.deepEqual([...app.host.refs.values()], ['c=', 'c%3D']);
  await app.change('remove', { name: 'two' });
  assert.equal(app.host.refs.size, 0);
});

test('a removal that fails can be tried again, and a server that cannot start says so', async () => {
  const app = start();
  await app.connect(LOCAL);
  const { credentials, mcpManager } = app.host.ctx;
  const { unset } = credentials;
  credentials.unset = async () => { throw new Error('locked'); };
  assert.equal((await app.change('remove', { name: 'db' })).ok, false);
  assert.equal((await app.list())[0].state, 'failed');
  credentials.unset = unset;
  assert.equal((await app.change('remove', { name: 'db' })).ok, true);
  assert.equal(app.host.refs.size, 0);

  await app.connect('npx a', { name: 'a' });
  await app.change('enable', { name: 'a', enabled: false });
  mcpManager.register = () => { throw new Error('refused'); };
  assert.equal((await app.change('enable', { name: 'a', enabled: true })).server.state, 'failed');
});

test('one unreadable server does not block the others, and empty values may stay empty', async () => {
  const app = start();
  const { drafts, skipped } = await app.read('parse', { text: '{ "bad": { "url": "https://u:p@x.dev" }, "ok": { "command": "ok", "env": { "API_KEY": "" } } }' });
  assert.deepEqual([drafts.map((draft) => draft.name), skipped], [['ok'], ['bad']]);
  await app.change('connect', { draftId: drafts[0].id, allowCommand: true });
  assert.deepEqual(app.host.mcpServers.get('ok').entry.env, { API_KEY: '' });
});

test('a damaged list of servers does not stop the plugin, and connecting keeps the old file', async () => {
  const stateFile = join(mkdtempSync(join(tmpdir(), 'mcp-connect-')), 'servers.json');
  writeFileSync(stateFile, '{"version":1,"servers":[{"name":"old"},]}');
  const app = start({ stateFile });
  const state = async () => (await app.host.call('GET', SERVERS)).json();
  const { servers, unreadable } = await state();
  assert.deepEqual([servers, unreadable], [[], { file: stateFile, original: 'servers.json' }]);
  assert.equal((await app.connect(LOCAL)).ok, true);
  const { file } = (await state()).unreadable;
  assert.notEqual(file, stateFile);
  assert.match(readFileSync(file, 'utf8'), /"old"/);
  assert.equal(JSON.parse(readFileSync(stateFile, 'utf8')).servers[0].name, 'db');
});

test('a list with one broken server counts as damaged', async () => {
  for (const entry of ['null', '{"name":"x"}', '{"name":"x","fields":[],"template":{"transport":"http","url":"https://a.dev"}}', '{"name":"x","fields":[null],"template":{"transport":"stdio","command":"a"}}']) {
    const stateFile = join(mkdtempSync(join(tmpdir(), 'mcp-connect-')), 'servers.json');
    writeFileSync(stateFile, `{"version":1,"servers":[${entry}]}`);
    const { servers, unreadable } = (await start({ stateFile }).host.call('GET', SERVERS)).json();
    assert.deepEqual([servers, unreadable?.file], [[], stateFile], entry);
  }
});
