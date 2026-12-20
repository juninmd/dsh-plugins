/**
 * Scripted model behaviour for the homologation mock.
 *
 * - A user message whose first text block is `CALL <tool> <json>` makes the
 *   "model" call that tool with that input.
 * - A tool result is echoed back so the chat shows what the plugin returned.
 * - Anything else answers with the list of tools the harness offered, which
 *   proves which plugins are loaded.
 */
export function script(payload) {
  const last = payload.messages[payload.messages.length - 1];
  const parts = Array.isArray(last.content) ? last.content : [{ type: 'text', text: last.content }];
  const results = parts.filter((part) => part.type === 'tool_result');
  if (results.length > 0) {
    const text = results
      .map((result) => (typeof result.content === 'string' ? result.content : (result.content || []).map((c) => c.text).join('')))
      .join('\n');
    return [{ type: 'text', text: `Tool result received:\n\`\`\`\n${text.slice(0, 1500)}\n\`\`\`` }];
  }
  const first = (parts.find((part) => part.type === 'text') || {}).text || '';
  const call = first.match(/^CALL (\w+) (\{.*\})\s*$/s);
  if (call) return [{ type: 'tool_use', name: call[1], input: JSON.parse(call[2]) }];
  const tools = (payload.tools || []).map((tool) => tool.name);
  return [{ type: 'text', text: `Mock online. Tools visible: ${tools.join(', ')}` }];
}
