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
  CONFLICT_MODES, REPEATS, SIDEBAR_LAYOUTS, TRIGGER_KINDS, TRIGGER_OUTCOMES, MAX_AVATAR_IMAGE_CHARS, HUMAN_VOICE, agentContextText, agentPersonaText, assistantText, createCrewOps, exportProfiles, isLate, localDate, parseTime,
  readProfiles,
} from './crew.js';
import {
  MAX_GROUPS, MAX_GROUP_MEMBERS, MIN_GROUP_MEMBERS, createGroup, groupForSession, groupPromptText, removeGroup, updateGroup,
} from './groups.js';
import { createHostKit, followChats } from './host-kit.js';
import { installModels } from './models.js';
import { commandText } from './commands.js';
import { MODE_IDS, STYLE_IDS, personalityText } from './personas.js';

const TICK_MS = 30_000;
/** A routine that cannot start is tried again before its time is given up. */
const ROUTINE_ATTEMPTS = 3;
const ROUTINE_RETRY_MS = 10 * 60_000;
const MAX_HANDOFF_CHARS = 4000;
/** Hand-offs allowed per window, so two agents cannot keep passing work back and forth. */
const HANDOFF_LIMIT = 8;
const HANDOFF_WINDOW_MS = 10 * 60_000;
const FAILED_TURNS = new Set(['error', 'aborted', 'blocked', 'max-tokens', 'interrupted']);
/** Runs started by other runs per window: a guard on top of the no-loop rule, so a chain cannot flood the chats. */
const CHAIN_LIMIT = 10;
const CHAIN_WINDOW_MS = 10 * 60_000;

function sessionIdOf(source) {
  return source?.agent?.session?.id ?? source?.agent?.id ?? null;
}

/** Session and store failures reach the model as they are, so it can tell the user what went wrong. */
const toolError = (error) => ({ code: error.code ?? 'internal_error', message: error.message });

/** Public view of the crew for the panel; bindings stay on the Host. */
export function publicCrew(crew, { schedulerReady }) {
  const sessionsByAgent = {};
  for (const agentId of Object.values(crew.bindings)) sessionsByAgent[agentId] = (sessionsByAgent[agentId] ?? 0) + 1;
  return {
    agents: crew.agents.map((agent) => ({ ...agent, sessions: sessionsByAgent[agent.id] ?? 0 })),
    groups: crew.groups.map((group) => ({ ...group })),
    bindings: { ...crew.bindings },
    primaryId: (crew.agents.find((a) => a.primary) ?? crew.agents.find((a) => !a.hidden))?.id ?? null,
    ui: { ...crew.ui },
    options: { colors: AVATAR_COLORS, faces: AVATAR_FACES, shapes: AVATAR_SHAPES, modes: MODE_IDS, styles: STYLE_IDS, sidebarLayouts: SIDEBAR_LAYOUTS, conflicts: CONFLICT_MODES, repeats: REPEATS, triggers: TRIGGER_KINDS, outcomes: TRIGGER_OUTCOMES },
    limits: { agents: MAX_AGENTS, routines: MAX_ROUTINES, personaChars: MAX_PERSONA_CHARS, groups: MAX_GROUPS, groupMin: MIN_GROUP_MEMBERS, groupMax: MAX_GROUP_MEMBERS, avatarImageChars: MAX_AVATAR_IMAGE_CHARS },
    schedulerReady,
  };
}

/**
 * @param ctx - the grok-mode plugin context.
 * @param store - the grok-mode store (with `crew` and `mutateCrew`).
 * @param options - `now` and `startedAt` (of this process) for tests, `cwd` for sessions created for agents.
 */
export function installCrew(ctx, store, { now = () => new Date(), startedAt = new Date(Date.now() - process.uptime() * 1000), cwd } = {}) {
  const ops = createCrewOps(now);
  const handoffs = [];
  const kit = createHostKit(ctx, { plugin: 'grok-mode', toolError });
  const models = installModels(ctx);
  const chats = followChats(ctx, 'grok-mode-crew');
  const running = new Set();

  if (!store.crew.seeded) store.mutateCrew((crew) => ops.seed(crew)).catch(() => {});
  else if (ops.resume(structuredClone(store.crew), startedAt) > 0) store.mutateCrew((crew) => { ops.resume(crew, startedAt); }).catch(() => {});

  /* ---------- chats (routines and "open chat") ---------- */

  function requireSessions() {
    if (!chats.sessions) throw new CrewError('unavailable', 'This harness profile has no session controller, so agents cannot open sessions.');
    return chats.sessions;
  }

  /** Start a chat for an agent or a group and make it that owner's home chat. */
  async function newSessionFor(owner) {
    const controller = requireSessions();
    const created = await controller.create(cwd ? { cwd } : chats.location());
    const sessionId = created.sessionId;
    await store.mutateCrew((crew) => {
      const target = [...crew.agents, ...crew.groups].find((item) => item.id === owner.id);
      if (!target) throw new CrewError('not_found', `No agent or group with id ${owner.id}.`);
      crew.bindings[sessionId] = target.id;
      target.homeSessionId = sessionId;
    });
    try {
      await controller.rename?.({ sessionId, title: owner.name });
    } catch (error) {
      // a title is cosmetic; the session works without it
      ctx.logger?.debug?.('grok-mode: could not title the %s session: %s', owner.name, error?.message ?? error);
    }
    if (owner.model) await useModel(owner, sessionId);
    return sessionId;
  }

  /** A model that went away must not block the agent: its chat then runs on the default model. */
  async function useModel(agent, sessionId) {
    try {
      await models.applyTo(requireSessions(), sessionId, agent.model);
    } catch (error) {
      ctx.logger?.warn?.('grok-mode: %s cannot use %s/%s: %s', agent.name, agent.model.provider, agent.model.model, error?.message ?? error);
    }
  }

  /** Whether the home chat takes typing. An empty chat outside every Workspace does not: the harness asks for a Workspace instead. */
  async function isUsable(sessionId, workspaces) {
    if (cwd || !workspaces || workspaces.some(({ sessionIds }) => sessionIds?.includes(sessionId))) return true;
    try {
      const { items } = await requireSessions().list({}, AbortSignal.timeout(10_000));
      return items.find((item) => item.sessionId === sessionId)?.blank !== true;
    } catch (error) {
      ctx.logger?.debug?.('grok-mode: could not list the chats: %s', error?.message ?? error);
      return true;
    }
  }

  /** The chat the user goes to in order to type: the home chat, or a new one. */
  async function openToType(owner, fresh) {
    requireSessions();
    const workspaces = chats.workspaceList();
    if (!fresh && owner.homeSessionId && await isUsable(owner.homeSessionId, workspaces)) return { sessionId: owner.homeSessionId, created: false };
    if (!cwd && workspaces?.length === 0) throw new CrewError('no_workspace', 'Add a workspace first: a new chat needs one.');
    return { sessionId: await newSessionFor(owner), created: true };
  }

  async function openGroup(groupId, { fresh = false } = {}) {
    const group = store.crew.groups.find((g) => g.id === groupId);
    if (!group) throw new CrewError('not_found', `No group with id ${groupId}.`);
    return openToType(group, fresh);
  }

  /** Save an agent from the panel; a new model also takes effect in the agent's current chat. */
  async function updateAgent(id, patch) {
    const before = store.crew.agents.find((a) => a.id === id)?.model;
    const changed = patch.model && (patch.model.provider !== before?.provider || patch.model.model !== before?.model);
    if (changed) await models.requireListed(patch.model);
    const agent = await store.mutateCrew((crew) => ops.update(crew, id, patch));
    if (changed && agent.homeSessionId && chats.sessions) await useModel(agent, agent.homeSessionId);
    return agent;
  }

  function requireAgent(agentId) {
    const agent = store.crew.agents.find((a) => a.id === agentId);
    if (!agent) throw new CrewError('not_found', `No agent with id ${agentId}.`);
    return agent;
  }

  /** The chat that gets a message from here, which works in any folder. */
  async function openAgent(agentId, { fresh = false } = {}) {
    const agent = requireAgent(agentId);
    if (agent.homeSessionId && !fresh) return { sessionId: agent.homeSessionId, created: false };
    return { sessionId: await newSessionFor(agent), created: true };
  }

  /** `slot` is the scheduled time this run answers for; without it, the user asked to run it now. */
  /**
   * `cause` says which event started an event routine: `{ startup: true }`, or `{ agent, routine, status }`
   * of the run it follows, whose last reply is passed on.
   */
  async function runRoutine(agentId, routineId, { slot, willRetry = false, cause } = {}) {
    const key = `${agentId}/${routineId}`;
    if (running.has(key)) throw new CrewError('conflict', 'This routine is already starting.');
    running.add(key);
    try {
      const agent = store.crew.agents.find((a) => a.id === agentId);
      const routine = agent?.routines.find((r) => r.id === routineId);
      if (!routine) throw new CrewError('not_found', 'No such routine.');
      const late = slot && isLate(slot, now())
        ? `\n(Scheduled for ${localDate(slot)} ${routine.time}, but it could not start then. It is late: answer for the present moment, and say so if the delay matters.)` : '';
      const content = [{ type: 'text', text: `[Routine: ${routine.title}]\n${routine.prompt}${late}${causeText(cause)}` }];
      let sessionId;
      try {
        sessionId = await sendToAgent(agentId, content);
      } catch (error) {
        await store.mutateCrew((crew) => { ops.recordRun(crew, agentId, routineId, { status: 'failed', error: error?.message ?? String(error), slot, willRetry }); }).catch(() => {});
        throw error;
      }
      // the run stays "running" until the agent's turn ends in that chat
      try {
        await store.mutateCrew((crew) => { ops.recordRun(crew, agentId, routineId, { status: 'running', sessionId, slot }); });
      } catch (error) {
        throw Object.assign(error, { wasSent: true });
      }
      return { sessionId };
    } finally {
      running.delete(key);
    }
  }

  function causeText(cause) {
    if (!cause) return '';
    if (cause.startup) return '\n(Started because the user just opened the harness.)';
    const source = store.crew.agents.find((a) => a.id === cause.agent.id);
    const reply = source?.lastMessage?.text ? ` Its last reply: "${source.lastMessage.text}"` : '';
    const outcome = cause.status === 'failed' ? 'failed' : 'finished';
    return `\n(Started because the routine "${cause.routine.title}" of ${cause.agent.name} ${outcome}.${reply} Open ${cause.agent.name}'s chat with agent_message if you need more from them.)`;
  }

  const chained = [];
  /** Start the event routines that follow the runs that just ended. */
  async function runFollowers(finished, status) {
    for (const { agent, routine } of finished) {
      for (const next of ops.followers(store.crew, routine.id, status)) {
        const at = now().getTime();
        while (chained.length > 0 && at - chained[0] > CHAIN_WINDOW_MS) chained.shift();
        if (chained.length >= CHAIN_LIMIT) {
          ctx.logger?.warn?.('grok-mode: skipped routine %s, too many chained runs', next.routine.title);
          continue;
        }
        chained.push(at);
        try {
          await runRoutine(next.agent.id, next.routine.id, { cause: { agent, routine, status } });
        } catch (error) {
          ctx.logger?.warn?.('grok-mode: routine %s after %s failed: %s', next.routine.title, routine.title, error?.message ?? error);
        }
      }
    }
  }

  const startedOnOpen = new Set();
  async function runStartupRoutines() {
    for (const { agent, routine } of ops.startupRoutines(store.crew, now())) {
      // one made or switched on after this start waits for the next time the harness opens
      if (startedOnOpen.has(routine.id) || (routine.since && new Date(routine.since) > startedAt)) continue;
      startedOnOpen.add(routine.id);
      try {
        await runRoutine(agent.id, routine.id, { cause: { startup: true } });
      } catch (error) {
        ctx.logger?.warn?.('grok-mode: routine %s on open failed: %s', routine.title, error?.message ?? error);
      }
    }
  }

  /** Queue `content` in the agent's chat, opening a new chat when the old one is gone. Returns the session id. */
  async function sendToAgent(agentId, content) {
    const controller = requireSessions();
    let { sessionId } = await openAgent(agentId);
    const send = (id) => controller.prompt({ requestId: randomUUID(), sessionId: id, mode: 'queue', content }, AbortSignal.timeout(30_000));
    try {
      await send(sessionId);
    } catch {
      // the home session is gone (deleted or archived): start a new one and retry once
      sessionId = (await openAgent(agentId, { fresh: true })).sessionId;
      await send(sessionId);
    }
    return sessionId;
  }

  async function askAgent(agentId, text) {
    return { sessionId: await sendToAgent(agentId, [{ type: 'text', text }]) };
  }

  /** One agent hands a task to another, which works on it in its own chat. */
  async function handOff(fromAgent, toAgent, message) {
    const text = typeof message === 'string' ? message.trim() : '';
    if (text === '' || text.length > MAX_HANDOFF_CHARS) throw new CrewError('bad_request', `Message must be 1 to ${MAX_HANDOFF_CHARS} characters.`);
    if (fromAgent && fromAgent.id === toAgent.id) throw new CrewError('bad_request', 'An agent cannot hand work to itself.');
    const at = now().getTime();
    while (handoffs.length > 0 && at - handoffs[0] > HANDOFF_WINDOW_MS) handoffs.shift();
    if (handoffs.length >= HANDOFF_LIMIT) throw new CrewError('limit', `At most ${HANDOFF_LIMIT} hand-offs every 10 minutes; answer the user directly instead.`);
    handoffs.push(at);
    const header = fromAgent ? `↪ ${fromAgent.name}` : '↪';
    const sessionId = await sendToAgent(toAgent.id, [{ type: 'text', text: `${header}: ${text}` }]);
    return { sessionId };
  }

  /** Delete an agent and its own memories; its chats stay, without the persona. */
  async function deleteAgent(agentId) {
    const removed = await store.mutateCrew((crew) => ops.remove(crew, agentId));
    if (typeof store.forgetAgent === 'function') await store.forgetAgent(agentId);
    return removed;
  }

  /* ---------- scheduler ---------- */

  const failures = new Map(); // routine id -> { slot, attempts, at } of a scheduled run that did not start
  let isTicking = false;

  async function tick() {
    if (!chats.sessions || isTicking) return;
    isTicking = true;
    try {
      await runStartupRoutines();
      for (const { agent, routine, slot } of ops.dueRoutines(store.crew, now())) {
        const known = failures.get(routine.id);
        const failed = known?.slot === slot.getTime() ? known : { attempts: 0, at: -Infinity };
        if (running.has(`${agent.id}/${routine.id}`) || failed.attempts >= ROUTINE_ATTEMPTS || now() - failed.at < ROUTINE_RETRY_MS) continue;
        const attempts = failed.attempts + 1;
        try {
          await runRoutine(agent.id, routine.id, { slot, willRetry: attempts < ROUTINE_ATTEMPTS });
          failures.delete(routine.id);
        } catch (error) {
          // The agent already has it: trying again because the history was not saved would only repeat the work.
          failures.set(routine.id, { slot: slot.getTime(), attempts: error?.wasSent ? ROUTINE_ATTEMPTS : attempts, at: now().getTime() });
          ctx.logger?.warn?.('grok-mode: routine %s of %s failed: %s', routine.title, agent.name, error?.message ?? error);
        }
      }
    } finally {
      isTicking = false;
    }
  }

  ctx.effect(() => {
    const timer = setInterval(() => { void tick(); }, TICK_MS);
    timer.unref?.();
    return () => clearInterval(timer);
  }, 'grok-mode: routine scheduler');

  /* ---------- last-message previews ---------- */

  ctx.on('session/event', (session, event) => {
    if (event?.type === 'turn/end') {
      const id = session?.header?.id ?? session?.id;
      if (!id) return;
      const status = FAILED_TURNS.has(event?.data?.reason?.kind) ? 'failed' : 'done';
      const pending = store.crew.agents.some((a) => a.routines.some((r) => r.runs.some((run) => run.status === 'running' && run.sessionId === id)));
      if (pending) {
        store.mutateCrew((crew) => ops.finishRuns(crew, id, status))
          .then((finished) => runFollowers(finished, status))
          .catch(() => {});
      }
      return;
    }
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
    if (!agent) {
      const group = sessionId ? groupForSession(store.crew, sessionId) : null;
      return group ? [groupPromptText(group, store.crew), HUMAN_VOICE, personalityText('grok', { followUps: false, privateMode })].join('\n\n') : null;
    }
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

  const triggerProps = {
    on: { type: 'string', enum: TRIGGER_KINDS, description: 'Makes an event routine: after-routine (when afterRoutine ends) or startup (when the harness opens, once a day).' },
    afterAgent: { type: 'string', description: 'For after-routine: the agent that owns afterRoutine. Omit for the same agent.' },
    afterRoutine: { type: 'string', description: 'For after-routine: title or id of the routine to follow.' },
    outcome: { type: 'string', enum: TRIGGER_OUTCOMES, description: 'For after-routine: run when it is done (default), failed, or any.' },
  };

  kit.tool({
    name: 'agent_routine_create',
    description: 'Create a routine for the agent persona bound to this session (see "You are <name>" in the system prompt). '
      + 'At the given local time the harness sends `prompt` to this agent\'s chat, like a daily briefing. '
      + 'Use when the user asks for something recurring or later ("every morning at 8", "on the 1st of each month", "tomorrow at 9"). '
      + 'With repeat "event" it runs when something happens instead: after another routine ends ("when Radar\'s research is done, summarize it"), or when the harness opens. '
      + 'A new routine waits for its next time; agent_routine_update with action "run" tests it now.',
    properties: {
      title: { type: 'string', description: 'Short name shown in the agent profile, in the user\'s language.' },
      time: { type: 'string', description: 'Local time, 24h HH:MM. Not used by event routines.' },
      prompt: { type: 'string', description: 'What the agent should do each time, written as an instruction to itself.' },
      repeat: { type: 'string', enum: REPEATS, description: 'weekly (default, on `days`), monthly (on `dayOfMonth`), once (on `date`, then it pauses), or event (on `trigger`).' },
      ...triggerProps,
      days: { type: 'array', items: { type: 'integer', minimum: 0, maximum: 6 }, description: 'For weekly: weekdays, 0 = Sunday. Omit for every day.' },
      dayOfMonth: { type: 'integer', minimum: 1, maximum: 31, description: 'For monthly: day of the month; short months use their last day.' },
      date: { type: 'string', description: 'For once: local date YYYY-MM-DD.' },
      agent: { type: 'string', description: 'Another agent\'s name or id. Omit for the agent of this session.' },
    },
    required: ['title', 'prompt'],
    async execute(args, exec) {
      const agent = args.agent ? ops.find(store.crew, args.agent) : ops.agentForSession(store.crew, sessionIdOf(exec));
      if (!agent) throw new CrewError('bad_request', args.agent ? `No agent named "${args.agent}".` : 'This session is not bound to an agent. Ask the user to pick one with /agent <name>.');
      const routineArgs = withTrigger(args, agent);
      const routine = await store.mutateCrew((crew) => ops.addRoutine(crew, agent.id, routineArgs));
      return { ok: true, agent: agent.name, routine };
    },
  });

  /** Turn the tool's `on`, `afterAgent`, `afterRoutine`, `outcome` into a stored trigger. */
  function withTrigger(args, agent) {
    const { agent: _ref, routine: _r, action: _x, on, afterAgent, afterRoutine, outcome, ...rest } = args;
    if (on === undefined) return rest;
    if (on === 'startup') return { ...rest, repeat: 'event', trigger: { kind: 'startup' } };
    const owner = afterAgent ? resolveAgent(afterAgent) : agent;
    const source = findRoutine(owner, afterRoutine);
    return { ...rest, repeat: 'event', trigger: { kind: 'after-routine', routineId: source.id, outcome: outcome ?? 'done' } };
  }

  function summary(agent) {
    return {
      id: agent.id, name: agent.name, tagline: agent.tagline, mode: agent.mode, style: agent.style, voice: agent.voice || null,
      avatar: agent.avatar, primary: ops.primary(store.crew)?.id === agent.id, pinned: agent.pinned, hidden: agent.hidden,
      routines: agent.routines.map(({ id, title, time, repeat, days, dayOfMonth, date, trigger, enabled, runs }) => ({
        id, title, time, repeat, days, dayOfMonth, date, trigger, enabled, lastRun: runs[0] ?? null,
      })),
      persona: agent.persona,
    };
  }

  function findRoutine(agent, ref) {
    const key = String(ref ?? '').trim().toLowerCase();
    const matches = agent.routines.filter((r) => r.id === key || r.title.toLowerCase() === key);
    const loose = matches.length > 0 ? matches : agent.routines.filter((r) => key !== '' && r.title.toLowerCase().includes(key));
    if (loose.length === 1) return loose[0];
    if (loose.length === 0) throw new CrewError('not_found', `${agent.name} has no routine "${ref}". Routines: ${agent.routines.map((r) => r.title).join('; ') || 'none'}.`);
    throw new CrewError('bad_request', `Several routines match "${ref}": ${loose.map((r) => r.title).join('; ')}. Pass the id.`);
  }

  function resolveAgent(ref, exec) {
    const value = typeof ref === 'string' ? ref.trim() : '';
    const agent = value !== '' ? ops.find(store.crew, value) : ops.agentForSession(store.crew, sessionIdOf(exec));
    if (!agent) throw new CrewError('not_found', value ? `No agent named "${value}". Call agent_list to see them.` : 'Name the agent; this session is not bound to one.');
    return agent;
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

  kit.tool({
    name: 'agent_list',
    description: 'List the user\'s grok-mode agents (bots shown in the sidebar) with their role, mode, style, avatar, and routines.',
    concurrent: true,
    async execute(_args, exec) {
      const current = ops.agentForSession(store.crew, sessionIdOf(exec));
      return { ok: true, count: store.crew.agents.length, max: MAX_AGENTS, currentAgent: current ? current.name : null, agents: store.crew.agents.map(summary) };
    },
  });

  kit.tool({
    name: 'agent_create',
    description: 'Create a new grok-mode agent (a bot with its own name, personality, avatar, and voice that appears in the sidebar). '
      + 'Use when the user asks for a new bot or assistant persona. Pick a fitting avatar if the user did not specify one.',
    properties: { name: { type: 'string', description: 'Unique name (max 40 chars).' }, ...identityProps },
    required: ['name'],
    execute: async (args) => ({ ok: true, agent: summary(await store.mutateCrew((crew) => ops.create(crew, args))) }),
  });

  kit.tool({
    name: 'agent_update',
    description: 'Change an existing grok-mode agent: rename it or change its role, personality, mode, style, voice, or avatar. '
      + 'Omit `agent` to change the agent bound to this session. Only the fields you pass change.',
    properties: {
      agent: { type: 'string', description: 'Agent name or id. Omit for the agent of this session.' },
      name: { type: 'string', description: 'New name.' },
      ...identityProps,
      primary: { type: 'boolean', description: 'true makes this the primary agent (the user\'s first contact, who coordinates the team).' },
      pinned: { type: 'boolean', description: 'Pin to the top of the sidebar.' },
      hidden: { type: 'boolean', description: 'Hide from the sidebar; the agent keeps working and its routines keep running.' },
    },
    async execute(args, exec) {
      const { agent: ref, ...patch } = args;
      const target = resolveAgent(ref, exec);
      return { ok: true, agent: summary(await store.mutateCrew((crew) => ops.update(crew, target.id, patch))) };
    },
  });

  kit.tool({
    name: 'agent_delete',
    description: 'Delete a grok-mode agent and its routines. Its chats stay, without the persona. '
      + 'Only when the user explicitly asks to delete that agent; set confirm to true to show they did.',
    properties: {
      agent: { type: 'string', description: 'Agent name or id.' },
      confirm: { type: 'boolean', description: 'Must be true: the user explicitly asked to delete this agent.' },
    },
    required: ['agent', 'confirm'],
    async execute(args, exec) {
      if (args.confirm !== true) throw new CrewError('bad_request', 'Ask the user to confirm, then call again with confirm: true.');
      const target = resolveAgent(args.agent, exec);
      await deleteAgent(target.id);
      return { ok: true, deleted: target.name };
    },
  });

  kit.tool({
    name: 'agent_routine_update',
    description: 'Manage an existing routine: pause or resume it, run it now as a test, delete it, or change its title, prompt, or schedule. '
      + 'Omit `agent` for the agent of this session. Delete only when the user asked.',
    properties: {
      agent: { type: 'string', description: 'Agent name or id. Omit for the agent of this session.' },
      routine: { type: 'string', description: 'Routine title or id.' },
      action: { type: 'string', enum: ['pause', 'resume', 'run', 'delete', 'edit'], description: 'What to do; edit changes the fields passed below.' },
      title: { type: 'string' },
      prompt: { type: 'string' },
      time: { type: 'string', description: 'Local time, 24h HH:MM.' },
      repeat: { type: 'string', enum: REPEATS },
      days: { type: 'array', items: { type: 'integer', minimum: 0, maximum: 6 } },
      dayOfMonth: { type: 'integer', minimum: 1, maximum: 31 },
      date: { type: 'string', description: 'YYYY-MM-DD.' },
      ...triggerProps,
    },
    required: ['routine', 'action'],
    async execute(args, exec) {
      const agent = resolveAgent(args.agent, exec);
      const routine = findRoutine(agent, args.routine);
      switch (args.action) {
        case 'pause':
        case 'resume': {
          const updated = await store.mutateCrew((crew) => ops.updateRoutine(crew, agent.id, routine.id, { enabled: args.action === 'resume' }));
          return { ok: true, agent: agent.name, routine: updated };
        }
        case 'run': {
          const { sessionId } = await runRoutine(agent.id, routine.id);
          return { ok: true, agent: agent.name, routine: routine.title, sessionId, note: 'Queued in the agent\'s chat; the result appears there. The schedule did not change.' };
        }
        case 'delete':
          await store.mutateCrew((crew) => { ops.removeRoutine(crew, agent.id, routine.id); });
          return { ok: true, agent: agent.name, deleted: routine.title };
        case 'edit': {
          const patch = withTrigger(args, agent);
          const updated = await store.mutateCrew((crew) => ops.updateRoutine(crew, agent.id, routine.id, patch));
          return { ok: true, agent: agent.name, routine: updated };
        }
        default:
          throw new CrewError('bad_request', 'action must be pause, resume, run, delete, or edit.');
      }
    },
  });

  kit.tool({
    name: 'agent_message',
    description: 'Hand a task or a question to a teammate agent. It is queued in that agent\'s own chat, where it works on it in its own personality '
      + 'and the user can follow along. Use when a teammate is clearly a better fit; write the message as a complete brief, then tell the user who is on it.',
    properties: {
      agent: { type: 'string', description: 'Teammate name or id.' },
      message: { type: 'string', description: `The brief for the teammate (max ${MAX_HANDOFF_CHARS} chars).` },
    },
    required: ['agent', 'message'],
    async execute(args, exec) {
      if (typeof args.agent !== 'string' || args.agent.trim() === '') throw new CrewError('bad_request', 'Name the teammate.');
      const from = ops.agentForSession(store.crew, sessionIdOf(exec));
      const to = resolveAgent(args.agent, exec);
      const { sessionId } = await handOff(from, to, args.message);
      return { ok: true, to: to.name, sessionId };
    },
  });

  kit.tool({
    name: 'agent_export',
    description: 'Export agent profiles (identity, personality, avatar, voice, routines) as portable JSON the user can save or share. Omit `agents` to export all.',
    properties: { agents: { type: 'array', items: { type: 'string' }, description: 'Agent names or ids.' } },
    concurrent: true,
    async execute(args, exec) {
      const list = Array.isArray(args.agents) && args.agents.length > 0 ? args.agents.map((ref) => resolveAgent(ref, exec)) : store.crew.agents;
      return { ok: true, profiles: exportProfiles(list, now()) };
    },
  });

  kit.tool({
    name: 'agent_import',
    description: 'Import agent profiles from JSON (the format agent_export produces, an array of profiles, or one profile). '
      + 'Routines arrive paused. Name conflicts are renamed by default.',
    properties: {
      profiles: { type: 'string', description: 'The JSON text.' },
      onConflict: { type: 'string', enum: CONFLICT_MODES, description: 'rename (default), replace, or skip agents whose name exists.' },
    },
    required: ['profiles'],
    async execute(args) {
      const profiles = readProfiles(args.profiles);
      const report = await store.mutateCrew((crew) => ops.importProfiles(crew, profiles, { onConflict: args.onConflict ?? 'rename' }));
      return { ok: true, created: report.created, renamed: report.renamed, replaced: report.replaced, skipped: report.skipped };
    },
  });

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
          const t = commandText();
          const sessionId = sessionIdOf(invocation);
          const wanted = String(invocation.rawInput ?? '').trim();
          const names = store.crew.agents.map((a) => a.name).join(', ') || t('agentNamesNone');
          if (wanted === '') {
            const current = sessionId ? ops.agentForSession(store.crew, sessionId) : null;
            return { kind: 'success', text: `${current ? t('agentCurrent', current) : t('agentNone')} ${t('agentList', { names })}` };
          }
          if (!sessionId) return { kind: 'error', text: t('agentNeedsSession') };
          if (wanted.toLowerCase() === 'off') {
            await store.mutateCrew((crew) => { delete crew.bindings[sessionId]; });
            return { kind: 'success', text: t('agentRemoved') };
          }
          const agent = ops.find(store.crew, wanted);
          if (!agent) return { kind: 'error', text: t('agentUnknown', { value: wanted, names }) };
          await store.mutateCrew((crew) => { ops.bind(crew, sessionId, agent.id); });
          return { kind: 'success', text: `${t('agentHere', agent)} ${agent.tagline ?? ''}`.trim() };
        },
      });
    },
  });

  /* ---------- panel actions ---------- */

  async function handleAction(body) {
    switch (body.action) {
      case 'create-agent':
        if (body.agent?.model) await models.requireListed(body.agent.model);
        return { agent: await store.mutateCrew((crew) => ops.create(crew, body.agent ?? {})) };
      case 'update-agent':
        return { agent: await updateAgent(String(body.id), body.patch ?? {}) };
      case 'delete-agent':
        await deleteAgent(String(body.id));
        return {};
      case 'set-notify':
        if (typeof body.value !== 'boolean') throw new CrewError('bad_request', 'value must be a boolean.');
        await store.mutateCrew((crew) => { crew.ui.notify = body.value; });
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
      case 'list-models':
        return { catalog: await models.catalog() };
      case 'create-group':
        return { group: await store.mutateCrew((crew) => createGroup(crew, body.group ?? {})) };
      case 'update-group':
        return { group: await store.mutateCrew((crew) => updateGroup(crew, String(body.id), body.patch ?? {})) };
      case 'delete-group':
        await store.mutateCrew((crew) => { removeGroup(crew, String(body.id)); });
        return {};
      case 'open-group':
        return await openGroup(String(body.id), { fresh: body.fresh === true });
      case 'open-agent':
        return await openToType(requireAgent(String(body.agentId)), body.fresh === true);
      default:
        return undefined;
    }
  }

  return {
    personaFor,
    /** The agent id a session belongs to, or undefined for a plain chat. */
    agentIdFor: (sessionId) => (sessionId ? ops.agentForSession(store.crew, sessionId)?.id : undefined),
    handleAction,
    view: () => publicCrew(store.crew, { schedulerReady: chats.sessions !== null }),
    schedulerReady: () => chats.sessions !== null,
    tick,
  };
}

export { CrewError, parseTime };
