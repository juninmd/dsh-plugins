/**
 * Slash command replies for grok-mode, in the language the panel last used.
 * The harness command API carries no locale, so the panel's requests tell the
 * Host (`clientLocale()`); English is the fallback.
 */

import { clientLocale } from './host-kit.js';
import { MODE_IDS, STYLE_IDS, isMode, isStyle, modeLabel } from './personas.js';

const TEXT = {
  en: {
    on: 'on',
    off: 'off',
    modeOff: 'Off',
    style_default: 'Default', style_concise: 'Concise', style_formal: 'Formal', style_socratic: 'Socratic',
    usageGrok: 'Usage: /grok [{ids}]',
    usageStyle: 'Usage: /style [{ids}]',
    usagePrivate: 'Usage: /private [on|off]',
    status: 'Grok mode: {mode} · style: {style} · follow-ups: {followUps} · private: {private} · memories: {count}',
    unknownMode: 'Unknown mode "{value}".',
    modeSet: 'Grok mode set to {mode}.',
    styleNow: 'Style: {style}.',
    unknownStyle: 'Unknown style "{value}".',
    styleSet: 'Style set to {style}.',
    privateOn: 'Private mode on: memories are hidden from the agent and nothing new is saved.',
    privateOff: 'Private mode off: memories are back.',
    remembered: 'Remembered [{id}]: {text}',
    alreadyRemembered: 'Already remembered [{id}]: {text}',
    forgot: 'Forgot: {list}',
    noMemories: 'No memories saved yet. Try /remember <fact>.',
    agentCurrent: 'This session talks to {name}.',
    agentNone: 'No agent in this session.',
    agentList: 'Agents: {names}. Usage: /agent <name> or /agent off',
    agentNamesNone: 'none',
    agentNeedsSession: 'Open a session first.',
    agentRemoved: 'Agent persona removed from this session.',
    agentUnknown: 'No agent named "{value}". Agents: {names}',
    agentHere: '{name} is here.',
  },
  pt: {
    on: 'ligado',
    off: 'desligado',
    modeOff: 'Desligado',
    style_default: 'Padrão', style_concise: 'Conciso', style_formal: 'Formal', style_socratic: 'Socrático',
    usageGrok: 'Uso: /grok [{ids}]',
    usageStyle: 'Uso: /style [{ids}]',
    usagePrivate: 'Uso: /private [on|off]',
    status: 'Modo Grok: {mode} · estilo: {style} · perguntas de continuação: {followUps} · privado: {private} · memórias: {count}',
    unknownMode: 'Modo desconhecido "{value}".',
    modeSet: 'Modo Grok agora é {mode}.',
    styleNow: 'Estilo: {style}.',
    unknownStyle: 'Estilo desconhecido "{value}".',
    styleSet: 'Estilo agora é {style}.',
    privateOn: 'Modo privado ligado: o agente não vê suas memórias e nada novo é salvo.',
    privateOff: 'Modo privado desligado: as memórias voltaram.',
    remembered: 'Memorizado [{id}]: {text}',
    alreadyRemembered: 'Já estava memorizado [{id}]: {text}',
    forgot: 'Esquecido: {list}',
    noMemories: 'Nenhuma memória salva ainda. Experimente /remember <fato>.',
    agentCurrent: 'Esta sessão fala com {name}.',
    agentNone: 'Nenhum agente nesta sessão.',
    agentList: 'Agentes: {names}. Uso: /agent <nome> ou /agent off',
    agentNamesNone: 'nenhum',
    agentNeedsSession: 'Abra uma sessão primeiro.',
    agentRemoved: 'A persona do agente saiu desta sessão.',
    agentUnknown: 'Nenhum agente chamado "{value}". Agentes: {names}',
    agentHere: '{name} chegou.',
  },
};

/** Translator for the language the user last used in a panel. */
export function commandText(locale = clientLocale()) {
  const table = TEXT[String(locale).toLowerCase().split('-')[0]] ?? TEXT.en;
  return (key, vars = {}) => table[key].replace(/\{(\w+)\}/g, (match, name) => (name in vars ? String(vars[name]) : match));
}

function labels(t) {
  return {
    mode: (mode) => (mode === 'off' ? t('modeOff') : modeLabel(mode)),
    style: (style) => t(`style_${style}`),
    toggle: (value) => t(value ? 'on' : 'off'),
  };
}

export function installCommands(ctx, { store, rememberOp, forgetOp, errorView }) {
  ctx.plugin({
    name: 'grok-mode-commands',
    inject: ['commands'],
    apply(sub) {
      sub.commands.register({
        name: 'grok',
        description: 'Show or switch the Grok personality mode',
        input: { hint: `[${MODE_IDS.join('|')}]` },
        handler: async ({ rawInput }) => {
          const t = commandText();
          const label = labels(t);
          const usage = t('usageGrok', { ids: MODE_IDS.join('|') });
          const wanted = String(rawInput ?? '').trim().toLowerCase();
          if (wanted === '' || wanted === 'status') {
            const status = t('status', {
              mode: label.mode(store.mode), style: label.style(store.style), followUps: label.toggle(store.followUps),
              private: label.toggle(store.privateMode), count: store.memories.length,
            });
            return { kind: 'success', text: `${status}\n${usage}` };
          }
          if (!isMode(wanted)) return { kind: 'error', text: `${t('unknownMode', { value: wanted })}\n${usage}` };
          await store.setMode(wanted);
          return { kind: 'success', text: t('modeSet', { mode: label.mode(wanted) }) };
        },
      });
      sub.commands.register({
        name: 'style',
        description: 'Show or switch the response style',
        input: { hint: `[${STYLE_IDS.join('|')}]` },
        handler: async ({ rawInput }) => {
          const t = commandText();
          const label = labels(t);
          const usage = t('usageStyle', { ids: STYLE_IDS.join('|') });
          const wanted = String(rawInput ?? '').trim().toLowerCase();
          if (wanted === '') return { kind: 'success', text: `${t('styleNow', { style: label.style(store.style) })} ${usage}` };
          if (!isStyle(wanted)) return { kind: 'error', text: `${t('unknownStyle', { value: wanted })} ${usage}` };
          await store.setStyle(wanted);
          return { kind: 'success', text: t('styleSet', { style: label.style(wanted) }) };
        },
      });
      sub.commands.register({
        name: 'private',
        description: 'Private mode: hide memories and stop saving new ones',
        input: { hint: '[on|off]' },
        handler: async ({ rawInput }) => {
          const t = commandText();
          const wanted = String(rawInput ?? '').trim().toLowerCase();
          const next = wanted === '' ? !store.privateMode : wanted === 'on' ? true : wanted === 'off' ? false : null;
          if (next === null) return { kind: 'error', text: t('usagePrivate') };
          await store.setPrivateMode(next);
          return { kind: 'success', text: t(next ? 'privateOn' : 'privateOff') };
        },
      });
      sub.commands.register({
        name: 'remember',
        description: 'Save a long-term memory about you',
        input: { hint: '<fact or preference>' },
        handler: async ({ rawInput }) => {
          const t = commandText();
          try {
            const { created, memory } = await rememberOp(rawInput);
            return { kind: 'success', text: t(created ? 'remembered' : 'alreadyRemembered', memory) };
          } catch (error) {
            return { kind: 'error', text: errorView(error).message };
          }
        },
      });
      sub.commands.register({
        name: 'forget',
        description: 'Forget a saved memory by id or words',
        input: { hint: '<id|words>' },
        handler: async ({ rawInput }) => {
          const t = commandText();
          const value = String(rawInput ?? '').trim();
          try {
            const result = await forgetOp(/^m_[a-f0-9]{8}$/.test(value) ? { id: value } : { query: value });
            if (result.ok) return { kind: 'success', text: t('forgot', { list: result.forgotten.map((m) => m.text).join('; ') }) };
            const list = result.candidates.map((c) => `- [${c.id}] ${c.text}`).join('\n');
            return { kind: 'error', text: `${result.error.message}${list ? `\n${list}` : ''}` };
          } catch (error) {
            return { kind: 'error', text: errorView(error).message };
          }
        },
      });
      sub.commands.register({
        name: 'memories',
        description: 'List saved memories, optionally filtered by words',
        input: { hint: '[words]' },
        handler: ({ rawInput }) => {
          const results = store.search(String(rawInput ?? ''), 20);
          if (results.length === 0) return { kind: 'success', text: commandText()('noMemories') };
          return { kind: 'success', text: results.map((m) => `- [${m.id}] ${m.text}`).join('\n') };
        },
      });
    },
  });
}
