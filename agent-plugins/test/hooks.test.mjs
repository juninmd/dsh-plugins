import test from 'node:test';
import assert from 'node:assert/strict';
import { nodeHook, start, writePlugin } from './support.mjs';

const user = (text, id = text) => ({ id, role: 'user', content: [{ type: 'text', text }], source: { kind: 'user' } });
const shell = { output: { schema: { oneOf: [{ properties: { exitCode: {}, stdout: {}, stderr: {} } }] } } };
const textOf = ({ content }) => content[0].text;

/** One agent on a Host that runs the given hooks. */
async function session(hooks, { header = {}, events = [], ...config } = {}) {
  const app = start(config);
  const result = await app.install(writePlugin({ hooks }));
  assert.equal(result.ok, true, JSON.stringify(result.error));
  const agent = {
    appended: [], removed: [], inbox: { remove(id) { agent.removed.push(id); } }, injected: [], steered: [],
    session: {
      id: 's1', header: { cwd: '/tmp', ...header }, ownEvents: () => events,
      append(type, data) { agent.appended.push({ type, data }); },
    },
    inject(message) { agent.injected.push(message); },
    steer(message) { agent.steered.push(message); },
  };
  const { listeners } = app.host;
  const signal = AbortSignal.timeout(20_000);
  return {
    ...app, agent,
    step: (messages, step = 1) => listeners.get('agent/pre-step')({ agent, messages, step, signal }, async () => ({ kind: 'enter', messages: [...messages] })),
    before: (exec) => listeners.get('tools/pre-execute')({ agent, signal, token: {}, callId: 'c1', definition: shell, ...exec }, async () => ({ kind: 'proceed' })),
    async after(exec, result, { isDispatched = true } = {}) {
      const call = { agent, signal, token: {}, callId: 'c1', definition: shell, ...exec };
      if (isDispatched) await listeners.get('tools/execute')(call, async () => result);
      return listeners.get('tools/post-execute')(call, result, async () => ({ kind: 'proceed' }));
    },
    stop: (turn = 1) => listeners.get('agent/turn-stopping')({ agent, turn, signal }),
    problems: async () => (await app.list())[0].problems,
  };
}

test('SessionStart: adds its context once, and not to a session that already talked', async () => {
  const hooks = { SessionStart: [nodeHook("answer({additional_context:input.session_id+' '+input.cwd+' '+!!process.env.PLUGIN_ROOT})")] };
  const fresh = await session(hooks);
  const first = await fresh.step([user('hi')]);
  assert.match(textOf(first.messages[1]), /\(SessionStart\):\ns1 \/tmp true/);
  assert.equal((await fresh.step([user('again')])).messages.length, 1);
  const old = await session(hooks, { events: [{ type: 'step/start' }] });
  assert.equal((await old.step([user('hi')])).messages.length, 1);
  const child = await session(hooks, { header: { origin: 'subagent', parentSession: 'p' } });
  assert.equal((await child.step([user('hi')])).messages.length, 1);
});

test('SessionStart: a turn the user stops while the hook runs does not use it up', async () => {
  const { host, agent, step } = await session({ SessionStart: [nodeHook("setTimeout(()=>answer({additional_context:'start'}),300)")] });
  const stopped = { agent, messages: [user('a')], step: 1, signal: AbortSignal.timeout(50) };
  await assert.rejects(host.listeners.get('agent/pre-step')(stopped, async () => assert.fail('the turn went on')));
  assert.equal((await step([user('a')])).messages.length, 2);
});

test('UserPromptSubmit: a denied message never reaches the model and the chat says why', async () => {
  const { host, step, agent } = await session({ UserPromptSubmit: [nodeHook("answer(input.prompt.includes('secret')?{decision:'deny',reason:'no secrets'}:{additional_context:'checked'})")] });
  const admitted = await step([user('hello')]);
  assert.match(textOf(admitted.messages[1]), /checked/);
  await assert.rejects(step([user('the secret')]), /blocked this message.*\ndemo: no secrets/, 'the chat shows the error of a turn');
  host.listeners.get('agent/error')({ agent });
  assert.deepEqual(agent.removed, ['the secret'], 'the harness must not send it with the next message');
});

test('UserPromptSubmit: one denied message does not take the allowed one with it', async () => {
  const { step, agent } = await session({ UserPromptSubmit: [nodeHook("if(input.prompt==='bad')answer({decision:'deny',reason:'x'})")] });
  const result = await step([user('bad'), user('good')]);
  assert.deepEqual(result.messages.map(textOf), ['good']);
  assert.match(textOf(agent.appended[0].data), /demo: x/);
});

test('PreToolUse: denies by the portable view of the call and never approves in place of the user', async () => {
  const { before } = await session({ PreToolUse: [nodeHook("answer(input.tool_profile?.name==='shell'&&/rm -rf/.test(input.tool_profile.input.command)?{decision:'deny',reason:'dangerous'}:{decision:'allow'})")] });
  const denied = await before({ name: 'bash', arguments: { command: 'rm -rf /' } });
  assert.equal(denied.kind, 'deny');
  assert.match(denied.reason, /demo: dangerous/);
  assert.deepEqual(await before({ name: 'bash', arguments: { command: 'ls' } }), { kind: 'proceed' }, 'the harness still decides');
});

test('PostToolUse: sees the result of a call that ran, and only of one that ran', async () => {
  const { after, before } = await session({ PostToolUse: [nodeHook("answer({additional_context:input.tool_profile.result.output+input.tool_profile.result.exit_code})")] });
  const exec = { name: 'bash', arguments: { command: 'ls' } };
  const result = { isError: false, content: [], value: { kind: 'foreground', exitCode: 3, stdout: { text: 'out' }, stderr: { text: '' } } };
  assert.match(textOf((await after(exec, result)).additionalContexts[0]), /out3/);
  assert.equal((await after(exec, result, { isDispatched: false })).additionalContexts, undefined);
  assert.deepEqual(await before(exec), { kind: 'proceed' });
});

test('Stop: continues with the reason, knows it already did, and cannot loop forever', async () => {
  const { stop, agent, problems } = await session({ Stop: [nodeHook("answer({decision:'continue',reason:'tests '+input.continuation_active})")] });
  for (let i = 0; i < 10; i += 1) await stop();
  assert.equal(agent.steered.length, 8);
  assert.match(textOf(agent.steered[0]), /tests false/);
  assert.match(textOf(agent.steered[1]), /tests true/);
  assert.match((await problems())[0].detail, /8 continuations/);
});

test('a hook that fails is reported and does not block the agent', async () => {
  const cases = {
    'code 2: boom': "console.error('boom');process.exit(2)",
    'not one JSON object': "console.log('hello')",
    'not a valid PreToolUse result': "answer({decision:'deny'})",
    'did not finish': 'setTimeout(()=>{},9000)',
  };
  await Promise.all(Object.entries(cases).map(async ([detail, code]) => {
    const { before, problems } = await session({ PreToolUse: [nodeHook(code)] }, { hookTimeoutMs: 1500 });
    assert.deepEqual(await before({ name: 'bash', arguments: { command: 'ls' } }), { kind: 'proceed' }, detail);
    const [problem] = await problems();
    assert.equal(problem.code, 'hook_failed');
    assert.ok(problem.detail.includes(detail), problem.detail);
  }));
  const missing = await session({ PreToolUse: [{ command: 'no-such-program-here' }] });
  assert.deepEqual(await missing.before({ name: 'bash', arguments: {} }), { kind: 'proceed' });
  assert.equal((await missing.problems()).length, 1);
});

test('a plugin that is off runs no hook', async () => {
  const app = await session({ PreToolUse: [nodeHook("answer({decision:'deny',reason:'x'})")] });
  await app.post({ action: 'enable', name: 'demo', enabled: false });
  assert.deepEqual(await app.before({ name: 'bash', arguments: { command: 'ls' } }), { kind: 'proceed' });
});
