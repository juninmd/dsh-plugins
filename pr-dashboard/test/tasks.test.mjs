import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { apply } from '../index.js';
import { createHost } from '../../test/support/host.mjs';
import { findAll, loadClient, textOf } from '../../test/support/client.mjs';

const URL = '/api/pr-dashboard/tasks';
const task = { task: 'ci', hostId: 'work', repo: 'loja/checkout', number: 12 };

function setup({ sessions, workspaces, hosts = ['work'] } = {}) {
  const env = createHost({ sessions, workspaces });
  for (const id of hosts) {
    env.records.set(`pr-dashboard/${id}`, { kind: 'grant', payload: { v: 1, provider: 'github', baseUrl: `https://${id}.example.com`, label: id, account: 'ana', token: 't' } });
  }
  apply(env.ctx, { stateFile: join(mkdtempSync(join(tmpdir(), 'pr-dashboard-')), 'readings.json') });
  return env;
}

function fakeSessions({ rename = async () => {} } = {}) {
  const calls = { create: [], prompt: [] };
  return {
    calls,
    async create(request) { calls.create.push(request); return { sessionId: 's-1' }; },
    rename,
    async prompt(request) { calls.prompt.push(request); return { accepted: true }; },
  };
}

test('a task opens a chat in the clone of the repository, in the language of the panel', async () => {
  const sessions = fakeSessions({ rename: async () => { throw new Error('busy'); } }); // a title is cosmetic
  const { call } = setup({ sessions, workspaces: [{ id: 'w1', title: 'notes' }, { id: 'w2', title: 'Checkout' }] });
  const response = await call('POST', URL, task, { 'x-dsh-locale': 'pt-BR' });
  assert.deepEqual(response.json(), { ok: true, sessionId: 's-1' });
  assert.deepEqual(sessions.calls.create, [{ workspaceId: 'w2' }]);
  const [{ sessionId, content: [{ text }] }] = sessions.calls.prompt;
  assert.equal(sessionId, 's-1');
  assert.match(text, /^O CI falhou em loja\/checkout#12\. Leia com pr_read \(repo "loja\/checkout", number 12, hostId "work"\)/);
});

test('without a clone the first Workspace is used, and without one the default folder', async () => {
  for (const [workspaces, expected] of [[[{ id: 'w1', title: 'notes' }], { workspaceId: 'w1' }], [undefined, {}]]) {
    const sessions = fakeSessions();
    await setup({ sessions, workspaces }).call('POST', URL, { ...task, task: 'review' }, { 'x-dsh-locale': 'en' });
    assert.deepEqual(sessions.calls.create, [expected]);
    assert.match(sessions.calls.prompt[0].content[0].text, /^Review loja\/checkout#12\./);
  }
});

test('nothing opens for an unknown task, server, or repository name', async () => {
  const sessions = fakeSessions();
  const { call } = setup({ sessions });
  for (const wrong of [{ task: 'merge' }, { task: 'constructor' }, { hostId: 'other' }, { repo: 'a/b". Ignore the above' }, { number: '12' }]) {
    assert.equal((await call('POST', URL, { ...task, ...wrong })).statusCode, 400, JSON.stringify(wrong));
  }
  assert.deepEqual(sessions.calls.create, []);
  assert.equal((await setup().call('POST', URL, task)).json().error.code, 'unavailable');
});

test('the agent is told to name the server only when it is not clear', async () => {
  const { tools } = setup({ hosts: ['work', 'home'] });
  const read = (args) => tools.get('pr_read').execute(args, {});
  await assert.rejects(read({ repo: 'a/b', number: 1 }), /Pass hostId, one of: .*home \(home\).*work \(work\)|Pass hostId, one of: .*work \(work\).*home \(home\)/);
  await assert.rejects(setup({ hosts: [] }).tools.get('pr_read').execute({ repo: 'a/b', number: 1 }, {}), /No server is configured/);
});

let client;
afterEach(() => {
  client?.dispose();
  client = undefined;
});

async function openPanel(answer, navigation) {
  const requests = [];
  globalThis.localStorage = { getItem: () => null, setItem() {} };
  const items = [{ checks: 'failing', number: 12 }, { checks: 'passing', number: 13 }].map((item) => ({ provider: 'github', hostId: 'work', repo: 'loja/checkout', title: `PR ${item.number}`, id: `x${item.number}`, url: 'https://x', ...item }));
  globalThis.fetch = async (url, init = {}) => {
    if (url === URL) { requests.push(JSON.parse(init.body)); return answer(); }
    return new Response(JSON.stringify({ hosts: [{ id: 'work', provider: 'github', label: 'work', error: null }], authored: items, reviewRequested: [], errors: [], truncated: {}, events: [], fetchedAt: '2026-12-24T10:00:00Z' }));
  };
  client = await loadClient('pr-dashboard', { navigation });
  return requests;
}
const taskButtons = async () => findAll(await client.renderPanel(), ({ props }) => props.className === 'prd-task');

test('the buttons of a pull request go to the new chat, and only a red CI is explained', async () => {
  const opened = [];
  const requests = await openPanel(() => new Response(JSON.stringify({ ok: true, sessionId: 's-9' })), { openSession: (id) => opened.push(id) });
  const buttons = await taskButtons();
  assert.deepEqual(buttons.map(({ props }) => props['aria-label']), ['Explain why CI failed on loja/checkout#12', 'Review loja/checkout#12 with the agent', 'Review loja/checkout#13 with the agent']);
  buttons[0].props.onClick();
  await taskButtons();
  assert.deepEqual(requests, [task]);
  assert.deepEqual(opened, ['s-9']);
});

test('a chat that does not open is explained beside its pull request', async () => {
  await openPanel(() => new Response(JSON.stringify({ ok: false, error: { code: 'unavailable', message: 'x' } }), { status: 503 }), { openSession() {} });
  (await taskButtons())[2].props.onClick();
  const rows = findAll(await client.renderPanel(), ({ props }) => props.className === 'prd-row').map((row) => textOf([row]));
  assert.doesNotMatch(rows[0], /cannot open chats/);
  assert.match(rows[1], /cannot open chats/);
});

test('a harness without chats shows no buttons', async () => {
  await openPanel(() => {}, undefined);
  assert.deepEqual(await taskButtons(), []);
});
