/**
 * Connects the five portable hook events to the harness's agent loop.
 *
 * `allow` never skips a confirmation: the harness cannot tell a discretionary
 * prompt from one a policy requires, so its own answer always stands.
 */

import { randomUUID } from 'node:crypto';
import { isAbsolute } from 'node:path';
import { clientLocale } from './host-kit.js';
import { runHook } from './hook-runner.js';
import { describeCall } from './tool-profiles.js';

/** Consecutive `Stop` continuations before the turn is allowed to end. */
const MAX_CONTINUATIONS = 8;

/** The harness freezes messages it creates and identifies each one. */
function contextMessage(text, summary) {
  return Object.freeze({
    id: randomUUID(),
    role: 'user',
    content: [{ type: 'text', text }],
    source: { kind: 'agent-plugins', ...(summary ? { form: 'notice', summary: summary.slice(0, 120) } : { form: 'instructions' }) },
  });
}

const denialText = (reasons) => (clientLocale().startsWith('pt')
  ? `Um plugin de agente bloqueou esta mensagem, e ela não foi enviada ao modelo.\n${reasons}`
  : `An agent plugin blocked this message, and it was not sent to the model.\n${reasons}`);
const promptText = ({ content }) => content.filter(({ type }) => type === 'text').map(({ text }) => text).join('\n');
const isFromUser = ({ source }) => source?.kind === 'user';
const isSubagent = ({ session }) => session.header.origin === 'subagent';

/**
 * @param options.handlersOf - `(event) => hooks` of every enabled plugin.
 * @param options.report - `(hook, detail)` for a handler that failed; `(hook)` when it worked.
 */
export function connectHooks(ctx, { handlersOf, report, timeoutMs }) {
  const states = new WeakMap();
  /** Calls whose tool body ran: a refused call must not reach `PostToolUse`. */
  const dispatched = new Set();

  function stateOf(agent) {
    if (!states.has(agent)) states.set(agent, { isNew: false, waiting: [], admitted: new Map(), denied: new Set(), turn: 0, continuations: 0 });
    return states.get(agent);
  }

  function rootSessionId(agent) {
    let { session } = agent;
    while (session.header.origin === 'subagent' && session.header.parentSession) {
      const parent = ctx.agents.get(session.header.parentSession);
      if (!parent) return session.header.parentSession;
      ({ session } = parent);
    }
    return session.id;
  }

  function directoryOf(agent) {
    const cwd = ctx.get('workingDirectory')?.get(agent.session) ?? agent.session.header.cwd;
    return typeof cwd === 'string' && isAbsolute(cwd) ? cwd : process.cwd();
  }

  /** Successful results of every handler, each with the hook that gave it. */
  async function run(event, agent, fields, signal) {
    const input = { hook_event_name: event, session_id: rootSessionId(agent), cwd: directoryOf(agent), ...fields };
    const results = await Promise.all(handlersOf(event).map(async (hook) => {
      try {
        const value = await runHook(ctx.subprocess, hook, input, { signal, timeoutMs });
        report(hook);
        return value && { ...value, hook };
      } catch (error) {
        if (!signal?.aborted) report(hook, error.message);
        return undefined;
      }
    }));
    signal?.throwIfAborted();
    return results.filter(Boolean);
  }

  const contextsOf = (event, results) => results.filter((result) => result.additional_context)
    .map((result) => contextMessage(`Context from the agent plugin "${result.hook.plugin.title}" (${event}):\n${result.additional_context}`));
  const reasonsOf = (results, decision) => results.filter((result) => result.decision === decision)
    .map((result) => `${result.hook.plugin.title}: ${result.reason}`).join('\n');

  ctx.on('agent/created', ({ agent, source }) => {
    stateOf(agent).isNew = source !== 'resume' && source !== 'compact';
  });

  /** Whether `SessionStart` is due. Only a session that never reached the model starts; the harness may have restarted since it was created. */
  function isStarting(agent, state) {
    if (state.hasStarted || isSubagent(agent)) return false;
    return state.isNew || !agent.session.ownEvents().some(({ type }) => type === 'step/start');
  }

  /** One message of several was removed, and the turn goes on with the others. */
  function announceDenial(agent, reasons) {
    const text = `An agent plugin blocked one message of the user, so it is not here.\n${reasons}`;
    agent.session.append('user/message', contextMessage(text, `Message blocked by ${reasons}`), { surfaceOp: 'append' });
  }

  // The harness puts the messages of a failed turn back in the queue, and a denied one must not return.
  ctx.on('agent/error', ({ agent }) => {
    const { denied } = stateOf(agent);
    for (const id of denied) agent.inbox.remove(id);
    denied.clear();
  });

  ctx.on('agent/pre-step', async ({ agent, messages, step, signal }, next) => {
    const state = stateOf(agent);
    if (isStarting(agent, state) && handlersOf('SessionStart').length > 0) {
      state.waiting.push(...contextsOf('SessionStart', await run('SessionStart', agent, {}, signal)));
    }
    // After the hooks: a turn the user stops while they run has not started the session.
    state.hasStarted = true;
    const prompts = messages.filter(isFromUser);
    if (prompts.length > 0) state.continuations = 0;
    if (handlersOf('UserPromptSubmit').length > 0) {
      const denials = [];
      for (const message of prompts) {
        // A turn that failed before its first step returns its message to the queue already checked.
        if (state.admitted.has(message.id)) continue;
        const results = await run('UserPromptSubmit', agent, { prompt: promptText(message) }, signal);
        const reasons = reasonsOf(results, 'deny');
        if (reasons === '') {
          state.admitted.set(message.id, contextsOf('UserPromptSubmit', results));
        } else {
          // The loop and later listeners read this same list.
          messages.splice(messages.indexOf(message), 1);
          state.denied.add(message.id);
          denials.push(reasons);
        }
      }
      // Only a turn that fails says why in the chat; one that is rejected ends in silence.
      if (step === 1 && prompts.length > 0 && !messages.some(isFromUser)) throw new Error(denialText(denials.join('\n')));
      if (denials.length > 0) announceDenial(agent, denials.join('\n'));
      state.denied.clear();
    }
    const decision = await next();
    if (decision.kind !== 'enter') return decision;
    const added = [...state.waiting.splice(0), ...prompts.flatMap(({ id }) => state.admitted.get(id) ?? [])];
    for (const { id } of prompts) state.admitted.delete(id);
    return added.length > 0 ? { ...decision, messages: [...decision.messages, ...added] } : decision;
  });

  function describe(exec, result) {
    const cwd = exec.host?.cwd ?? directoryOf(exec.agent);
    const servers = ctx.mcpManager.list().map(({ name }) => name);
    const profile = describeCall({ name: exec.name, args: exec.arguments, definition: exec.definition, cwd, servers }, result);
    return { tool_use_id: exec.callId, tool_name: exec.name, tool_input: exec.arguments, ...(profile ? { tool_profile: profile } : {}) };
  }

  ctx.on('tools/pre-execute', async (exec, next) => {
    if (!exec.agent || !exec.definition || handlersOf('PreToolUse').length === 0) return next();
    let results;
    try {
      results = await run('PreToolUse', exec.agent, describe(exec), exec.signal);
    } catch (error) {
      if (exec.signal.aborted) return { kind: 'cancel' };
      throw error;
    }
    const reasons = reasonsOf(results, 'deny');
    if (reasons === '') return next();
    return { kind: 'deny', reason: `Blocked by an agent plugin. ${reasons}`, info: { name: 'AgentPluginHook', code: 'AGENT_PLUGIN_DENIED' } };
  });

  ctx.on('tools/execute', (exec, next) => {
    if (exec.agent && handlersOf('PostToolUse').length > 0) dispatched.add(exec.token);
    return next();
  });

  ctx.on('tools/result', (exec) => { dispatched.delete(exec.token); });

  ctx.on('tools/post-execute', async (exec, result, next) => {
    const wasDispatched = dispatched.delete(exec.token);
    const decision = await next();
    if (!wasDispatched || exec.signal.aborted || handlersOf('PostToolUse').length === 0) return decision;
    const final = completedResult(result, decision);
    const fields = describe(exec, final);
    const native = final.isError ? { isError: true, content: final.content } : { isError: false, content: final.content, value: final.value };
    const results = await run('PostToolUse', exec.agent, { ...fields, tool_result: native }, exec.signal).catch((error) => {
      if (exec.signal.aborted) return [];
      throw error;
    });
    const contexts = contextsOf('PostToolUse', results);
    if (contexts.length === 0) return decision;
    if (exec.parent) {
      // A call made by a program has no place of its own in the conversation.
      for (const message of contexts) exec.agent.inject(message);
      return decision;
    }
    return { ...decision, additionalContexts: [...(decision.additionalContexts ?? []), ...contexts] };
  });

  ctx.on('agent/turn-stopping', async ({ agent, turn, signal }) => {
    const handlers = handlersOf('Stop');
    if (handlers.length === 0 || isSubagent(agent)) return;
    const state = stateOf(agent);
    if (state.turn !== turn) Object.assign(state, { turn, continuations: 0 });
    const results = await run('Stop', agent, { continuation_active: state.continuations > 0 }, signal);
    const reasons = reasonsOf(results, 'continue');
    if (reasons === '') return;
    if (state.continuations >= MAX_CONTINUATIONS) {
      report(results[0].hook, `the turn ended after ${MAX_CONTINUATIONS} continuations in a row`);
      return;
    }
    state.continuations += 1;
    agent.steer(contextMessage(`An agent plugin asks you to continue before finishing.\n${reasons}`));
  });
}

/** The result the agent receives once the other listeners decided. */
function completedResult(result, decision) {
  if (decision.kind === 'block') return { isError: true, content: decision.feedback };
  if (decision.content) return { ...result, content: decision.content };
  if (Object.hasOwn(decision, 'value')) return { isError: false, value: decision.value, content: result.content };
  return result;
}
