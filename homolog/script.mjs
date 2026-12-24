/**
 * Scripted model behaviour for the homologation mock.
 *
 * - A user message containing a text block `CALL <tool> <json>` makes the
 *   "model" call that tool with that input.
 * - A tool result is echoed back so the chat shows what the plugin returned.
 * - In a session bound to a grok-mode agent ("# You are <name> (grok-mode agent)"
 *   in the system prompt) it answers in character, quoting the persona's role,
 *   which proves the per-session persona reached the model.
 * - Anything else answers with the list of tools the harness offered, which
 *   proves which plugins are loaded.
 * - A message containing `SLOW` waits 25 seconds before answering, so the
 *   sidebar shows the agent as working.
 * - A hand-off from another agent (`↪ Name: …`) is acknowledged in character.
 *
 * The harness can append system updates (a changed prompt section) or a
 * refreshed <system-reminder> after the user's text, so the script looks at
 * every message since the last assistant turn.
 */
function blocks(message) {
  return Array.isArray(message.content) ? message.content : [{ type: 'text', text: String(message.content) }];
}

export function script(payload) {
  const pending = [];
  for (let i = payload.messages.length - 1; i >= 0 && payload.messages[i].role !== 'assistant'; i -= 1) {
    pending.unshift(...blocks(payload.messages[i]));
  }
  const results = pending.filter((part) => part.type === 'tool_result');
  if (results.length > 0) {
    const text = results
      .map((result) => (typeof result.content === 'string' ? result.content : (result.content || []).map((c) => c.text).join('')))
      .join('\n');
    return [{ type: 'text', text: `Tool result received:\n\`\`\`\n${text.slice(0, 1500)}\n\`\`\`` }];
  }
  for (const part of pending) {
    const call = part.type === 'text' ? part.text.match(/^CALL (\w+) (\{.*\})\s*$/s) : null;
    if (call) return [{ type: 'tool_use', name: call[1], input: JSON.parse(call[2]) }];
  }
  const system = Array.isArray(payload.system) ? payload.system.map((b) => b.text || '').join('\n') : String(payload.system || '');
  const persona = system.match(/# You are (.+?) \(grok-mode agent\)(?:\nRole: (.+?)\.\n)?/);
  if (persona) {
    const asked = pending.filter((part) => part.type === 'text' && !part.text.startsWith('<system')).map((part) => part.text).join(' ').trim();
    const routine = asked.match(/^\[Routine: (.+?)\]/);
    const human = /texting someone they know/.test(system);
    const all = JSON.stringify(payload.messages);
    const context = /<grok-mode-agent>/.test(all);
    const checks = `persona ${persona[1]}${human ? ' + conversa natural' : ''}${context ? ' + horário e equipe' : ''}`;
    const handoff = asked.match(/^↪ (.+?): (.+)$/s);
    const memories = /<grok-mode-memories>/.test(all) ? ' + memórias' : '';
    const opener = routine ? `Bora, rodando "${routine[1]}" agora.`
      : handoff ? `Recebi da ${handoff[1]}: "${handoff[2].replace(/SLOW\s*/, '').slice(0, 80)}". Já estou nisso.`
        : `Oi! Aqui é ${persona[1]} 👋`;
    const answer = [{ type: 'text', text: `${opener}\n\n[modelo simulado da homologação · recebeu: ${checks}${memories}]` }];
    return /SLOW/.test(asked) ? { delayMs: 25000, blocks: answer } : answer;
  }
  const group = system.match(/# Group chat "(.+?)" \(grok-mode\)/);
  if (group) {
    const roster = system.slice(group.index, system.indexOf('Who speaks:', group.index));
    const members = [...roster.matchAll(/^## (.+?)(?: \((.+?)\))?$/gm)];
    const asked = pending.filter((part) => part.type === 'text' && !part.text.startsWith('<system')).map((part) => part.text).join(' ');
    const named = members.filter(([, name]) => asked.includes(name));
    const lines = (named.length > 0 ? named : members.slice(0, 1)).map(([, name, role]) => `**${name}:** oi, aqui é ${name}${role ? ` (${role})` : ''}.`);
    return [{ type: 'text', text: `${lines.join('\n\n')}\n\n[modelo simulado da homologação · grupo ${group[1]} com ${members.map(([, name]) => name).join(', ')}]` }];
  }
  const tools = (payload.tools || []).map((tool) => tool.name);
  return [{ type: 'text', text: `Mock online. Tools visible: ${tools.join(', ')}` }];
}
