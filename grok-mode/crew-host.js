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
  CONFLICT_MODES, SIDEBAR_LAYOUTS, agentContextText, agentPersonaText, assistantText, createCrewOps, exportProfiles, parseTime,
  readProfiles,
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
    ui: { ...crew.ui },
    options: { colors: AVATAR_COLORS, faces: AVATAR_FACES, shapes: AVATAR_SHAPES, modes: MODE_IDS, styles: STYLE_IDS, sidebarLayouts: SIDEBAR_LAYOUTS, conflicts: CONFLICT_MODES },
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
        agent: { type: 'string', description: 'Another agent\'s name or id. Omit for the agent of this session.' },
      },
      required: ['title', 'time', 'prompt'],
      additionalProperties: false,
    },
    output: textOutput,
    isConcurrencySafe: () => false,
    async execute(args, exec) {
      try {
        const agent = args.agent ? ops.find(store.crew, args.agent) : ops.agentForSession(store.crew, sessionIdOf(exec));
        if (!agent) throw new CrewError('bad_request', args.agent ? `No agent named "${args.agent}".` : 'This session is not bound to an agent. Ask the user to pick one with /agent <name>.');
        const { agent: _ref, ...routineArgs } = args;
        const routine = await store.mutateCrew((crew) => ops.addRoutine(crew, agent.id, routineArgs));
        return json({ ok: true, agent: agent.name, routine });
      } catch (error) {
        return json({ ok: false, error: { code: error.code ?? 'internal', message: error.message } });
      }
    },
  }), 'grok-mode: agent_routine_create tool');

  function summary(agent) {
    return {
      id: agent.id, name: agent.name, tagline: agent.tagline, mode: agent.mode, style: agent.style, voice: agent.voice || null,
      avatar: agent.avatar, routines: agent.routines.map(({ id, title, time, days, enabled }) => ({ id, title, time, days, enabled })),
      persona: agent.persona,
    };
  }

  function resolveAgent(ref, exec) {
    const value = typeof ref === 'string' ? ref.trim() : '';
    const agent = value !== '' ? ops.find(store.crew, value) : ops.agentForSession(store.crew, sessionIdOf(exec));
    if (!agent) throw new CrewError('not_found', value ? `No agent named "${value}". Call agent_list to see them.` : 'Name the agent; this session is not bound to one.');
    return agent;
  }

  async function toolRun(fn) {
    try {
      return json({ ok: true, ...(await fn()) });
    } catch (error) {
      return json({ ok: false, error: { code: error.code ?? 'internal', message: error.message } });
    }
  }

  const avatarSchema = {
    type: 'object',
    properties: {
      color: { type: 'string', description: `Hex color such as #ec4899. Palette: ${AVATAR_COLORS.join(', ')}.` },
      face: { type: 'string', enum: AVATAR_FACES },
      shape: { type: 'string', enum: AVATAR_SHAPES },
    },
    additionalProperties: false,
  };
  const identityProps = {
    tagline: { type: 'string', description: 'One-line role shown under the name, in the user\'s language (max 80 chars).' },
    persona: { type: 'string', description: `How the agent thinks and talks, written as a description (max ${MAX_PERSONA_CHARS} chars).` },
    mode: { type: 'string', enum: MODE_IDS, description: 'Personality mode the agent uses.' },
    style: { type: 'string', enum: STYLE_IDS, description: 'Response style the agent uses.' },
    voice: { type: 'string', description: 'Browser speech-synthesis voice name; empty for the default.' },
    avatar: avatarSchema,
  };

  ctx.effect(() => ctx.tools.register({
    name: 'agent_list',
    description: 'List the user\'s grok-mode agents (bots shown in the sidebar) with their role, mode, style, avatar, and routines.',
    parameters: { type: 'object', properties: {}, additionalProperties: false },
    output: textOutput,
    isConcurrencySafe: () => true,
    async execute(_args, exec) {
      const current = ops.agentForSession(store.crew, sessionIdOf(exec));
      return json({ ok: true, count: store.crew.agents.length, max: MAX_AGENTS, currentAgent: current ? current.name : null, agents: store.crew.agents.map(summary) });
    },
  }), 'grok-mode: agent_list tool');

  ctx.effect(() => ctx.tools.register({
    name: 'agent_create',
    description: 'Create a new grok-mode agent (a bot with its own name, personality, avatar, and voice that appears in the sidebar). '
      + 'Use when the user asks for a new bot or assistant persona. Pick a fitting avatar if the user did not specify one.',
    parameters: {
      type: 'object',
      properties: { name: { type: 'string', description: 'Unique name (max 40 chars).' }, ...identityProps },
      required: ['name'],
      additionalProperties: false,
    },
    output: textOutput,
    isConcurrencySafe: () => false,
    execute: (args) => toolRun(async () => ({ agent: summary(await store.mutateCrew((crew) => ops.create(crew, args))) })),
  }), 'grok-mode: agent_create tool');

  ctx.effect(() => ctx.tools.register({
    name: 'agent_update',
    description: 'Change an existing grok-mode agent: rename it or change its role, personality, mode, style, voice, or avatar. '
      + 'Omit `agent` to change the agent bound to this session. Only the fields you pass change.',
    parameters: {
      type: 'object',
      properties: {
        agent: { type: 'string', description: 'Agent name or id. Omit for the agent of this session.' },
        name: { type: 'string', description: 'New name.' },
        ...identityProps,
      },
      additionalProperties: false,
    },
    output: textOutput,
    isConcurrencySafe: () => false,
    execute: (args, exec) => toolRun(async () => {
      const { agent: ref, ...patch } = args ?? {};
      const target = resolveAgent(ref, exec);
      return { agent: summary(await store.mutateCrew((crew) => ops.update(crew, target.id, patch))) };
    }),
  }), 'grok-mode: agent_update tool');

  ctx.effect(() => ctx.tools.register({
    name: 'agent_delete',
    description: 'Delete a grok-mode agent and its routines. Its chats stay, without the persona. '
      + 'Only when the user explicitly asks to delete that agent; set confirm to true to show they did.',
    parameters: {
      type: 'object',
      properties: {
        agent: { type: 'string', description: 'Agent name or id.' },
        confirm: { type: 'boolean', description: 'Must be true: the user explicitly asked to delete this agent.' },
      },
      required: ['agent', 'confirm'],
      additionalProperties: false,
    },
    output: textOutput,
    isConcurrencySafe: () => false,
    execute: (args, exec) => toolRun(async () => {
      if (args?.confirm !== true) throw new CrewError('bad_request', 'Ask the user to confirm, then call again with confirm: true.');
      const target = resolveAgent(args.agent, exec);
      await store.mutateCrew((crew) => { ops.remove(crew, target.id); });
      return { deleted: target.name };
    }),
  }), 'grok-mode: agent_delete tool');

  ctx.effect(() => ctx.tools.register({
    name: 'agent_export',
    description: 'Export agent profiles (identity, personality, avatar, voice, routines) as portable JSON the user can save or share. Omit `agents` to export all.',
    parameters: {
      type: 'object',
      properties: { agents: { type: 'array', items: { type: 'string' }, description: 'Agent names or ids.' } },
      additionalProperties: false,
    },
    output: textOutput,
    isConcurrencySafe: () => true,
    execute: (args, exec) => toolRun(async () => {
      const list = Array.isArray(args?.agents) && args.agents.length > 0 ? args.agents.map((ref) => resolveAgent(ref, exec)) : store.crew.agents;
      return { profiles: exportProfiles(list, now()) };
    }),
  }), 'grok-mode: agent_export tool');

  ctx.effect(() => ctx.tools.register({
    name: 'agent_import',
    description: 'Import agent profiles from JSON (the format agent_export produces, an array of profiles, or one profile). '
      + 'Routines arrive paused. Name conflicts are renamed by default.',
    parameters: {
      type: 'object',
      properties: {
        profiles: { type: 'string', description: 'The JSON text.' },
        onConflict: { type: 'string', enum: CONFLICT_MODES, description: 'rename (default), replace, or skip agents whose name exists.' },
      },
      required: ['profiles'],
      additionalProperties: false,
    },
    output: textOutput,
    isConcurrencySafe: () => false,
    execute: (args) => toolRun(async () => {
      const profiles = readProfiles(args.profiles);
      const report = await store.mutateCrew((crew) => ops.importProfiles(crew, profiles, { onConflict: args.onConflict ?? 'rename' }));
      return { created: report.created, renamed: report.renamed, replaced: report.replaced, skipped: report.skipped };
    }),
  }), 'grok-mode: agent_import tool');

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
      case 'duplicate-agent':
        return { agent: await store.mutateCrew((crew) => ops.duplicate(crew, String(body.id))) };
      case 'import-agents': {
        const profiles = readProfiles(body.data);
        const report = await store.mutateCrew((crew) => ops.importProfiles(crew, profiles, { onConflict: body.onConflict ?? 'rename' }));
        return { imported: { created: report.created, renamed: report.renamed, replaced: report.replaced, skipped: report.skipped } };
      }
      case 'export-agents': {
        const ids = Array.isArray(body.ids) ? body.ids.map(String) : null;
        const list = ids ? store.crew.agents.filter((a) => ids.includes(a.id)) : store.crew.agents;
        return { profiles: exportProfiles(list, now()) };
      }
      case 'set-sidebar-layout':
        if (!SIDEBAR_LAYOUTS.includes(body.layout)) throw new CrewError('bad_request', `layout must be one of ${SIDEBAR_LAYOUTS.join(', ')}.`);
        await store.mutateCrew((crew) => { crew.ui.sidebar = body.layout; });
        return {};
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
