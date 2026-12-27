import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SECTION_NAME, STATE_PATH, apply } from '../index.js';
import { MAX_AVATAR_IMAGE_CHARS, createCrewOps, defaultAvatar, emptyCrew, exportProfiles, parseCrew, assistantText } from '../crew.js';
import { installCrew } from '../crew-host.js';
import { createStore } from '../store.js';
import { createHost, makeReq, makeRes } from '../../test/support/host.mjs';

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

async function setup({ sessions, workspaces } = {}) {
  const env = createHost({ sessions, workspaces });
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

test('a scheduled routine runs once per slot, on its weekdays', () => {
  let clock = new Date(2026, 11, 19, 12, 0);
  const ops = createCrewOps(() => clock);
  const crew = emptyCrew();
  const agent = ops.create(crew, { name: 'Mika' });
  ops.addRoutine(crew, agent.id, { title: 'Brief', prompt: 'news', time: '08:00' });
  ops.addRoutine(crew, agent.id, { title: 'Weekdays', prompt: 'x', time: '08:00', days: [1, 2, 3, 4, 5] });
  const due = () => ops.dueRoutines(crew).map(({ routine }) => routine.title);
  assert.deepEqual(due(), [], 'nothing runs for a time before the routine existed');
  clock = new Date(2026, 11, 20, 7, 59); // a Sunday
  assert.deepEqual(due(), []);
  clock = new Date(2026, 11, 20, 8, 0);
  assert.deepEqual(due(), ['Brief']);
  const [{ routine, slot }] = ops.dueRoutines(crew);
  ops.recordRun(crew, agent.id, routine.id, { status: 'running', sessionId: 's', slot });
  assert.deepEqual(due(), []);
  assert.throws(() => ops.addRoutine(crew, agent.id, { title: 'x', prompt: 'y', time: '25:00' }), /HH:MM/);
});

test('a time missed while the harness was closed runs once, unless it is too old', () => {
  let clock = new Date(2026, 11, 20, 12, 0);
  const ops = createCrewOps(() => clock);
  const crew = emptyCrew();
  const agent = ops.create(crew, { name: 'Mika' });
  const daily = ops.addRoutine(crew, agent.id, { title: 'Daily', prompt: 'x', time: '08:00' });
  const reminder = ops.addRoutine(crew, agent.id, { title: 'Dentist', prompt: 'x', time: '09:00', repeat: 'once', date: '2026-12-21' });
  const rent = ops.addRoutine(crew, agent.id, { title: 'Rent', prompt: 'x', time: '09:00', repeat: 'monthly', dayOfMonth: 5 });
  clock = new Date(2027, 0, 20, 10, 30);
  const due = ops.dueRoutines(crew);
  assert.deepEqual(due.map(({ routine }) => routine.id), [daily.id, reminder.id], 'the rent of two weeks ago is not worth a run');
  assert.deepEqual(due[0].slot, new Date(2027, 0, 20, 8, 0), 'a month of mornings is one run, for the latest');
  for (const { routine, slot } of due) ops.recordRun(crew, agent.id, routine.id, { status: 'running', sessionId: 's', slot });
  assert.equal(daily.runs[0].scheduledFor, due[0].slot.toISOString());
  assert.equal(reminder.enabled, false);
  assert.equal(rent.runs.length, 0);
  assert.deepEqual(ops.dueRoutines(crew), []);
});

test('running a routine now leaves its schedule alone', () => {
  let clock = new Date(2026, 11, 24, 7, 50);
  const ops = createCrewOps(() => clock);
  const crew = emptyCrew();
  const agent = ops.create(crew, { name: 'Mika' });
  const daily = ops.addRoutine(crew, agent.id, { title: 'Daily', prompt: 'x', time: '08:00' });
  const once = ops.addRoutine(crew, agent.id, { title: 'Once', prompt: 'x', time: '08:00', repeat: 'once', date: '2026-12-24' });
  for (const { id } of [daily, once]) ops.recordRun(crew, agent.id, id, { status: 'running', sessionId: 's' });
  assert.equal(once.enabled, true);
  clock = new Date(2026, 11, 24, 8, 0);
  assert.equal(ops.dueRoutines(crew).length, 2);
});

test('moving or resuming a routine counts from now, and a one-time date must be ahead', () => {
  let clock = new Date(2026, 11, 24, 7, 0);
  const ops = createCrewOps(() => clock);
  const crew = emptyCrew();
  const agent = ops.create(crew, { name: 'Mika' });
  const { id } = ops.addRoutine(crew, agent.id, { title: 'Daily', prompt: 'x', time: '08:00' });
  clock = new Date(2026, 11, 24, 9, 0);
  assert.equal(ops.dueRoutines(crew).length, 1);
  ops.updateRoutine(crew, agent.id, id, { title: 'Briefing' });
  assert.equal(ops.dueRoutines(crew).length, 1, 'a new title is not a new time');
  ops.updateRoutine(crew, agent.id, id, { enabled: false });
  ops.updateRoutine(crew, agent.id, id, { enabled: true });
  assert.equal(ops.dueRoutines(crew).length, 0);
  ops.updateRoutine(crew, agent.id, id, { time: '08:30' });
  assert.equal(ops.dueRoutines(crew).length, 0);
  const past = { title: 'Late', prompt: 'x', time: '08:00', repeat: 'once', date: '2026-12-24' };
  assert.throws(() => ops.addRoutine(crew, agent.id, past), { code: 'past_date' });
  assert.equal(ops.addRoutine(crew, agent.id, { ...past, enabled: false }).enabled, false);
});

test('a one-time routine that ran is switched on again by a new date', () => {
  let clock = new Date(2026, 11, 21, 7, 0);
  const ops = createCrewOps(() => clock);
  const crew = emptyCrew();
  const agent = ops.create(crew, { name: 'Mika' });
  const { id } = ops.addRoutine(crew, agent.id, { title: 'Once', prompt: 'x', time: '08:00', repeat: 'once', date: '2026-12-21' });
  const routine = () => agent.routines[0];
  clock = new Date(2026, 11, 21, 8, 0);
  const [{ slot }] = ops.dueRoutines(crew);
  ops.recordRun(crew, agent.id, id, { status: 'running', sessionId: 's', slot });
  assert.equal(routine().enabled, false);
  ops.updateRoutine(crew, agent.id, id, { title: 'Renamed' });
  assert.equal(routine().enabled, false, 'a new title does not run it again');
  ops.updateRoutine(crew, agent.id, id, { date: '2026-12-23' });
  assert.equal(routine().enabled, true);

  // The user moves it to another day while the run is being sent.
  clock = new Date(2026, 11, 23, 8, 0);
  const [due] = ops.dueRoutines(crew);
  ops.updateRoutine(crew, agent.id, id, { date: '2026-12-25' });
  ops.recordRun(crew, agent.id, id, { status: 'running', sessionId: 's', slot: due.slot });
  assert.equal(routine().enabled, true);
  clock = new Date(2026, 11, 25, 8, 0);
  assert.equal(ops.dueRoutines(crew).length, 1);
});

test('after a start, old routines get a clock and runs left open are closed', () => {
  const now = new Date(2026, 11, 24, 9, 0);
  const ops = createCrewOps(() => now);
  const crew = emptyCrew();
  const agent = ops.create(crew, { name: 'Mika' });
  const [ran, fresh] = ['A', 'B'].map((title) => ops.addRoutine(crew, agent.id, { title, prompt: 'x', time: '08:00' }));
  Object.assign(ran, { since: null, lastRunAt: new Date(2026, 11, 23, 8, 0).toISOString(), runs: [{ at: new Date(2026, 11, 23, 8, 0).toISOString(), status: 'running', sessionId: 's' }] });
  fresh.since = null;
  assert.equal(ops.resume(crew, new Date(2026, 11, 24, 8, 59)), 3);
  assert.equal(ran.runs[0].status, 'failed');
  assert.deepEqual(ops.dueRoutines(crew).map(({ routine }) => routine.title), ['A'], 'only one that already ran can have missed a time');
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

test('an agent opened before there is a workspace is not left in a chat that takes no typing', async () => {
  const sessions = fakeSessions();
  const workspaces = [];
  const blank = new Set();
  sessions.list = async () => ({ items: ['s-new-1', 's-new-2', 's-new-3'].map((sessionId) => ({ sessionId, blank: blank.has(sessionId) })) });
  const { call } = await setup({ sessions, workspaces });
  const mika = (await call()).body.crew.agents[0];
  const open = () => call({ action: 'open-agent', agentId: mika.id });

  const refused = await open();
  assert.deepEqual([refused.status, refused.body.error.code], [409, 'no_workspace']);
  assert.deepEqual(sessions.calls.create, []);

  // A message from the panel is sent from here, so it needs no workspace, and its chat can go on.
  const asked = await call({ action: 'ask-agent', agentId: mika.id, text: 'oi' });
  assert.equal((await open()).body.sessionId, asked.body.sessionId);

  // An empty home chat of version 1.6.0 or older gives way once there is a workspace.
  blank.add(asked.body.sessionId);
  workspaces.push({ id: 'w1', title: 'notes', sessionIds: [] });
  const replaced = await open();
  assert.deepEqual([replaced.body.created, sessions.calls.create.at(-1)], [true, { workspaceId: 'w1' }]);

  // The new one is just as empty, and stays: it is in the workspace.
  blank.add(replaced.body.sessionId);
  workspaces[0].sessionIds.push(replaced.body.sessionId);
  assert.deepEqual([(await open()).body.sessionId, sessions.calls.create.length], [replaced.body.sessionId, 2]);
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

test('bot tools list, create, update, and delete agents', async () => {
  const { tools, commands, call } = await setup();
  const run = async (name, args, exec = { agent: { id: 's-t' } }) => JSON.parse(await tools.get(name).execute(args, exec));
  const list = await run('agent_list', {});
  assert.equal(list.count, 3);
  const created = await run('agent_create', { name: 'Nova', tagline: 'Astrônoma', mode: 'fun', avatar: { color: '#0ea5e9', face: 'cool', shape: 'round' } });
  assert.equal(created.ok, true);
  assert.equal(created.agent.avatar.face, 'cool');
  assert.equal((await run('agent_create', { name: 'nova' })).error.code, 'conflict');
  await commands.get('agent').handler({ agent: { id: 's-t' }, rawInput: 'Nova' });
  const updated = await run('agent_update', { persona: 'Fala de estrelas.', style: 'concise' });
  assert.equal(updated.agent.name, 'Nova');
  assert.equal(updated.agent.style, 'concise');
  assert.equal((await run('agent_update', { agent: 'Ninguém', name: 'x' })).error.code, 'not_found');
  const routine = await run('agent_routine_create', { agent: 'Radar', title: 'Papers', time: '09:00', prompt: 'arXiv' });
  assert.equal(routine.agent, 'Radar');
  assert.equal((await run('agent_delete', { agent: 'Nova', confirm: false })).ok, false);
  assert.equal((await run('agent_delete', { agent: 'Nova', confirm: true })).deleted, 'Nova');
  const { body } = await call();
  assert.ok(!body.crew.agents.some((a) => a.name === 'Nova'));
  assert.equal(body.crew.bindings['s-t'], undefined);
});

test('profiles export without runtime state and import with rename, replace, or skip', async () => {
  const { call, tools } = await setup();
  const exported = (await call({ action: 'export-agents' })).body.profiles;
  assert.equal(exported.format, 'grok-mode.agent-profiles');
  assert.equal(exported.agents.length, 3);
  const mika = exported.agents[0];
  assert.deepEqual(Object.keys(mika).sort(), ['avatar', 'name', 'persona', 'mode', 'routines', 'style', 'tagline', 'voice'].sort());
  assert.equal(mika.routines[0].time, '08:00');
  assert.ok(!('id' in mika.routines[0]));

  const renamed = await call({ action: 'import-agents', data: JSON.stringify(exported) });
  assert.deepEqual(renamed.body.imported.renamed, ['Mika (2)', 'Radar (2)', 'Byte (2)']);
  assert.equal(renamed.body.crew.agents.length, 6);

  const edited = { ...exported, agents: [{ ...mika, tagline: 'Nova versão' }] };
  const replaced = await call({ action: 'import-agents', data: edited, onConflict: 'replace' });
  assert.deepEqual(replaced.body.imported.replaced, ['Mika']);
  const mikaNow = replaced.body.crew.agents.find((a) => a.name === 'Mika');
  assert.equal(mikaNow.tagline, 'Nova versão');
  assert.equal(replaced.body.crew.agents.length, 6);

  const skipped = await call({ action: 'import-agents', data: [mika], onConflict: 'skip' });
  assert.deepEqual(skipped.body.imported.skipped, ['Mika']);

  const single = JSON.parse(await tools.get('agent_import').execute({ profiles: JSON.stringify({ name: 'Solo', routines: [{ title: 'r', prompt: 'p', time: '10:00', enabled: true }] }) }, {}));
  assert.deepEqual(single.created, ['Solo']);
  const solo = (await call()).body.crew.agents.find((a) => a.name === 'Solo');
  assert.equal(solo.routines[0].enabled, false);

  assert.equal((await call({ action: 'import-agents', data: '{nope' })).status, 400);
  assert.equal((await call({ action: 'import-agents', data: { format: 'other', agents: [] } })).status, 400);
  assert.equal((await call({ action: 'import-agents', data: { format: 'grok-mode.agent-profiles', version: '2', agents: [{ name: 'X' }] } })).status, 400);
  assert.equal((await call({ action: 'import-agents', data: { format: 'grok-mode.agent-profiles', version: 2, agents: [{ name: 'X' }] } })).status, 400);
  const dup = await call({ action: 'duplicate-agent', id: mikaNow.id });
  assert.equal(dup.body.agent.name, 'Mika (3)');
});

test('the sidebar layout is saved and validated', async () => {
  const { call } = await setup();
  assert.equal((await call()).body.crew.ui.sidebar, 'compact');
  assert.equal((await call({ action: 'set-sidebar-layout', layout: 'grid' })).body.crew.ui.sidebar, 'grid');
  assert.equal((await call({ action: 'set-sidebar-layout', layout: 'tiny' })).status, 400);
});

test('routines repeat weekly, monthly (short months use their last day), or once', () => {
  const ops = createCrewOps(() => new Date(2026, 1, 28, 8, 0));
  const crew = emptyCrew();
  const agent = ops.create(crew, { name: 'Mika' });
  const rent = ops.addRoutine(crew, agent.id, { title: 'Aluguel', prompt: 'lembrar', time: '09:00', repeat: 'monthly', dayOfMonth: 31 });
  const once = ops.addRoutine(crew, agent.id, { title: 'Consulta', prompt: 'lembrar', time: '09:00', repeat: 'once', date: '2026-03-02' });
  assert.deepEqual(ops.dueRoutines(crew, new Date(2026, 1, 28, 9, 0)).map((d) => d.routine.title), ['Aluguel']);
  ops.recordRun(crew, agent.id, rent.id, { status: 'running', sessionId: 's0', slot: new Date(2026, 1, 28, 9, 0) });
  assert.deepEqual(ops.dueRoutines(crew, new Date(2026, 2, 2, 9, 0)).map((d) => d.routine.title), ['Consulta']);
  ops.recordRun(crew, agent.id, once.id, { status: 'running', sessionId: 's1', slot: new Date(2026, 2, 2, 9, 0) });
  assert.equal(once.enabled, false, 'a one-time routine pauses after it runs');
  assert.deepEqual(ops.finishRuns(crew, 's1', 'done').map((f) => f.routine.title), ['Consulta']);
  assert.equal(once.runs[0].status, 'done');
  assert.throws(() => ops.addRoutine(crew, agent.id, { title: 'x', prompt: 'y', time: '09:00', repeat: 'monthly' }), /dayOfMonth/);
  assert.throws(() => ops.addRoutine(crew, agent.id, { title: 'x', prompt: 'y', time: '09:00', repeat: 'once', date: '2026-02-30' }), /YYYY-MM-DD/);
  const saved = parseCrew(JSON.parse(JSON.stringify(crew)));
  assert.equal(saved.agents[0].routines[0].dayOfMonth, 31);
  assert.equal(saved.agents[0].routines[1].runs[0].status, 'done');
});

test('a routine run is recorded as running, then done or failed when the turn ends', async () => {
  const sessions = fakeSessions();
  const { call, listeners, tools } = await setup({ sessions });
  const mika = (await call()).body.crew.agents[0];
  await call({ action: 'run-routine', agentId: mika.id, routineId: mika.routines[0].id });
  let routine = (await call()).body.crew.agents[0].routines[0];
  assert.equal(routine.runs[0].status, 'running');
  listeners.get('session/event')({ header: { id: 's-new-1' } }, { type: 'turn/end', data: { turn: 1, reason: { kind: 'error' } } });
  await flush();
  routine = (await call()).body.crew.agents[0].routines[0];
  assert.equal(routine.runs[0].status, 'failed');
  const run = async (name, args) => JSON.parse(await tools.get(name).execute(args, { agent: { id: 's-new-1' } }));
  assert.equal((await run('agent_routine_update', { routine: 'resumo', action: 'pause' })).routine.enabled, false);
  assert.equal((await run('agent_routine_update', { routine: 'resumo', action: 'run' })).ok, true);
  listeners.get('session/event')({ header: { id: 's-new-1' } }, { type: 'turn/end', data: { turn: 2, reason: { kind: 'completed' } } });
  await flush();
  routine = (await call()).body.crew.agents[0].routines[0];
  assert.deepEqual(routine.runs.map((r) => r.status), ['done', 'failed']);
  assert.equal((await run('agent_routine_update', { routine: 'nada', action: 'run' })).error.code, 'not_found');
  assert.equal((await run('agent_routine_update', { routine: 'resumo', action: 'delete' })).deleted, 'Resumo diário: notícias e IA');
});

test('each agent has its own memory and shares facts about the user', async () => {
  const { tools, commands, contexts, call } = await setup();
  await commands.get('agent').handler({ agent: { id: 's-m' }, rawInput: 'Mika' });
  await commands.get('agent').handler({ agent: { id: 's-b' }, rawInput: 'Byte' });
  const run = async (name, args, session) => JSON.parse(await tools.get(name).execute(args, { agent: { id: session } }));
  await run('memory_remember', { text: 'Prefere TypeScript estrito' }, 's-b');
  await run('memory_remember', { text: 'Chama-se Antonio', scope: 'shared' }, 's-m');
  await run('memory_remember', { text: 'Gosta de resumo às 8h' }, 's-m');
  const memoryContext = contexts.get('grok-mode:memories');
  const forByte = memoryContext.text({ session: { id: 's-b' } });
  assert.match(forByte, /TypeScript/);
  assert.match(forByte, /Antonio/);
  assert.doesNotMatch(forByte, /resumo às 8h/);
  const plain = memoryContext.text({ session: { id: 's-plain' } });
  assert.match(plain, /Antonio/);
  assert.doesNotMatch(plain, /TypeScript/);
  const found = await run('memory_search', { query: 'typescript' }, 's-m');
  assert.equal(found.count, 0, 'Mika does not see Byte\'s memory');
  const state = (await call()).body;
  const byte = state.crew.agents.find((a) => a.name === 'Byte');
  assert.equal(state.memories.length, 3);
  assert.equal(state.memories.find((m) => /TypeScript/.test(m.text)).agentId, byte.id);
  await call({ action: 'delete-agent', id: byte.id });
  assert.equal((await call()).body.memories.length, 2, 'deleting an agent drops its own memories');
});

test('agents hand work to each other, with a primary agent and a loop guard', async () => {
  const sessions = fakeSessions();
  const { tools, commands, contexts, call } = await setup({ sessions });
  await commands.get('agent').handler({ agent: { id: 's-m' }, rawInput: 'Mika' });
  const run = async (name, args, session = 's-m') => JSON.parse(await tools.get(name).execute(args, { agent: { id: session } }));
  const sent = await run('agent_message', { agent: 'Radar', message: 'Pesquise preços de GPUs.' });
  assert.equal(sent.to, 'Radar');
  assert.equal(sessions.calls.prompt.at(-1).content[0].text, '↪ Mika: Pesquise preços de GPUs.');
  assert.equal((await run('agent_message', { agent: 'Mika', message: 'eu' })).error.code, 'bad_request');
  const state = (await call()).body.crew;
  assert.equal(state.primaryId, state.agents.find((a) => a.name === 'Mika').id);
  assert.match(contexts.get('grok-mode:agent').text({ session: { id: 's-m' } }), /You are the user's primary agent/);
  await run('agent_update', { agent: 'Byte', primary: true, pinned: true });
  const after = (await call()).body.crew;
  const byte = after.agents.find((a) => a.name === 'Byte');
  assert.equal(after.primaryId, byte.id);
  assert.equal(byte.pinned, true);
  assert.equal(after.agents.filter((a) => a.primary).length, 1);
  for (let i = 0; i < 7; i += 1) await run('agent_message', { agent: 'Radar', message: `tarefa ${i}` });
  assert.equal((await run('agent_message', { agent: 'Radar', message: 'mais uma' })).error.code, 'limit');
});

test('hidden and pinned flags and the notification switch persist; profiles do not carry them', async () => {
  const { call } = await setup();
  const radar = (await call()).body.crew.agents.find((a) => a.name === 'Radar');
  await call({ action: 'update-agent', id: radar.id, patch: { hidden: true } });
  await call({ action: 'set-notify', value: true });
  const state = (await call()).body.crew;
  assert.equal(state.agents.find((a) => a.id === radar.id).hidden, true);
  assert.equal(state.ui.notify, true);
  const exported = (await call({ action: 'export-agents', ids: [radar.id] })).body.profiles;
  assert.equal('hidden' in exported.agents[0], false);
  assert.equal((await call({ action: 'set-notify', value: 'yes' })).status, 400);
});

test('the scheduler says when a run is late, and retries one that cannot start before giving up', async () => {
  let clock = new Date(2026, 11, 24, 7, 0);
  const sessions = fakeSessions();
  const env = createHost({ sessions });
  const store = createStore({ file: join(mkdtempSync(join(tmpdir(), 'grok-crew-')), 'state.json') });
  const crew = installCrew(env.ctx, store, { now: () => clock });
  await flush();
  const mika = store.crew.agents[0];
  const routine = () => store.crew.agents[0].routines[0];
  await crew.handleAction({ action: 'update-routine', agentId: mika.id, routineId: routine().id, patch: { time: '08:00', enabled: true } });

  clock = new Date(2026, 11, 24, 12, 24);
  await Promise.all([crew.tick(), crew.tick()]);
  assert.equal(sessions.calls.prompt.length, 1);
  assert.match(sessions.calls.prompt[0].content[0].text, /\(Scheduled for 2026-12-24 08:00, but it could not start then\./);

  sessions.create = sessions.prompt = async () => { throw new Error('no disk'); };
  clock = new Date(2026, 11, 25, 8, 0);
  await crew.tick();
  await crew.tick();
  assert.deepEqual(routine().runs.map(({ status }) => status), ['failed', 'running'], 'the retry waits');
  for (const minute of [10, 20, 30, 40]) {
    clock = new Date(2026, 11, 25, 8, minute);
    await crew.tick();
  }
  assert.deepEqual(routine().runs.map(({ status }) => status), ['failed', 'failed', 'failed', 'running']);
});

test('a run that was sent is not sent again when its history cannot be saved', async () => {
  let clock = new Date(2026, 11, 24, 7, 0);
  const sessions = fakeSessions();
  const store = createStore({ file: join(mkdtempSync(join(tmpdir(), 'grok-crew-')), 'state.json') });
  const crew = installCrew(createHost({ sessions }).ctx, store, { now: () => clock });
  await flush();
  const mika = store.crew.agents[0];
  await crew.handleAction({ action: 'update-routine', agentId: mika.id, routineId: mika.routines[0].id, patch: { time: '08:00', enabled: true } });
  await crew.openAgent?.(mika.id);
  const save = store.mutateCrew;
  store.mutateCrew = async (change) => {
    if (sessions.calls.prompt.length > 0) throw new Error('disk full');
    return save(change);
  };
  for (const minute of [0, 10, 20, 30, 40, 50]) {
    clock = new Date(2026, 11, 24, 8, minute);
    await crew.tick();
  }
  assert.equal(sessions.calls.prompt.length, 1);
});

test('an avatar can carry a small picture of the user\'s own, which export keeps and a bad one never reaches the file', () => {
  const ops = createCrewOps();
  const crew = emptyCrew();
  const image = `data:image/png;base64,${Buffer.from('fake png bytes').toString('base64')}`;
  const agent = ops.create(crew, { name: 'Lia', avatar: { color: '#ec4899', face: 'wink', shape: 'round', image } });
  assert.equal(agent.avatar.image, image);
  assert.equal(exportProfiles([agent]).agents[0].avatar.image, image);
  for (const bad of ['https://example.com/a.png', 'data:image/svg+xml;base64,PHN2Zz4=', `data:image/png;base64,${'A'.repeat(MAX_AVATAR_IMAGE_CHARS)}`, 'data:image/png;base64,<script>']) {
    assert.equal(ops.create(crew, { name: `X${crew.agents.length}`, avatar: { image: bad } }).avatar.image, undefined, bad.slice(0, 30));
  }
  assert.equal(ops.update(crew, agent.id, { avatar: { face: 'cool' } }).avatar.image, image, 'changing the face keeps the picture');
  const cleared = ops.update(crew, agent.id, { avatar: { image: null } });
  assert.equal(cleared.avatar.image, undefined);
  assert.equal(cleared.avatar.face, 'cool');
});

test('event routines follow another routine or the harness opening, never by the clock and never in a loop', () => {
  let clock = new Date(2026, 11, 25, 9, 0);
  const ops = createCrewOps(() => clock);
  const crew = emptyCrew();
  const radar = ops.create(crew, { name: 'Radar' });
  const mika = ops.create(crew, { name: 'Mika' });
  const research = ops.addRoutine(crew, radar.id, { title: 'Pesquisa', prompt: 'p', time: '08:00' });
  const digest = ops.addRoutine(crew, mika.id, { title: 'Resumo', prompt: 'resuma', repeat: 'event', trigger: { kind: 'after-routine', routineId: research.id } });
  const alarm = ops.addRoutine(crew, mika.id, { title: 'Alerta', prompt: 'avise', repeat: 'event', trigger: { kind: 'after-routine', routineId: research.id, outcome: 'failed' } });
  const hello = ops.addRoutine(crew, mika.id, { title: 'Bom dia', prompt: 'oi', repeat: 'event', trigger: { kind: 'startup' } });
  assert.equal(digest.time, '00:00');
  assert.throws(() => ops.addRoutine(crew, mika.id, { title: 'x', prompt: 'y', repeat: 'event' }), /trigger\.kind/);
  assert.throws(() => ops.addRoutine(crew, mika.id, { title: 'x', prompt: 'y', repeat: 'event', trigger: { kind: 'after-routine', routineId: 'r_00000000' } }), /does not exist/);
  assert.throws(() => ops.updateRoutine(crew, radar.id, research.id, { repeat: 'event', trigger: { kind: 'after-routine', routineId: digest.id } }), /cannot follow itself/);
  assert.throws(() => ops.updateRoutine(crew, mika.id, digest.id, { trigger: { kind: 'after-routine', routineId: digest.id } }), /cannot follow itself/);

  clock = new Date(2026, 11, 26, 9, 0);
  assert.deepEqual(ops.dueRoutines(crew).map(({ routine }) => routine.title), ['Pesquisa'], 'event routines have no time');
  assert.deepEqual(ops.followers(crew, research.id, 'done').map(({ routine }) => routine.title), ['Resumo']);
  assert.deepEqual(ops.followers(crew, research.id, 'failed').map(({ routine }) => routine.title), ['Alerta']);
  ops.updateRoutine(crew, mika.id, digest.id, { enabled: false });
  assert.deepEqual(ops.followers(crew, research.id, 'done'), [], 'a paused follower does not run');

  assert.deepEqual(ops.startupRoutines(crew).map(({ routine }) => routine.title), ['Bom dia']);
  ops.recordRun(crew, mika.id, hello.id, { status: 'running', sessionId: 's1' });
  assert.deepEqual(ops.startupRoutines(crew), [], 'once a day');
  clock = new Date(2026, 11, 27, 9, 0);
  assert.deepEqual(ops.startupRoutines(crew).map(({ routine }) => routine.title), ['Bom dia']);

  const saved = parseCrew(JSON.parse(JSON.stringify(crew)));
  assert.deepEqual(saved.agents[1].routines.map((r) => r.trigger), [
    { kind: 'after-routine', routineId: research.id, outcome: 'done' }, { kind: 'after-routine', routineId: research.id, outcome: 'failed' }, { kind: 'startup' },
  ]);
  assert.equal(exportProfiles([mika]).agents[0].routines[2].trigger.kind, 'startup');
  assert.equal(alarm.enabled, true);
});

test('when a routine ends, the routines that follow it start with its last reply; a startup routine runs once', async () => {
  const sessions = fakeSessions();
  const env = createHost({ sessions });
  const store = createStore({ file: join(mkdtempSync(join(tmpdir(), 'grok-crew-')), 'state.json') });
  let clock = new Date(2026, 11, 25, 9, 0);
  const crew = installCrew(env.ctx, store, { now: () => clock, startedAt: new Date(2026, 11, 25, 8, 0) });
  await flush();
  const [mika, radar] = store.crew.agents;
  const research = radar.routines[0];
  const run = async (name, args, session) => JSON.parse(await env.tools.get(name).execute(args, { agent: { id: session } }));
  await env.commands.get('agent').handler({ agent: { id: 's-m' }, rawInput: 'Mika' });
  const made = await run('agent_routine_create', { title: 'Resumo da pesquisa', prompt: 'Resuma para mim em 3 linhas.', on: 'after-routine', afterAgent: 'Radar', afterRoutine: 'modelos abertos' }, 's-m');
  assert.equal(made.ok, true, JSON.stringify(made));
  assert.deepEqual(made.routine.trigger, { kind: 'after-routine', routineId: research.id, outcome: 'done' });

  const { sessionId } = await crew.handleAction({ action: 'run-routine', agentId: radar.id, routineId: research.id });
  const event = env.listeners.get('session/event');
  event({ header: { id: sessionId } }, { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: 'Saiu o Qwen 4, lidera em código.' }] } } });
  await flush();
  event({ header: { id: sessionId } }, { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } });
  for (let i = 0; i < 5; i += 1) await flush();
  const sent = sessions.calls.prompt.at(-1);
  assert.equal(sent.sessionId, 's-m');
  assert.match(sent.content[0].text, /^\[Routine: Resumo da pesquisa\]/);
  assert.match(sent.content[0].text, /routine "Lançamentos de modelos abertos" of Radar finished\. Its last reply: "Saiu o Qwen 4, lidera em código\."/);

  // made before this start: runs on the first tick, once
  await store.mutateCrew((c) => { createCrewOps(() => new Date(2026, 11, 24, 9, 0)).addRoutine(c, mika.id, { title: 'Ao abrir', prompt: 'Bom dia!', repeat: 'event', trigger: { kind: 'startup' } }); });
  await run('agent_routine_create', { title: 'Nova', prompt: 'x', on: 'startup' }, 's-m');
  const before = sessions.calls.prompt.length;
  await crew.tick();
  await crew.tick();
  const opened = sessions.calls.prompt.slice(before).map((p) => p.content[0].text.split('\n')[0]);
  assert.deepEqual(opened, ['[Routine: Ao abrir]'], 'one made after this start waits for the next one');
  assert.match(sessions.calls.prompt.at(-1).content[0].text, /the user just opened the harness/);
  clock = new Date(2026, 11, 25, 9, 1);
});
