import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SECTION_NAME, STATE_PATH, apply } from '../index.js';
import { createCrewOps, defaultAvatar, emptyCrew, parseCrew, assistantText } from '../crew.js';
import { createContext, makeReq, makeRes } from './helpers.mjs';

const flush = () => new Promise((resolve) => setImmediate(resolve));

function fakeSessions() {
  const calls = { create: [], prompt: [], rename: [] };
  let next = 1;
  return {
    calls,
    async create(request) { calls.create.push(request); return { sessionId: `s-new-${next++}` }; },
    async prompt(request) { calls.prompt.push(request); return { accepted: true }; },
    async rename(request) { calls.rename.push(request); return { title: request.title, seq: 1 }; },
  };
}

async function setup({ sessions } = {}) {
  const env = createContext({ sessions });
  const file = join(mkdtempSync(join(tmpdir(), 'grok-crew-')), 'state.json');
  apply(env.ctx, { stateFile: file });
  await flush();
  const call = async (body) => {
    const res = makeRes();
    await env.routes.get(STATE_PATH).handler(makeReq(body ? 'POST' : 'GET', body), res);
    return { status: res.statusCode, body: res.json() };
  };
  return { ...env, file, call };
}

test('avatars are deterministic and parseCrew drops malformed data', () => {
  assert.deepEqual(defaultAvatar('Mika'), defaultAvatar('Mika'));
  const crew = parseCrew({
    seeded: true,
    agents: [{ id: 'a_0000000a', name: 'Ok', avatar: { color: 'red', face: 'nope' } }, { id: 'bad', name: 'X' }, { id: 'a_0000000b', name: '' }],
    bindings: { s1: 'a_0000000a', s2: 'a_ffffffff' },
  });
  assert.equal(crew.agents.length, 1);
  assert.match(crew.agents[0].avatar.color, /^#/);
  assert.deepEqual(crew.bindings, { s1: 'a_0000000a' });
  assert.deepEqual(parseCrew(null), emptyCrew());
});

test('due routines fire once per day at their local minute and weekday', () => {
  const ops = createCrewOps(() => new Date(2026, 11, 21, 8, 0));
  const crew = emptyCrew();
  const agent = ops.create(crew, { name: 'Mika' });
  const routine = ops.addRoutine(crew, agent.id, { title: 'Brief', prompt: 'news', time: '08:00' });
  ops.addRoutine(crew, agent.id, { title: 'Weekdays', prompt: 'x', time: '08:00', days: [1, 2, 3, 4, 5] });
  const sunday8 = new Date(2026, 11, 20, 8, 0);
  assert.deepEqual(ops.dueRoutines(crew, sunday8).map((d) => d.routine.title), ['Brief']);
  assert.equal(ops.dueRoutines(crew, new Date(2026, 11, 20, 8, 1)).length, 0);
  routine.lastRunAt = sunday8.toISOString();
  assert.equal(ops.dueRoutines(crew, sunday8).length, 0);
  assert.throws(() => ops.addRoutine(crew, agent.id, { title: 'x', prompt: 'y', time: '25:00' }), /HH:MM/);
});

test('assistantText reads committed assistant messages and skips reasoning', () => {
  const event = { type: 'assistant/message', data: { message: { content: [{ type: 'reasoning', text: 'hmm' }, { type: 'text', text: 'Bom dia!' }] } } };
  assert.equal(assistantText(event), 'Bom dia!');
});

test('starter crew is seeded and exposed to the panel', async () => {
  const { call } = await setup();
  const { body } = await call();
  assert.deepEqual(body.crew.agents.map((a) => a.name), ['Mika', 'Radar', 'Byte']);
  assert.equal(body.crew.schedulerReady, false);
  assert.ok(body.crew.options.faces.includes('wink'));
});

test('a bound session speaks as its agent; others keep the global personality', async () => {
  const { call, sections, commands } = await setup();
  const mika = (await call()).body.crew.agents[0];
  const bound = await commands.get('agent').handler({ agent: { id: 's-1' }, rawInput: 'mika' });
  assert.equal(bound.kind, 'success');
  const section = sections.get(SECTION_NAME);
  const text = section.text({ session: { id: 's-1' } });
  assert.match(text, /You are Mika/);
  assert.match(text, /Grok mode/);
  assert.doesNotMatch(section.text({ session: { id: 's-2' } }), /You are Mika/);
  await call({ action: 'update-agent', id: mika.id, patch: { persona: 'Always rhymes.', mode: 'fun' } });
  assert.match(section.text({ session: { id: 's-1' } }), /Always rhymes\.[\s\S]*Fun mode/);
  await commands.get('agent').handler({ agent: { id: 's-1' }, rawInput: 'off' });
  assert.doesNotMatch(section.text({ session: { id: 's-1' } }), /You are Mika/);
  const missing = await commands.get('agent').handler({ agent: { id: 's-1' }, rawInput: 'Nobody' });
  assert.equal(missing.kind, 'error');
});

test('panel creates, edits, and deletes agents and routines', async () => {
  const { call } = await setup();
  const created = await call({ action: 'create-agent', agent: { name: 'Luna', tagline: 'Poeta', avatar: { color: '#ec4899', face: 'wink', shape: 'ghost' } } });
  assert.equal(created.status, 200);
  const luna = created.body.agent;
  assert.deepEqual(luna.avatar, { color: '#ec4899', face: 'wink', shape: 'ghost' });
  assert.equal((await call({ action: 'create-agent', agent: { name: 'luna' } })).status, 409);
  const added = await call({ action: 'add-routine', agentId: luna.id, routine: { title: 'Haicai', prompt: 'Write a haiku', time: '7:30' } });
  assert.equal(added.body.routine.time, '07:30');
  const toggled = await call({ action: 'update-routine', agentId: luna.id, routineId: added.body.routine.id, patch: { enabled: false } });
  assert.equal(toggled.body.routine.enabled, false);
  assert.equal((await call({ action: 'add-routine', agentId: luna.id, routine: { title: 'x', prompt: 'y', time: 'soon' } })).status, 400);
  await call({ action: 'delete-routine', agentId: luna.id, routineId: added.body.routine.id });
  const deleted = await call({ action: 'delete-agent', id: luna.id });
  assert.ok(!deleted.body.crew.agents.some((a) => a.id === luna.id));
  assert.equal((await call({ action: 'delete-agent', id: luna.id })).status, 404);
});

test('open-agent creates one titled home session and reuses it; run-routine prompts it', async () => {
  const sessions = fakeSessions();
  const { call, file } = await setup({ sessions });
  const mika = (await call()).body.crew.agents[0];
  const opened = await call({ action: 'open-agent', agentId: mika.id });
  assert.deepEqual([opened.body.sessionId, opened.body.created], ['s-new-1', true]);
  assert.deepEqual(sessions.calls.rename, [{ sessionId: 's-new-1', title: 'Mika' }]);
  const again = await call({ action: 'open-agent', agentId: mika.id });
  assert.deepEqual([again.body.sessionId, again.body.created], ['s-new-1', false]);
  const run = await call({ action: 'run-routine', agentId: mika.id, routineId: mika.routines[0].id });
  assert.equal(run.status, 200);
  assert.equal(sessions.calls.prompt[0].sessionId, 's-new-1');
  assert.match(sessions.calls.prompt[0].content[0].text, /^\[Routine: Resumo diário/);
  const saved = JSON.parse(readFileSync(file, 'utf8'));
  assert.ok(saved.crew.agents[0].routines[0].lastRunAt);
  assert.equal(saved.crew.bindings['s-new-1'], mika.id);
});

test('without a session controller, opening an agent reports 503', async () => {
  const { call } = await setup();
  const mika = (await call()).body.crew.agents[0];
  assert.equal((await call({ action: 'open-agent', agentId: mika.id })).status, 503);
});

test('assistant replies update the agent preview and agent_routine_create uses the binding', async () => {
  const { call, commands, listeners, tools } = await setup();
  await commands.get('agent').handler({ agent: { id: 's-9' }, rawInput: 'Byte' });
  listeners.get('session/event')({ header: { id: 's-9' } }, { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: 'Testes passando   ✅' }] } } });
  await flush();
  const byte = (await call()).body.crew.agents.find((a) => a.name === 'Byte');
  assert.equal(byte.lastMessage.text, 'Testes passando ✅');
  const out = JSON.parse(await tools.get('agent_routine_create').execute({ title: 'CI', time: '09:00', prompt: 'check CI' }, { agent: { id: 's-9' } }));
  assert.equal(out.ok, true);
  assert.equal(out.agent, 'Byte');
  const unbound = JSON.parse(await tools.get('agent_routine_create').execute({ title: 'CI', time: '09:00', prompt: 'x' }, { agent: { id: 's-0' } }));
  assert.equal(unbound.ok, false);
});

test('agents talk like people: human voice, no follow-up block, honest about being an AI', async () => {
  const { sections, commands } = await setup();
  await commands.get('agent').handler({ agent: { id: 's-h' }, rawInput: 'Mika' });
  const text = sections.get(SECTION_NAME).text({ session: { id: 's-h' } });
  assert.match(text, /texting someone they know/);
  assert.match(text, /Never claim to be a person/);
  assert.doesNotMatch(text, /↳/);
});

test('bound sessions get a runtime context with local time, routines, and teammates', async () => {
  const { contexts, commands } = await setup();
  await commands.get('agent').handler({ agent: { id: 's-c' }, rawInput: 'Mika' });
  const context = contexts.get('grok-mode:agent');
  const text = context.text({ session: { id: 's-c' } });
  assert.match(text, /^<grok-mode-agent>/);
  assert.match(text, /Local time: .*\(around \d\d:00\)/);
  assert.match(text, /"Resumo diário: notícias e IA" at 08:00/);
  assert.match(text, /teammates.*Radar.*Byte/);
  assert.equal(context.text({ session: { id: 'unbound' } }), '');
});

test('the panel sees which session belongs to which agent', async () => {
  const { call, commands } = await setup();
  await commands.get('agent').handler({ agent: { id: 's-b' }, rawInput: 'Radar' });
  const { body } = await call();
  const radar = body.crew.agents.find((a) => a.name === 'Radar');
  assert.equal(body.crew.bindings['s-b'], radar.id);
});

test('prompt-session sends only into chats that belong to an agent', async () => {
  const sessions = fakeSessions();
  const { call, commands } = await setup({ sessions });
  await commands.get('agent').handler({ agent: { id: 's-p' }, rawInput: 'Mika' });
  assert.equal((await call({ action: 'prompt-session', sessionId: 's-p', text: 'Oi!' })).status, 200);
  assert.equal(sessions.calls.prompt.at(-1).sessionId, 's-p');
  assert.equal((await call({ action: 'prompt-session', sessionId: 's-x', text: 'Oi!' })).status, 404);
});
