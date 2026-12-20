/**
 * Host wiring for "my agents": session bindings, the per-session persona,
 * last-message previews, the routine scheduler, agent tools, and commands.
 *
 * Kept apart from index.js so the HTTP route and the prompt section only need
 * `crew.personaFor(sessionId)` and `crew.handleAction(body)`.
 */

import { randomUUID } from 'node:crypto';
import {
  AVATAR_COLORS, AVATAR_FACES, AVATAR_SHAPES, CrewError, MAX_AGENTS, MAX_PERSONA_CHARS, MAX_ROUTINES,
  agentContextText, agentPersonaText, assistantText, createCrewOps, parseTime,
} from './crew.js';
import { MODE_IDS, STYLE_IDS, personalityText } from './personas.js';

const TICK_MS = 30_000;

function sessionIdOf(source) {
  return source?.agent?.session?.id ?? source?.agent?.id ?? null;
}

function json(value) {
  return JSON.stringify(value);
}

const textOutput = {
  schema: { type: 'string' },
  render: (_args, value) => [{ type: 'text', text: value }],
};

/** Public view of the crew for the panel; bindings stay on the Host. */
export function publicCrew(crew, { schedulerReady }) {
  const sessionsByAgent = {};
  for (const agentId of Object.values(crew.bindings)) sessionsByAgent[agentId] = (sessionsByAgent[agentId] ?? 0) + 1;
  return {
    agents: crew.agents.map((agent) => ({ ...agent, sessions: sessionsByAgent[agent.id] ?? 0 })),
    bindings: { ...crew.bindings },
    options: { colors: AVATAR_COLORS, faces: AVATAR_FACES, shapes: AVATAR_SHAPES, modes: MODE_IDS, styles: STYLE_IDS },
    limits: { agents: MAX_AGENTS, routines: MAX_ROUTINES, personaChars: MAX_PERSONA_CHARS },
    schedulerReady,
  };
}

/**
 * @param ctx - the grok-mode plugin context.
 * @param store - the grok-mode store (with `crew` and `mutateCrew`).
 * @param options - `now` for tests, `cwd` for sessions created for agents.
 */
export function installCrew(ctx, store, { now = () => new Date(), cwd } = {}) {
  const ops = createCrewOps(now);
  let sessions = null;
  const running = new Set();

  if (!store.crew.seeded) store.mutateCrew((crew) => ops.seed(crew)).catch(() => {});

  /* ---------- optional session controller (routines and "open chat") ---------- */

  ctx.plugin({
    name: 'grok-mode-crew-sessions',
    inject: ['sessionController'],
    apply(sub) {
      sessions = sub.sessionController;
      sub.effect(() => () => { sessions = null; }, 'grok-mode: crew session controller');
    },
  });

  let workspaces = null;
  ctx.plugin({
    name: 'grok-mode-crew-workspaces',
    inject: ['workspaceRegistry'],
    apply(sub) {
      workspaces = sub.workspaceRegistry;
      sub.effect(() => () => { workspaces = null; }, 'grok-mode: crew workspace registry');
    },
  });

  /** Where agent chats live: the configured directory, else the first Workspace, else the harness default. */
  function sessionLocation() {
    if (cwd) return { cwd };
    try {
      const first = workspaces?.list?.()[0];
      if (first?.id) return { workspaceId: first.id };
    } catch {
      // fall through to the harness default directory
    }
    return {};
  }

  function requireSessions() {
    if (!sessions) throw new CrewError('unavailable', 'This harness profile has no session controller, so agents cannot open sessions.');
    return sessions;
  }

  async function newSessionFor(agent) {
    const controller = requireSessions();
    const created = await controller.create(sessionLocation());
    const sessionId = created.sessionId;
    await store.mutateCrew((crew) => {
      const target = crew.agents.find((a) => a.id === agent.id);
      if (!target) throw new CrewError('not_found', `No agent with id ${agent.id}.`);
      crew.bindings[sessionId] = target.id;
      target.homeSessionId = sessionId;
    });
    try {
      await controller.rename?.({ sessionId, title: agent.name });
    } catch (error) {
      // a title is cosmetic; the session works without it
      ctx.logger?.debug?.('grok-mode: could not title the %s session: %s', agent.name, error?.message ?? error);
    }
    return sessionId;
  }

  async function openAgent(agentId, { fresh = false } = {}) {
    const agent = store.crew.agents.find((a) => a.id === agentId);
    if (!agent) throw new CrewError('not_found', `No agent with id ${agentId}.`);
    if (agent.homeSessionId && !fresh) return { sessionId: agent.homeSessionId, created: false };
    return { sessionId: await newSessionFor(agent), created: true };
  }

  async function runRoutine(agentId, routineId) {
    const key = `${agentId}/${routineId}`;
    if (running.has(key)) throw new CrewError('conflict', 'This routine is already starting.');
    running.add(key);
    try {
      const agent = store.crew.agents.find((a) => a.id === agentId);
      const routine = agent?.routines.find((r) => r.id === routineId);
      if (!routine) throw new CrewError('not_found', 'No such routine.');
      const controller = requireSessions();
      let { sessionId } = await openAgent(agentId);
      const content = [{ type: 'text', text: `[Routine: ${routine.title}]\n${routine.prompt}` }];
      try {
        await controller.prompt({ requestId: randomUUID(), sessionId, mode: 'queue', content }, AbortSignal.timeout(30_000));
      } catch {
        // the home session is gone (deleted or archived): start a new one and retry once
        sessionId = (await openAgent(agentId, { fresh: true })).sessionId;
        await controller.prompt({ requestId: randomUUID(), sessionId, mode: 'queue', content }, AbortSignal.timeout(30_000));
      }
      await store.mutateCrew((crew) => {
        const r = crew.agents.find((a) => a.id === agentId)?.routines.find((x) => x.id === routineId);
        if (r) r.lastRunAt = now().toISOString();
      });
      return { sessionId };
    } finally {
      running.delete(key);
    }
  }

  async function askAgent(agentId, text) {
    const controller = requireSessions();
    let { sessionId } = await openAgent(agentId);
    const send = (id) => controller.prompt({ requestId: randomUUID(), sessionId: id, mode: 'queue', content: [{ type: 'text', text }] }, AbortSignal.timeout(30_000));
    try {
      await send(sessionId);
    } catch {
      sessionId = (await openAgent(agentId, { fresh: true })).sessionId;
      await send(sessionId);
    }
    return { sessionId };
  }

  /* ---------- scheduler ---------- */

  async function tick() {
    if (!sessions) return;
    for (const { agent, routine } of ops.dueRoutines(store.crew, now())) {
      try {
        await runRoutine(agent.id, routine.id);
      } catch (error) {
        ctx.logger?.warn?.('grok-mode: routine %s of %s failed: %s', routine.title, agent.name, error?.message ?? error);
      }
    }
  }

  ctx.effect(() => {
    const timer = setInterval(() => { void tick(); }, TICK_MS);
    timer.unref?.();
    return () => clearInterval(timer);
  }, 'grok-mode: routine scheduler');

  /* ---------- last-message previews ---------- */

  ctx.on('session/event', (session, event) => {
    if (event?.type !== 'assistant/message') return;
    const sessionId = session?.header?.id ?? session?.id;
    const agent = sessionId ? ops.agentForSession(store.crew, sessionId) : null;
    if (!agent) return;
    const text = assistantText(event);
    if (text === '') return;
    store.mutateCrew((crew) => { ops.setLastMessage(crew, agent.id, text); }).catch(() => {});
  });

  /* ---------- prompt ---------- */

  /** Persona text for a session bound to an agent, or null when the session is unbound. */
  function personaFor(sessionId, { privateMode }) {
    const agent = sessionId ? ops.agentForSession(store.crew, sessionId) : null;
    if (!agent) return null;
    // Agents chat like people: no "↳ follow-ups" block; HUMAN_VOICE allows one natural question instead.
    const rules = personalityText(agent.mode, { followUps: false, style: agent.style, privateMode });
    return [agentPersonaText(agent), rules].filter(Boolean).join('\n\n');
  }

  ctx.effect(() => ctx.systemPrompt.context({
    name: 'grok-mode:agent',
    order: 310,
    interpolate: false,
    text: (assemble) => {
      const sessionId = assemble?.session?.id;
      const agent = sessionId ? ops.agentForSession(store.crew, sessionId) : null;
      return agent ? agentContextText(agent, store.crew, now()) : '';
    },
  }), 'grok-mode: agent context');

  /* ---------- tools ---------- */

  ctx.effect(() => ctx.tools.register({
    name: 'agent_routine_create',
    description: 'Create a recurring routine for the agent persona bound to this session (see "You are <name>" in the system prompt). '
      + 'At the given local time on the given weekdays the harness sends `prompt` to this agent\'s chat, like a daily briefing. '
      + 'Use when the user asks for something recurring ("every morning at 8, summarize the news").',
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Short name shown in the agent profile, in the user\'s language.' },
        time: { type: 'string', description: 'Local time, 24h HH:MM.' },
        prompt: { type: 'string', description: 'What the agent should do each time, written as an instruction to itself.' },
        days: { type: 'array', items: { type: 'integer', minimum: 0, maximum: 6 }, description: 'Weekdays, 0 = Sunday. Omit for every day.' },
      },
      required: ['title', 'time', 'prompt'],
      additionalProperties: false,
    },
    output: textOutput,
    isConcurrencySafe: () => false,
    async execute(args, exec) {
      try {
        const agent = ops.agentForSession(store.crew, sessionIdOf(exec));
        if (!agent) throw new CrewError('bad_request', 'This session is not bound to an agent. Ask the user to pick one with /agent <name>.');
        const routine = await store.mutateCrew((crew) => ops.addRoutine(crew, agent.id, args));
        return json({ ok: true, agent: agent.name, routine });
      } catch (error) {
        return json({ ok: false, error: { code: error.code ?? 'internal', message: error.message } });
      }
    },
  }), 'grok-mode: agent_routine_create tool');

  /* ---------- commands ---------- */

  ctx.plugin({
    name: 'grok-mode-crew-commands',
    inject: ['commands'],
    apply(sub) {
      sub.commands.register({
        name: 'agent',
        description: 'Talk to one of your agents in this session',
        input: { hint: '[name|off]' },
        handler: async (invocation) => {
          const sessionId = sessionIdOf(invocation);
          const wanted = String(invocation.rawInput ?? '').trim();
          const names = store.crew.agents.map((a) => a.name).join(', ');
          if (wanted === '') {
            const current = sessionId ? ops.agentForSession(store.crew, sessionId) : null;
            return { kind: 'success', text: `${current ? `This session talks to ${current.name}.` : 'No agent in this session.'} Agents: ${names || 'none'}. Usage: /agent <name> or /agent off` };
          }
          if (!sessionId) return { kind: 'error', text: 'Open a session first.' };
          if (wanted.toLowerCase() === 'off') {
            await store.mutateCrew((crew) => { delete crew.bindings[sessionId]; });
            return { kind: 'success', text: 'Agent persona removed from this session.' };
          }
          const agent = ops.find(store.crew, wanted);
          if (!agent) return { kind: 'error', text: `No agent named "${wanted}". Agents: ${names || 'none'}` };
          await store.mutateCrew((crew) => { ops.bind(crew, sessionId, agent.id); });
          return { kind: 'success', text: `${agent.name} is here. ${agent.tagline ?? ''}`.trim() };
        },
      });
    },
  });

  /* ---------- panel actions ---------- */

  async function handleAction(body) {
    switch (body.action) {
      case 'create-agent':
        return { agent: await store.mutateCrew((crew) => ops.create(crew, body.agent ?? {})) };
      case 'update-agent':
        return { agent: await store.mutateCrew((crew) => ops.update(crew, String(body.id), body.patch ?? {})) };
      case 'delete-agent':
        await store.mutateCrew((crew) => { ops.remove(crew, String(body.id)); });
        return {};
      case 'add-routine':
        return { routine: await store.mutateCrew((crew) => ops.addRoutine(crew, String(body.agentId), body.routine ?? {})) };
      case 'update-routine':
        return { routine: await store.mutateCrew((crew) => ops.updateRoutine(crew, String(body.agentId), String(body.routineId), body.patch ?? {})) };
      case 'delete-routine':
        await store.mutateCrew((crew) => { ops.removeRoutine(crew, String(body.agentId), String(body.routineId)); });
        return {};
      case 'run-routine':
        return await runRoutine(String(body.agentId), String(body.routineId));
      case 'ask-agent': {
        const text = typeof body.text === 'string' ? body.text.trim() : '';
        if (text === '' || text.length > 4000) throw new CrewError('bad_request', 'Message must be 1 to 4000 characters.');
        return await askAgent(String(body.agentId), text);
      }
      case 'prompt-session': {
        // Suggestions clicked in a chat's side panel go to that chat, only when it belongs to an agent.
        const sessionId = String(body.sessionId ?? '');
        const text = typeof body.text === 'string' ? body.text.trim() : '';
        if (!ops.agentForSession(store.crew, sessionId)) throw new CrewError('not_found', 'This chat does not belong to an agent.');
        if (text === '' || text.length > 4000) throw new CrewError('bad_request', 'Message must be 1 to 4000 characters.');
        await requireSessions().prompt({ requestId: randomUUID(), sessionId, mode: 'queue', content: [{ type: 'text', text }] }, AbortSignal.timeout(30_000));
        return { sessionId };
      }
      case 'open-agent':
        return await openAgent(String(body.agentId), { fresh: body.fresh === true });
      default:
        return undefined;
    }
  }

  return {
    personaFor,
    handleAction,
    view: () => publicCrew(store.crew, { schedulerReady: sessions !== null }),
    tick,
  };
}

export { CrewError, parseTime };
