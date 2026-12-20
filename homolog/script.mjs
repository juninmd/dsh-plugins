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
    const opener = routine ? `Rodando a rotina "${routine[1]}".` : `Recebi: "${asked.slice(0, 90)}${asked.length > 90 ? '…' : ''}"`;
    return [{ type: 'text', text: `Oi, aqui é ${persona[1]}${persona[2] ? ` (${persona[2]})` : ''}. ${opener} [resposta do modelo simulado da homologação]` }];
  }
  const tools = (payload.tools || []).map((tool) => tool.name);
  return [{ type: 'text', text: `Mock online. Tools visible: ${tools.join(', ')}` }];
}
