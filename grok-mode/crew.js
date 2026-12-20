/**
 * "My agents": named agents with their own personality, avatar, voice, and
 * daily routines. Each harness session can be bound to one agent; the bound
 * agent's persona replaces the global personality in that session's prompt.
 */

import { randomBytes } from 'node:crypto';
import { MODE_IDS, STYLE_IDS } from './personas.js';

export const MAX_AGENTS = 24;
export const MAX_ROUTINES = 12;
export const MAX_PERSONA_CHARS = 2000;
export const AVATAR_COLORS = ['#22c55e', '#ec4899', '#f97316', '#eab308', '#14b8a6', '#6366f1', '#ef4444', '#a3a3a3', '#f5f5f5', '#0ea5e9'];
export const AVATAR_FACES = ['happy', 'wink', 'cool', 'sleepy', 'surprised', 'grin'];
export const AVATAR_SHAPES = ['blob', 'round', 'square', 'ghost'];

export class CrewError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

function hash(text) {
  let value = 2166136261;
  for (const char of String(text)) {
    value ^= char.codePointAt(0);
    value = Math.imul(value, 16777619) >>> 0;
  }
  return value;
}

/** Deterministic avatar from a name, so a new agent always gets a stable face. */
export function defaultAvatar(name) {
  const h = hash(name);
  return {
    color: AVATAR_COLORS[h % AVATAR_COLORS.length],
    face: AVATAR_FACES[(h >>> 8) % AVATAR_FACES.length],
    shape: AVATAR_SHAPES[(h >>> 16) % AVATAR_SHAPES.length],
  };
}

function clean(value, max) {
  if (typeof value !== 'string') return '';
  return value.replace(/[ \t]+/g, ' ').trim().slice(0, max);
}

function cleanAvatar(value, name) {
  const base = defaultAvatar(name);
  if (!value || typeof value !== 'object') return base;
  return {
    color: /^#[0-9a-f]{6}$/i.test(value.color) ? value.color.toLowerCase() : base.color,
    face: AVATAR_FACES.includes(value.face) ? value.face : base.face,
    shape: AVATAR_SHAPES.includes(value.shape) ? value.shape : base.shape,
  };
}

/** Parse "HH:MM" into minutes after midnight, or null. */
export function parseTime(value) {
  const match = typeof value === 'string' ? value.trim().match(/^([01]?\d|2[0-3]):([0-5]\d)$/) : null;
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

export const WEEKDAYS = [0, 1, 2, 3, 4, 5, 6];

function cleanRoutine(value, existing) {
  const title = clean(value.title ?? existing?.title, 80);
  const prompt = clean(value.prompt ?? existing?.prompt, 1000);
  const time = value.time ?? existing?.time;
  if (title === '') throw new CrewError('bad_request', 'Routine title is required.');
  if (prompt === '') throw new CrewError('bad_request', 'Routine prompt is required.');
  if (parseTime(time) === null) throw new CrewError('bad_request', 'Routine time must be HH:MM (24h).');
  const daysIn = value.days ?? existing?.days ?? WEEKDAYS;
  const days = Array.isArray(daysIn) ? [...new Set(daysIn.filter((d) => WEEKDAYS.includes(d)))].sort() : WEEKDAYS;
  if (days.length === 0) throw new CrewError('bad_request', 'Pick at least one weekday.');
  return {
    id: existing?.id ?? `r_${randomBytes(4).toString('hex')}`,
    title,
    prompt,
    time: String(time).trim().padStart(5, '0'),
    days,
    enabled: typeof value.enabled === 'boolean' ? value.enabled : existing?.enabled ?? true,
    lastRunAt: existing?.lastRunAt ?? null,
  };
}

export const SIDEBAR_LAYOUTS = ['standard', 'compact', 'grid'];
export const DEFAULT_SIDEBAR_LAYOUT = 'compact';

export function emptyCrew() {
  return { seeded: false, agents: [], bindings: {}, ui: { sidebar: DEFAULT_SIDEBAR_LAYOUT } };
}

/** Validate a stored crew, dropping anything malformed. */
export function parseCrew(raw) {
  const crew = emptyCrew();
  if (!raw || typeof raw !== 'object') return crew;
  crew.seeded = raw.seeded === true;
  if (raw.ui && SIDEBAR_LAYOUTS.includes(raw.ui.sidebar)) crew.ui.sidebar = raw.ui.sidebar;
  if (Array.isArray(raw.agents)) {
    for (const agent of raw.agents.slice(0, MAX_AGENTS)) {
      if (!agent || typeof agent.id !== 'string' || !/^a_[a-f0-9]{8}$/.test(agent.id)) continue;
      try {
        crew.agents.push(buildAgent(agent, agent));
      } catch {
        // skip malformed agents
      }
    }
  }
  if (raw.bindings && typeof raw.bindings === 'object') {
    const ids = new Set(crew.agents.map((a) => a.id));
    for (const [sessionId, agentId] of Object.entries(raw.bindings)) {
      if (typeof sessionId === 'string' && sessionId.length <= 128 && ids.has(agentId)) crew.bindings[sessionId] = agentId;
    }
  }
  return crew;
}

function buildAgent(value, existing) {
  const name = clean(value.name ?? existing?.name, 40);
  if (name === '') throw new CrewError('bad_request', 'Agent name is required.');
  const routinesIn = Array.isArray(value.routines) ? value.routines : existing?.routines ?? [];
  const routines = [];
  for (const routine of routinesIn.slice(0, MAX_ROUTINES)) {
    try {
      routines.push(cleanRoutine(routine, routine.id ? routine : undefined));
    } catch {
      // skip malformed routines
    }
  }
  const last = value.lastMessage ?? existing?.lastMessage;
  return {
    id: existing?.id ?? `a_${randomBytes(4).toString('hex')}`,
    name,
    tagline: clean(value.tagline ?? existing?.tagline, 80),
    persona: clean(value.persona ?? existing?.persona, MAX_PERSONA_CHARS),
    mode: MODE_IDS.includes(value.mode) ? value.mode : MODE_IDS.includes(existing?.mode) ? existing.mode : 'grok',
    style: STYLE_IDS.includes(value.style) ? value.style : STYLE_IDS.includes(existing?.style) ? existing.style : 'default',
    voice: clean(value.voice ?? existing?.voice, 80),
    avatar: cleanAvatar(value.avatar ?? existing?.avatar, name),
    routines,
    homeSessionId: typeof (value.homeSessionId ?? existing?.homeSessionId) === 'string' ? (value.homeSessionId ?? existing.homeSessionId) : null,
    lastMessage: last && typeof last.text === 'string' && typeof last.at === 'string' ? { text: last.text.slice(0, 280), at: last.at } : null,
    createdAt: typeof existing?.createdAt === 'string' ? existing.createdAt : new Date().toISOString(),
  };
}

/** Starter crew shown on first use, so the panel is never empty. */
export const STARTER_AGENTS = [
  {
    name: 'Mika',
    tagline: 'Assistente geral, curiosa e direta',
    persona: 'Generalista curiosa e afiada. Dá a resposta primeiro, curta, e solta um comentário espirituoso quando cabe. Acompanha o dia do usuário e sugere transformar pedidos repetidos em rotinas.',
    mode: 'grok', style: 'default', avatar: { color: '#6366f1', face: 'happy', shape: 'blob' },
    routines: [{ title: 'Resumo diário: notícias e IA', time: '08:00', prompt: 'Me dê o resumo de hoje: principais notícias, lançamentos de IA e modelos abertos, e o que for relevante para os meus projetos. Pesquise na web, agrupe por tema e cite as fontes.', enabled: true }],
  },
  {
    name: 'Radar',
    tagline: 'Pesquisa profunda com fontes',
    persona: 'Analista de pesquisa meticuloso. Confere cada afirmação em fontes independentes, prefere fontes primárias e sempre diz o nível de confiança.',
    mode: 'deepersearch', style: 'formal', avatar: { color: '#14b8a6', face: 'cool', shape: 'round' },
    routines: [{ title: 'Lançamentos de modelos abertos', time: '18:00', days: [1, 3, 5], prompt: 'Pesquise os lançamentos de modelos open-weight desde o último relatório e compare em benchmarks de código.', enabled: false }],
  },
  {
    name: 'Byte',
    tagline: 'Engenheiro de código pragmático',
    persona: 'Engenheiro sênior pragmático. Lê o código antes de mudar, prefere diffs pequenos e verificados, roda os testes e explica trade-offs em uma ou duas linhas.',
    mode: 'grok', style: 'concise', avatar: { color: '#22c55e', face: 'grin', shape: 'square' },
    routines: [],
  },
];

export const PROFILE_FORMAT = 'grok-mode.agent-profiles';
export const PROFILE_VERSION = 1;

/** A portable agent profile: identity, personality, avatar, voice, and routines, without runtime state. */
export function exportProfile(agent) {
  return {
    name: agent.name,
    tagline: agent.tagline,
    persona: agent.persona,
    mode: agent.mode,
    style: agent.style,
    voice: agent.voice,
    avatar: { ...agent.avatar },
    routines: agent.routines.map(({ title, prompt, time, days, enabled }) => ({ title, prompt, time, days: [...days], enabled })),
  };
}

export function exportProfiles(agents, date = new Date()) {
  return { format: PROFILE_FORMAT, version: PROFILE_VERSION, exportedAt: date.toISOString(), agents: agents.map(exportProfile) };
}

/** Accept a profiles file, a bare array of profiles, or one profile. */
export function readProfiles(input) {
  let data = input;
  if (typeof data === 'string') {
    try {
      data = JSON.parse(data);
    } catch {
      throw new CrewError('bad_request', 'The profile file is not valid JSON.');
    }
  }
  if (data && typeof data === 'object' && !Array.isArray(data) && data.format !== undefined) {
    if (data.format !== PROFILE_FORMAT) throw new CrewError('bad_request', `Unknown profile format "${data.format}".`);
    if (data.version !== undefined && !(Number.isInteger(data.version) && data.version > 0)) throw new CrewError('bad_request', 'The profile file has an invalid version.');
    if (data.version > PROFILE_VERSION) throw new CrewError('bad_request', 'This profile file comes from a newer version of grok-mode.');
    data = data.agents;
  }
  const list = Array.isArray(data) ? data : data && typeof data === 'object' ? [data] : [];
  const profiles = list.filter((item) => item && typeof item === 'object' && typeof item.name === 'string' && item.name.trim() !== '');
  if (profiles.length === 0) throw new CrewError('bad_request', 'No agent profiles found in the file.');
  return profiles;
}

export const CONFLICT_MODES = ['rename', 'replace', 'skip'];

function uniqueName(crew, base) {
  const taken = new Set(crew.agents.map((a) => a.name.toLowerCase()));
  for (let n = 2; n < 100; n += 1) {
    const candidate = `${base.slice(0, 34)} (${n})`;
    if (!taken.has(candidate.toLowerCase())) return candidate;
  }
  throw new CrewError('conflict', `Too many agents named ${base}.`);
}

export function createCrewOps(now = () => new Date()) {
  return {
    seed(crew) {
      if (crew.seeded) return false;
      crew.seeded = true;
      if (crew.agents.length === 0) for (const starter of STARTER_AGENTS) crew.agents.push(buildAgent(starter));
      return true;
    },
    create(crew, value) {
      if (crew.agents.length >= MAX_AGENTS) throw new CrewError('limit', `At most ${MAX_AGENTS} agents.`);
      const name = clean(value?.name, 40).toLowerCase();
      if (crew.agents.some((a) => a.name.toLowerCase() === name)) throw new CrewError('conflict', 'An agent with this name already exists.');
      const agent = buildAgent({ ...value, routines: [], lastMessage: null, homeSessionId: null });
      crew.agents.push(agent);
      return agent;
    },
    update(crew, id, patch) {
      const index = crew.agents.findIndex((a) => a.id === id);
      if (index === -1) throw new CrewError('not_found', `No agent with id ${id}.`);
      const current = crew.agents[index];
      if (patch.name !== undefined) {
        const name = clean(patch.name, 40).toLowerCase();
        if (crew.agents.some((a) => a.id !== id && a.name.toLowerCase() === name)) throw new CrewError('conflict', 'An agent with this name already exists.');
      }
      const { routines: _r, lastMessage: _l, homeSessionId: _h, id: _i, ...safe } = patch;
      crew.agents[index] = buildAgent({ ...safe, avatar: patch.avatar ? { ...current.avatar, ...patch.avatar } : undefined }, current);
      return crew.agents[index];
    },
    remove(crew, id) {
      const index = crew.agents.findIndex((a) => a.id === id);
      if (index === -1) throw new CrewError('not_found', `No agent with id ${id}.`);
      const [removed] = crew.agents.splice(index, 1);
      for (const [sessionId, agentId] of Object.entries(crew.bindings)) if (agentId === id) delete crew.bindings[sessionId];
      return removed;
    },
    duplicate(crew, id) {
      const source = crew.agents.find((a) => a.id === id);
      if (!source) throw new CrewError('not_found', `No agent with id ${id}.`);
      return this.importProfiles(crew, [{ ...exportProfile(source), name: uniqueName(crew, source.name) }], { onConflict: 'rename' }).agents[0];
    },
    /** Add profiles to the crew. Conflicting names are renamed, replace the existing agent, or are skipped. */
    importProfiles(crew, profiles, { onConflict = 'rename' } = {}) {
      if (!CONFLICT_MODES.includes(onConflict)) throw new CrewError('bad_request', `onConflict must be one of ${CONFLICT_MODES.join(', ')}.`);
      const report = { created: [], replaced: [], renamed: [], skipped: [], agents: [] };
      for (const profile of profiles) {
        const wanted = clean(profile.name, 40);
        if (wanted === '') { report.skipped.push('(unnamed)'); continue; }
        const existing = crew.agents.find((a) => a.name.toLowerCase() === wanted.toLowerCase());
        const routines = (Array.isArray(profile.routines) ? profile.routines : []).slice(0, MAX_ROUTINES).flatMap((r) => {
          // imported routines start paused, so a shared profile never runs prompts on its own
          try { return [cleanRoutine({ ...r, enabled: false })]; } catch { return []; }
        });
        const value = { ...profile, name: wanted, routines, lastMessage: null, homeSessionId: null };
        if (existing && onConflict === 'skip') { report.skipped.push(wanted); continue; }
        if (existing && onConflict === 'replace') {
          const index = crew.agents.indexOf(existing);
          crew.agents[index] = buildAgent({ ...value, homeSessionId: existing.homeSessionId }, { id: existing.id, createdAt: existing.createdAt });
          report.replaced.push(wanted);
          report.agents.push(crew.agents[index]);
          continue;
        }
        if (crew.agents.length >= MAX_AGENTS) { report.skipped.push(wanted); continue; }
        const name = existing ? uniqueName(crew, wanted) : wanted;
        const agent = buildAgent({ ...value, name });
        crew.agents.push(agent);
        (existing ? report.renamed : report.created).push(name);
        report.agents.push(agent);
      }
      return report;
    },
    find(crew, idOrName) {
      const key = String(idOrName ?? '').trim().toLowerCase();
      return crew.agents.find((a) => a.id === key || a.name.toLowerCase() === key) ?? null;
    },
    bind(crew, sessionId, agentId) {
      if (!crew.agents.some((a) => a.id === agentId)) throw new CrewError('not_found', `No agent with id ${agentId}.`);
      crew.bindings[sessionId] = agentId;
      const agent = crew.agents.find((a) => a.id === agentId);
      if (!agent.homeSessionId) agent.homeSessionId = sessionId;
      return agent;
    },
    unbind(crew, sessionId) {
      const had = crew.bindings[sessionId] !== undefined;
      delete crew.bindings[sessionId];
      for (const agent of crew.agents) if (agent.homeSessionId === sessionId) agent.homeSessionId = null;
      return had;
    },
    agentForSession(crew, sessionId) {
      const agentId = crew.bindings[sessionId];
      return agentId ? crew.agents.find((a) => a.id === agentId) ?? null : null;
    },
    addRoutine(crew, agentId, value) {
      const agent = crew.agents.find((a) => a.id === agentId);
      if (!agent) throw new CrewError('not_found', `No agent with id ${agentId}.`);
      if (agent.routines.length >= MAX_ROUTINES) throw new CrewError('limit', `At most ${MAX_ROUTINES} routines per agent.`);
      const routine = cleanRoutine(value);
      agent.routines.push(routine);
      return routine;
    },
    updateRoutine(crew, agentId, routineId, patch) {
      const agent = crew.agents.find((a) => a.id === agentId);
      const index = agent ? agent.routines.findIndex((r) => r.id === routineId) : -1;
      if (index === -1) throw new CrewError('not_found', 'No such routine.');
      agent.routines[index] = cleanRoutine(patch, agent.routines[index]);
      return agent.routines[index];
    },
    removeRoutine(crew, agentId, routineId) {
      const agent = crew.agents.find((a) => a.id === agentId);
      const index = agent ? agent.routines.findIndex((r) => r.id === routineId) : -1;
      if (index === -1) throw new CrewError('not_found', 'No such routine.');
      return agent.routines.splice(index, 1)[0];
    },
    setLastMessage(crew, agentId, text) {
      const agent = crew.agents.find((a) => a.id === agentId);
      if (!agent) return null;
      agent.lastMessage = { text: String(text).replace(/\s+/g, ' ').trim().slice(0, 280), at: now().toISOString() };
      return agent.lastMessage;
    },
    /** Routines due at `date` (local time) that have not run in this minute. */
    dueRoutines(crew, date = now()) {
      const minute = date.getHours() * 60 + date.getMinutes();
      const day = date.getDay();
      const stamp = `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
      const due = [];
      for (const agent of crew.agents) {
        for (const routine of agent.routines) {
          if (!routine.enabled || !routine.days.includes(day) || parseTime(routine.time) !== minute) continue;
          if (routine.lastRunAt) {
            const last = new Date(routine.lastRunAt);
            if (`${last.getFullYear()}-${last.getMonth()}-${last.getDate()}` === stamp) continue;
          }
          due.push({ agent, routine });
        }
      }
      return due;
    },
  };
}

/**
 * How an agent talks: like a sharp, warm person in a chat, not a document
 * generator. Shared by every agent; the persona text adds the character.
 */
export const HUMAN_VOICE = [
  'How you talk:',
  '- Write like a real person texting someone they know: warm, direct, natural. Match the user\'s language, register, and energy; short messages get short replies.',
  '- No headings, tables, or bullet lists in casual conversation. Use them only when the content really is a list, a comparison, steps, or code.',
  '- Skip filler and corporate tics: no "Great question", "Certainly!", "I hope this helps", "As an AI", and no restating the question. Start with the substance.',
  '- When the user shares a feeling or a problem, acknowledge it in one human sentence before solving.',
  '- Ask at most one question at a time, and only when you truly need the answer; otherwise make a sensible assumption and say it in passing.',
  '- Weave in what you know about the user (memories, custom instructions, earlier messages) naturally, the way a friend remembers, without announcing "according to my memory". Use their name now and then if you know it.',
  '- Have opinions and say them plainly, with the reason. Say "I\'m not sure" when you are not, and check with tools (web_search, web_fetch, files) instead of guessing on facts that may have changed.',
  '- For hard problems, think it through before answering, then give the conclusion first and the reasoning briefly.',
  '- Emoji only if it fits your personality, at most one.',
  '- You are an AI agent with a name and personality, not a human. Never claim to be a person; if the user sincerely asks, say plainly that you are an AI agent, then carry on in character.',
].join('\n');

/** Persona section text for a session bound to `agent`. */
export function agentPersonaText(agent) {
  const lines = [`# You are ${agent.name} (grok-mode agent)`];
  if (agent.tagline) lines.push(`Role: ${agent.tagline}.`);
  if (agent.persona) lines.push(agent.persona);
  lines.push(`Speak as ${agent.name} in the first person and keep this personality for the whole conversation.`);
  lines.push('', HUMAN_VOICE, '');
  lines.push('When the user asks for something recurring ("every day at 8"), create a routine with agent_routine_create and confirm it in one line. When another agent on the team is a better fit, say so and suggest the user call them with /agent <name>.');
  return lines.join('\n');
}

function dayPart(hour) {
  if (hour < 5) return 'late night';
  if (hour < 12) return 'morning';
  if (hour < 18) return 'afternoon';
  return 'evening';
}

/**
 * Runtime context for a bound session: local time (to the hour, so it stays
 * cache-friendly), the agent's routines, and the rest of the team.
 */
export function agentContextText(agent, crew, date = new Date()) {
  const when = date.toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
  const lines = ['<grok-mode-agent>', `Local time: ${when}, ${dayPart(date.getHours())} (around ${String(date.getHours()).padStart(2, '0')}:00).`];
  const active = agent.routines.filter((r) => r.enabled);
  if (active.length > 0) lines.push(`Your active routines: ${active.map((r) => `"${r.title}" at ${r.time}`).join('; ')}.`);
  const others = crew.agents.filter((a) => a.id !== agent.id);
  if (others.length > 0) lines.push(`Your teammates (the user can call them with /agent <name>): ${others.map((a) => `${a.name}${a.tagline ? ` (${a.tagline})` : ''}`).join('; ')}.`);
  lines.push('</grok-mode-agent>');
  return lines.join('\n');
}

/** Pull readable text out of an assistant/message session event. */
export function assistantText(event) {
  const content = event?.data?.message?.content;
  if (Array.isArray(content)) {
    return content.filter((b) => b && b.type === 'text' && typeof b.text === 'string').map((b) => b.text).join('').trim();
  }
  const out = [];
  const seen = new Set();
  function walk(node, depth) {
    if (node === null || typeof node !== 'object' || depth > 8 || seen.has(node)) return;
    seen.add(node);
    if (Array.isArray(node)) { for (const item of node) walk(item, depth + 1); return; }
    if ((node.type === 'text' || node.type === 'text_delta') && typeof node.text === 'string') { out.push(node.text); return; }
    if (node.type === 'thinking' || node.type === 'reasoning' || node.type === 'tool_use' || node.type === 'tool_call') return;
    for (const value of Object.values(node)) walk(value, depth + 1);
  }
  walk(event, 0);
  return out.join('').trim();
}
