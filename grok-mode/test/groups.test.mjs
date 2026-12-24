import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SECTION_NAME, STATE_PATH, apply } from '../index.js';
import { parseCrew } from '../crew.js';
import { createHost } from '../../test/support/host.mjs';

/** Session controller whose chats record the model chosen for them. */
function fakeSessions() {
  const models = new Map();
  let next = 1;
  return {
    models,
    async create() { return { sessionId: `s-${next++}` }; },
    async prompt() { return { accepted: true }; },
    async rename() {},
    async selectModel() { assert.fail('selectModel would change the default model of every new chat'); },
    async resolveAgent(id) { return { agent: { model: { select: (choice) => models.set(id, choice) } } }; },
  };
}

const llm = {
  listProviders: () => [{ id: 'deepseek', name: 'DeepSeek' }, { id: 'down', name: 'Down' }],
  async listModels(provider) {
    if (provider === 'down') throw new Error('offline');
    return [{ id: 'fast', name: 'Fast' }, { id: 'deep', name: 'Deep' }];
  },
};

async function setup() {
  const sessions = fakeSessions();
  const env = createHost({ sessions, llm });
  const stateFile = join(mkdtempSync(join(tmpdir(), 'grok-groups-')), 'state.json');
  apply(env.ctx, { stateFile });
  await new Promise((resolve) => setImmediate(resolve));
  const act = async (body) => {
    const res = await env.call('POST', STATE_PATH, body);
    return { status: res.statusCode, ...res.json() };
  };
  const { crew } = (await env.call('GET', STATE_PATH)).json();
  const prompt = (id) => env.sections.get(SECTION_NAME).text({ session: { id } });
  return { ...env, sessions, stateFile, act, prompt, agents: crew.agents };
}

test('a group chat gives the model every member and nobody else', async () => {
  const { act, prompt, agents: [mika, radar, byte] } = await setup();
  const { group } = await act({ action: 'create-group', group: { name: 'Launch', memberIds: [radar.id, byte.id] } });
  const { sessionId } = await act({ action: 'open-group', id: group.id });
  const text = prompt(sessionId);
  assert.match(text, /Group chat "Launch"/);
  for (const agent of [radar, byte]) assert.ok(text.includes(agent.persona), `${agent.name} speaks in character`);
  assert.ok(!text.includes(mika.persona));
  assert.equal((await act({ action: 'open-group', id: group.id })).sessionId, sessionId, 'the group keeps its chat');
  const fresh = await act({ action: 'open-group', id: group.id, fresh: true });
  assert.notEqual(fresh.sessionId, sessionId);
  assert.match(prompt(sessionId), /Group chat/, 'earlier group chats stay group chats');
});

test('invalid groups are refused', async () => {
  const { act, agents: [a, b] } = await setup();
  assert.equal((await act({ action: 'create-group', group: { name: 'Solo', memberIds: [a.id, a.id] } })).status, 400);
  assert.equal((await act({ action: 'create-group', group: { name: 'Ghost', memberIds: [a.id, 'a_ffffffff'] } })).status, 400);
  assert.equal((await act({ action: 'create-group', group: { name: ' ', memberIds: [a.id, b.id] } })).status, 400);
  await act({ action: 'create-group', group: { name: 'Pair', memberIds: [a.id, b.id] } });
  assert.equal((await act({ action: 'create-group', group: { name: 'pair', memberIds: [a.id, b.id] } })).status, 409);
  assert.equal((await act({ action: 'open-group', id: 'g_00000000' })).status, 404);
});

test('deleting an agent takes it out of its groups, and deleting a group frees its chat', async () => {
  const { act, prompt, agents: [a, b, c] } = await setup();
  const trio = (await act({ action: 'create-group', group: { name: 'Trio', memberIds: [a.id, b.id, c.id] } })).group;
  await act({ action: 'create-group', group: { name: 'Pair', memberIds: [a.id, b.id] } });
  const { sessionId } = await act({ action: 'open-group', id: trio.id });
  const { crew } = await act({ action: 'delete-agent', id: a.id });
  assert.deepEqual(crew.groups.map((g) => [g.name, g.memberIds]), [['Trio', [b.id, c.id]]]);
  assert.ok(!prompt(sessionId).includes(`## ${a.name}`));
  await act({ action: 'delete-group', id: trio.id });
  assert.doesNotMatch(prompt(sessionId), /Group chat/);
});

test('groups and their chats survive a restart', async () => {
  const { act, stateFile, agents: [a, b] } = await setup();
  const { group } = await act({ action: 'create-group', group: { name: 'Pair', memberIds: [a.id, b.id] } });
  const { sessionId } = await act({ action: 'open-group', id: group.id });
  const crew = parseCrew(JSON.parse(readFileSync(stateFile, 'utf8')).crew);
  assert.deepEqual(crew.groups, [{ ...group, homeSessionId: sessionId }]);
  assert.equal(crew.bindings[sessionId], group.id);
});

test('the catalog survives a provider that is down', async () => {
  const { act } = await setup();
  const { catalog } = await act({ action: 'list-models' });
  assert.deepEqual(catalog.map((g) => [g.provider, g.models.map((m) => m.id)]), [['deepseek', ['fast', 'deep']], ['down', []]]);
});

test('an agent runs its chats on its own model, new and current', async () => {
  const { act, sessions, agents: [a, b] } = await setup();
  const deep = { provider: 'deepseek', model: 'deep' };
  const fast = { provider: 'deepseek', model: 'fast' };
  await act({ action: 'update-agent', id: a.id, patch: { model: deep } });
  const { sessionId } = await act({ action: 'open-agent', agentId: a.id });
  assert.deepEqual(sessions.models.get(sessionId), deep);
  await act({ action: 'update-agent', id: a.id, patch: { model: fast } });
  assert.deepEqual(sessions.models.get(sessionId), fast);
  const plain = await act({ action: 'open-agent', agentId: b.id });
  assert.ok(!sessions.models.has(plain.sessionId), 'agents without a choice stay on the default');
  const reset = await act({ action: 'update-agent', id: a.id, patch: { model: null } });
  assert.equal(reset.agent.model, null);
});

test('an unlisted model is refused, and one that went away does not block the chat', async () => {
  const { act, warnings, sessions, agents: [a] } = await setup();
  const refused = await act({ action: 'update-agent', id: a.id, patch: { model: { provider: 'deepseek', model: 'nope' } } });
  assert.equal(refused.status, 409);
  assert.equal(refused.error.code, 'model_unavailable');
  await act({ action: 'update-agent', id: a.id, patch: { model: { provider: 'deepseek', model: 'deep' } } });
  const listModels = llm.listModels;
  llm.listModels = async () => [];
  try {
    const opened = await act({ action: 'open-agent', agentId: a.id });
    assert.equal(opened.status, 200);
    assert.ok(!sessions.models.has(opened.sessionId));
    assert.equal(warnings.length, 1);
  } finally {
    llm.listModels = listModels;
  }
});
