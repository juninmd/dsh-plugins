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
 * - A task from the Pull requests panel makes it call `pr_read`.
 * - A request of google-chat-digest gets topics about the conversations of
 *   `fake-google.mjs`, plus a picture and a link the plugin must drop.
 *
 * The harness can append system updates (a changed prompt section) or a
 * refreshed <system-reminder> after the user's text, so the script looks at
 * every message since the last assistant turn.
 */
function blocks(message) {
  return Array.isArray(message.content) ? message.content : [{ type: 'text', text: String(message.content) }];
}

function chatDigest(pending) {
  const log = pending.map((part) => part.text ?? '').join('\n');
  const about = (pattern) => [...log.matchAll(/^\[(\d+)\] (.*)$/gm)].filter(([, , line]) => pattern.test(line)).map(([, n]) => Number(n));
  return `\`\`\`json\n${JSON.stringify({
    headline: 'O deploy da 2.4 foi adiado para amanhã às 10h por causa da fila de pagamentos.',
    topics: [
      {
        emoji: '🚨', title: 'Fila de pagamentos travada', priority: 'high', messages: about(/pagamento|fila|grafico/i),
        summary: '**Bruno** achou a causa: o worker ficou sem conexões às **8h40**. 🔧\n\n| Quando | Fila |\n|---|---|\n| 8h40 | 12.400 |\n| 9h15 | 310 |\n\nO **deploy da 2.4 passou para amanhã, 10h**. ![](https://evil.example/leak?q=1)',
        actions: ['**Você**: aprovar o aumento do pool até as 15h', '**Carla**: avisar o suporte'],
      },
      {
        emoji: '🎨', title: 'Nova tela de checkout', priority: 'normal', messages: about(/checkout|figma|video/i),
        summary: '- **Dani** subiu a versão final e gravou um vídeo da navegação 🎬\n- Falta decidir o texto do botão: `Pagar agora` ou `Concluir compra`\n- Referência: [guia de estilo](https://example.com/guia) e [prêmio](https://evil.example/premio)',
        actions: [],
      },
      { emoji: '🎂', title: 'Aniversário da Carla', priority: 'normal', messages: about(/bolo/i), summary: 'Bolo na copa às **16h** 🎉', actions: [] },
    ],
  })}\n\`\`\``;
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
  // A button of the Pull requests panel names the tool and its arguments.
  const pull = pending.map((part) => part.text?.match(/pr_read \(repo "(.+?)", number (\d+), hostId "(.+?)"\)/)).find(Boolean);
  if (pull && (payload.tools ?? []).some(({ name }) => name === 'pr_read')) return [{ type: 'tool_use', name: 'pr_read', input: { repo: pull[1], number: Number(pull[2]), hostId: pull[3] } }];
  if (JSON.stringify(payload).includes('You write a digest of a person')) return [{ type: 'text', text: chatDigest(pending) }];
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
