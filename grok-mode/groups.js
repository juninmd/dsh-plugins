/**
 * Group chats: one harness session where several agents talk with the user.
 * A single model turn plays the members, so a group costs the same as one chat.
 */

import { randomBytes } from 'node:crypto';
import { CrewError, clean } from './crew-base.js';

export const MAX_GROUPS = 12;
export const MIN_GROUP_MEMBERS = 2;
export const MAX_GROUP_MEMBERS = 6;

function buildGroup(crew, value, existing) {
  const name = clean(value.name ?? existing?.name, 40);
  if (name === '') throw new CrewError('bad_request', 'Group name is required.');
  const wanted = value.memberIds ?? existing?.memberIds;
  const known = new Set(crew.agents.map((agent) => agent.id));
  const memberIds = Array.isArray(wanted) ? [...new Set(wanted)].filter((id) => known.has(id)) : [];
  if (memberIds.length < MIN_GROUP_MEMBERS || memberIds.length > MAX_GROUP_MEMBERS) {
    throw new CrewError('bad_request', `A group needs ${MIN_GROUP_MEMBERS} to ${MAX_GROUP_MEMBERS} agents.`);
  }
  if (crew.groups.some((group) => group.id !== existing?.id && group.name.toLowerCase() === name.toLowerCase())) {
    throw new CrewError('conflict', 'A group with this name already exists.');
  }
  return {
    id: existing?.id ?? `g_${randomBytes(4).toString('hex')}`,
    name,
    memberIds,
    homeSessionId: typeof existing?.homeSessionId === 'string' ? existing.homeSessionId.slice(0, 128) : null,
  };
}

/** Fill `crew.groups` from stored data, dropping anything malformed. Agents must be parsed first. */
export function parseGroups(crew, raw) {
  if (!Array.isArray(raw)) return;
  for (const group of raw.slice(0, MAX_GROUPS)) {
    if (!group || typeof group.id !== 'string' || !/^g_[a-f0-9]{8}$/.test(group.id)) continue;
    try {
      crew.groups.push(buildGroup(crew, group, group));
    } catch {
      // skip malformed groups
    }
  }
}

function indexOf(crew, id) {
  const index = crew.groups.findIndex((group) => group.id === id);
  if (index === -1) throw new CrewError('not_found', `No group with id ${id}.`);
  return index;
}

export function createGroup(crew, value) {
  if (crew.groups.length >= MAX_GROUPS) throw new CrewError('limit', `At most ${MAX_GROUPS} groups.`);
  const group = buildGroup(crew, value);
  crew.groups.push(group);
  return group;
}

export function updateGroup(crew, id, patch) {
  const index = indexOf(crew, id);
  crew.groups[index] = buildGroup(crew, patch, crew.groups[index]);
  return crew.groups[index];
}

/** Delete a group; its chats stay, as plain chats. */
export function removeGroup(crew, id) {
  crew.groups.splice(indexOf(crew, id), 1);
  for (const [sessionId, owner] of Object.entries(crew.bindings)) if (owner === id) delete crew.bindings[sessionId];
}

/** Take a deleted agent out of every group; a group left with fewer than two members goes too. */
export function leaveGroups(crew, agentId) {
  for (const group of [...crew.groups]) {
    group.memberIds = group.memberIds.filter((id) => id !== agentId);
    if (group.memberIds.length < MIN_GROUP_MEMBERS) removeGroup(crew, group.id);
  }
}

export function groupForSession(crew, sessionId) {
  return crew.groups.find((group) => group.id === crew.bindings[sessionId]) ?? null;
}

/** Who is in the group and who should speak. */
export function groupPromptText(group, crew) {
  const members = group.memberIds.map((id) => crew.agents.find((agent) => agent.id === id));
  return [
    `# Group chat "${group.name}" (grok-mode)`,
    `You play ${members.length} agents who share this chat with the user. Each one keeps its own personality, opinions, and way of talking:`,
    ...members.map((agent) => `\n## ${agent.name}${agent.tagline ? ` (${agent.tagline})` : ''}\n${agent.persona || 'No personality text; talk naturally.'}`),
    '',
    'Who speaks:',
    '- When the user names agents ("@Name" or just the name), only those agents answer, in the order they were named.',
    '- When the user addresses everyone ("everyone", "all of you", "pessoal"), every agent answers once, briefly.',
    '- Otherwise the one agent who fits best answers. A second agent joins only to add something new or to disagree with a reason.',
    '- Start each agent\'s part on its own line with the name in bold and a colon, like **Name:**, and leave a blank line between agents.',
    '- Agents may talk to each other in one short exchange, then hand the floor back to the user. Never write the user\'s lines.',
    '- Tools work as usual; the agent who is speaking uses them. Everyone already hears this chat, so do not use agent_message for the members of this group.',
  ].join('\n');
}
