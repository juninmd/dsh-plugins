/* Client half of the Persistent Bot Memory bundle. */
window.__ModuleLoader__.load({
  id: '@local/persistent-memory',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useEffect, useState } = React;

    const NS = 'persistentMemory';
    const PANEL_ID = 'persistent-memory';
    const STATE_API = '/api/memory/state';
    const SOUL_API = '/api/memory/soul';
    const PERSONA_API = '/api/memory/persona';
    const ITEMS_API = '/api/memory/items';
    const SUMMARIES_API = '/api/memory/summaries';
    const CHAT_API = '/api/memory/chat';
    const SECRETS_API = '/api/memory/secrets';

    const en = {
      panel: 'Bot',
      title: 'Persistent Bot Memory',
      subtitle: 'Grok-bot-style persistent chat, soul, persona, long-term memory, and secure secret cards.',
      refresh: 'Refresh',
      tabChat: 'Chat',
      tabMemories: 'Memories',
      tabSoul: 'Soul',
      tabPersona: 'Persona',
      tabHistory: 'History',
      tabData: 'Data',
      chatPlaceholder: 'Message your bot… (/remember <fact>, /secret <KEY_NAME>)',
      chatSend: 'Send',
      chatClear: 'Clear chat',
      chatEmpty: 'Start a persistent conversation with your bot. Everything stays saved across sessions.',
      addSecretBtn: '+ Secret / Password',
      secretCardTitle: 'Secure Credential Input',
      secretCardHint: 'Stored encrypted/isolated in the Host credentials store. Never saved in chat history or sent back to the browser.',
      secretKey: 'Key name',
      secretLabel: 'Label (optional)',
      secretValue: 'Secret / Password',
      secretShow: 'Show',
      secretHide: 'Hide',
      secretSave: 'Save securely',
      secretDismiss: 'Dismiss',
      secretSavedBadge: 'Saved on Host',
      secretDelete: 'Delete',
      savedSecretsTitle: 'Saved secrets (values hidden)',
      noSecrets: 'No secrets saved yet.',
      secretSavedNotice: 'Secret "{label}" saved securely on the Host.',
      secretDeletedNotice: 'Secret "{key}" deleted.',
      saveAsMemory: 'Remember',
      searchPlaceholder: 'Search memories…',
      allCategories: 'All categories',
      catPreference: 'Preference',
      catFact: 'Fact',
      catContext: 'Context',
      catInstruction: 'Instruction',
      addMemory: 'Remember something',
      memoryContent: 'Memory',
      memoryCategory: 'Category',
      memoryTags: 'Tags (comma-separated)',
      memoryImportance: 'Importance (1–5)',
      memoryPinned: 'Pin to always recall first',
      saveMemory: 'Save memory',
      pin: 'Pin',
      unpin: 'Unpin',
      forget: 'Forget',
      noMemories: 'No persistent memories saved yet.',
      soulIdentity: 'Identity',
      soulVoice: 'Voice & personality',
      soulValues: 'Core values (one per line or comma-separated)',
      soulBoundaries: 'Boundaries (one per line)',
      soulMarkdown: 'Custom SOUL.md override (optional)',
      soulPreview: 'Active SOUL.md preview',
      saveSoul: 'Save soul',
      soulSaved: 'Bot soul updated.',
      personaName: 'Bot name',
      personaTone: 'Tone & style',
      personaLanguage: 'Default language',
      personaInstructions: 'Persistent instructions',
      savePersona: 'Save persona',
      promptPreview: 'System prompt context preview',
      addSummary: 'Save session summary',
      summaryTitle: 'Title',
      summaryText: 'Summary',
      saveSummary: 'Save summary',
      noSummaries: 'No session summaries recorded yet.',
      deleteSummary: 'Remove',
      exportJson: 'Export JSON',
      exportA2ui: 'Preview A2UI Card JSON',
      importJson: 'Import JSON',
      importPlaceholder: 'Paste exported memory JSON…',
      clearAll: 'Clear all memories & history',
      memorySaved: 'Memory saved.',
      memoryRemoved: 'Memory forgotten.',
      personaSaved: 'Bot persona updated.',
      summarySaved: 'Session summary saved.',
      importedOk: 'Imported {m} memory(ies) and {s} summary(ies).',
      clearedOk: 'All memories and summaries cleared.',
      actionFailed: 'Request failed.',
    };

    const pt = {
      panel: 'Bot',
      title: 'Memória Persistente do Bot',
      subtitle: 'Experiência estilo Grok bot com chat persistente, soul, persona, memória e cards seguros de secrets.',
      refresh: 'Atualizar',
      tabChat: 'Chat',
      tabMemories: 'Memórias',
      tabSoul: 'Soul',
      tabPersona: 'Persona',
      tabHistory: 'Histórico',
      tabData: 'Dados',
      chatPlaceholder: 'Converse com seu bot… (/remember <fato>, /secret <CHAVE>)',
      chatSend: 'Enviar',
      chatClear: 'Limpar chat',
      chatEmpty: 'Comece uma conversa persistente com seu bot. Tudo fica salvo entre sessões.',
      addSecretBtn: '+ Secret / Senha',
      secretCardTitle: 'Entrada Segura de Credencial',
      secretCardHint: 'Armazenado no cofre de credenciais do Host. Nunca é salvo no histórico do chat nem retornado ao navegador.',
      secretKey: 'Nome da chave',
      secretLabel: 'Rótulo (opcional)',
      secretValue: 'Secret / Senha',
      secretShow: 'Mostrar',
      secretHide: 'Ocultar',
      secretSave: 'Salvar com segurança',
      secretDismiss: 'Dispensar',
      secretSavedBadge: 'Salvo no Host',
      secretDelete: 'Remover',
      savedSecretsTitle: 'Secrets salvos (valores ocultos)',
      noSecrets: 'Nenhum secret salvo ainda.',
      secretSavedNotice: 'Secret "{label}" salvo com segurança no Host.',
      secretDeletedNotice: 'Secret "{key}" removido.',
      saveAsMemory: 'Lembrar',
      searchPlaceholder: 'Buscar memórias…',
      allCategories: 'Todas as categorias',
      catPreference: 'Preferência',
      catFact: 'Fato',
      catContext: 'Contexto',
      catInstruction: 'Instrução',
      addMemory: 'Lembrar algo novo',
      memoryContent: 'Memória',
      memoryCategory: 'Categoria',
      memoryTags: 'Tags (separadas por vírgula)',
      memoryImportance: 'Importância (1–5)',
      memoryPinned: 'Fixar para sempre lembrar primeiro',
      saveMemory: 'Salvar memória',
      pin: 'Fixar',
      unpin: 'Desafixar',
      forget: 'Esquecer',
      noMemories: 'Nenhuma memória persistente salva ainda.',
      soulIdentity: 'Identidade',
      soulVoice: 'Voz e personalidade',
      soulValues: 'Valores centrais (um por linha ou separados por vírgula)',
      soulBoundaries: 'Limites (um por linha)',
      soulMarkdown: 'SOUL.md personalizado (opcional)',
      soulPreview: 'Prévia do SOUL.md ativo',
      saveSoul: 'Salvar soul',
      soulSaved: 'Soul do bot atualizada.',
      personaName: 'Nome do bot',
      personaTone: 'Tom e estilo',
      personaLanguage: 'Idioma padrão',
      personaInstructions: 'Instruções persistentes',
      savePersona: 'Salvar persona',
      promptPreview: 'Prévia do contexto para o prompt',
      addSummary: 'Salvar resumo de sessão',
      summaryTitle: 'Título',
      summaryText: 'Resumo',
      saveSummary: 'Salvar resumo',
      noSummaries: 'Nenhum resumo de sessão registrado ainda.',
      deleteSummary: 'Remover',
      exportJson: 'Exportar JSON',
      exportA2ui: 'Gerar JSON de Card A2UI',
      importJson: 'Importar JSON',
      importPlaceholder: 'Cole o JSON exportado…',
      clearAll: 'Limpar todas as memórias e histórico',
      memorySaved: 'Memória salva.',
      memoryRemoved: 'Memória esquecida.',
      personaSaved: 'Persona do bot atualizada.',
      summarySaved: 'Resumo de sessão salvo.',
      importedOk: 'Importadas {m} memória(s) e {s} resumo(s).',
      clearedOk: 'Todas as memórias e resumos foram limpos.',
      actionFailed: 'Falha na requisição.',
    };

    const STYLES = `
.mem-page { height: 100%; overflow-y: auto; overflow-x: hidden; box-sizing: border-box; background: var(--dsw-alias-bg-base, transparent); color: var(--dsw-alias-label-primary, #1f2937); font-size: 14px; line-height: 1.5; }
.mem-inner { max-width: 980px; margin: 0 auto; padding: 0 clamp(24px, 4vw, 48px) 48px; box-sizing: border-box; display: flex; flex-direction: column; gap: 18px; }
@media (max-width: 767px) { .mem-inner { padding-inline: 20px; } }
.mem-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 16px; padding: 28px 0 6px; }
[data-platform='darwin'] .mem-head { padding-top: calc(28px + var(--dsh-frame-top-clearance, 0px)); }
.mem-brand { display: flex; align-items: center; gap: 12px; min-width: 0; }
.mem-avatar { width: 38px; height: 38px; flex: none; border-radius: 10px; display: inline-flex; align-items: center; justify-content: center; background: color-mix(in srgb, var(--dsw-alias-brand-primary, #2f8a76) 14%, var(--dsw-alias-bg-layer-2, transparent)); border: 1px solid color-mix(in srgb, var(--dsw-alias-brand-primary, #2f8a76) 30%, var(--dsw-alias-border-l2, transparent)); color: var(--dsw-alias-brand-primary, #2f8a76); }
.mem-titleRow { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.mem-title { margin: 0; font-size: 20px; line-height: 28px; font-weight: 500; letter-spacing: -0.01em; color: var(--dsw-alias-label-primary, inherit); }
.mem-sub { margin: 2px 0 0; font-size: 13px; line-height: 20px; color: var(--dsw-alias-label-secondary, #64748b); }
.mem-statusDot { width: 7px; height: 7px; border-radius: 999px; background: var(--dsw-alias-state-success-primary, #3fb950); display: inline-block; }
.mem-tabs { display: inline-flex; flex-wrap: wrap; gap: 3px; padding: 3px; border-radius: 10px; border: 1px solid var(--dsw-alias-border-l1, rgba(127,127,127,.22)); background: var(--dsw-alias-bg-layer-2, rgba(127,127,127,.08)); align-self: flex-start; }
.mem-tab { display: inline-flex; align-items: center; justify-content: center; height: 30px; padding: 0 12px; border: 1px solid transparent; border-radius: 7px; background: transparent; color: var(--dsw-alias-label-secondary, inherit); font: inherit; font-size: 13px; line-height: 20px; font-weight: 400; cursor: pointer; transition: background 140ms ease, color 140ms ease, border-color 140ms ease, box-shadow 140ms ease; }
.mem-tab:hover { color: var(--dsw-alias-label-primary, inherit); background: color-mix(in srgb, var(--dsw-alias-bg-layer-1, #fff) 45%, transparent); }
.mem-tab:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary, #4b6b8c); outline-offset: 2px; }
.mem-tabActive { background: var(--dsw-alias-bg-layer-1, rgba(255,255,255,.1)); border-color: var(--dsw-alias-border-l2, rgba(127,127,127,.28)); color: var(--dsw-alias-label-primary, inherit); font-weight: 500; box-shadow: 0 1px 2px rgba(0,0,0,.12); }
.mem-btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 32px; padding: 0 12px; border: 1px solid var(--dsw-alias-border-l2, rgba(127,127,127,.32)); border-radius: 8px; background: var(--dsw-alias-bg-layer-1, transparent); color: var(--dsw-alias-label-primary, inherit); font: inherit; font-size: 13px; line-height: 20px; font-weight: 400; cursor: pointer; transition: background 140ms ease, border-color 140ms ease, transform 80ms ease; }
.mem-btn:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-2, rgba(127,127,127,.1)); border-color: color-mix(in srgb, var(--dsw-alias-label-secondary, #888) 45%, transparent); }
.mem-btn:active:not(:disabled) { transform: translateY(0.5px); background: var(--dsw-alias-bg-layer-2, rgba(127,127,127,.16)); }
.mem-btn:disabled { opacity: 0.5; cursor: default; }
.mem-btn:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary, #4b6b8c); outline-offset: 2px; }
@media (pointer: coarse) { .mem-btn, .mem-tab { min-height: 40px; height: auto; padding-block: 8px; } }
.mem-btnPrimary { background: var(--dsw-alias-brand-primary, #2f8a76); border-color: var(--dsw-alias-brand-primary, #2f8a76); color: #fff; font-weight: 500; box-shadow: 0 1px 2px rgba(0,0,0,.16); }
.mem-btnPrimary:hover:not(:disabled) { filter: brightness(1.07); background: var(--dsw-alias-brand-primary, #2f8a76); border-color: var(--dsw-alias-brand-primary, #2f8a76); }
.mem-btnDanger { color: var(--dsw-alias-state-error-primary, #c24141); }
.mem-btnDanger:hover:not(:disabled) { background: color-mix(in srgb, var(--dsw-alias-state-error-primary, #c24141) 12%, transparent); border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary, #c24141) 40%, transparent); }
.mem-card { border: 1px solid var(--dsw-alias-border-l2, rgba(127,127,127,.26)); border-radius: 12px; background: var(--dsw-alias-bg-layer-1, transparent); padding: 16px 18px; display: flex; flex-direction: column; gap: 12px; box-shadow: 0 1px 2px rgba(0,0,0,.06); transition: border-color 150ms ease, box-shadow 150ms ease; }
.mem-card:hover { border-color: color-mix(in srgb, var(--dsw-alias-brand-primary, #2f8a76) 28%, var(--dsw-alias-border-l2, rgba(127,127,127,.28))); }
.mem-cardPinned { border-left: 3px solid var(--dsw-alias-state-success-primary, #3fb950); }
.mem-card > strong { font-weight: 500; font-size: 14px; line-height: 20px; }
.mem-row { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
.mem-col { display: flex; flex-direction: column; gap: 12px; }
.mem-field { display: flex; flex-direction: column; gap: 5px; }
.mem-label { font-size: 12px; line-height: 16px; font-weight: 500; color: var(--dsw-alias-label-secondary, inherit); }
.mem-input { box-sizing: border-box; border: 1px solid var(--dsw-alias-border-l2, rgba(127,127,127,.32)); background: var(--dsw-alias-bg-base, transparent); color: var(--dsw-alias-label-primary, inherit); border-radius: 8px; padding: 8px 11px; font: inherit; font-size: 13px; line-height: 20px; transition: border-color 140ms ease, box-shadow 140ms ease; }
.mem-input:focus { border-color: var(--dsw-alias-brand-primary, #2f8a76); }
.mem-input:focus-visible { outline: 2px solid color-mix(in srgb, var(--dsw-alias-brand-primary, #2f8a76) 55%, transparent); outline-offset: 1px; }
.mem-textarea { min-height: 90px; resize: vertical; }
.mem-mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; line-height: 18px; }
.mem-badge { display: inline-flex; align-items: center; gap: 5px; height: 22px; padding: 0 9px; border-radius: 999px; font-size: 11px; line-height: 16px; font-weight: 500; border: 1px solid var(--dsw-alias-border-l1, rgba(127,127,127,.28)); background: var(--dsw-alias-bg-layer-2, rgba(127,127,127,.08)); color: var(--dsw-alias-label-secondary, inherit); }
.mem-badgePin { color: var(--dsw-alias-state-success-primary, #1f6f5e); border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary, #2f8a76) 35%, transparent); background: color-mix(in srgb, var(--dsw-alias-state-success-primary, #2f8a76) 12%, transparent); }
.mem-badgeWarn { color: var(--dsw-alias-state-warn-primary, #d29922); border-color: color-mix(in srgb, var(--dsw-alias-state-warn-primary, #d97706) 35%, transparent); background: color-mix(in srgb, var(--dsw-alias-state-warn-primary, #d97706) 12%, transparent); }
.mem-banner { margin: 0; padding: 10px 14px; border-radius: 10px; font-size: 13px; line-height: 20px; border: 1px solid var(--dsw-alias-border-l2, rgba(127,127,127,.3)); }
.mem-bannerOk { color: var(--dsw-alias-state-success-primary, #1f6f5e); border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary, #2f8a76) 38%, transparent); background: color-mix(in srgb, var(--dsw-alias-state-success-primary, #2f8a76) 10%, transparent); }
.mem-bannerErr { color: var(--dsw-alias-state-error-primary, #c24141); border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary, #c24141) 38%, transparent); background: color-mix(in srgb, var(--dsw-alias-state-error-primary, #c24141) 10%, transparent); }
.mem-pre { margin: 0; padding: 14px; border-radius: 10px; border: 1px solid var(--dsw-alias-border-l1, rgba(127,127,127,.22)); background: var(--dsw-alias-bg-base, rgba(127,127,127,.08)); color: var(--dsw-alias-label-primary, inherit); font: 12px/1.55 ui-monospace, SFMono-Regular, Menlo, monospace; overflow: auto; max-height: 360px; white-space: pre-wrap; }
.mem-chatHeader { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 10px; padding: 10px 14px; border: 1px solid var(--dsw-alias-border-l1, rgba(127,127,127,.2)); border-radius: 10px; background: var(--dsw-alias-bg-layer-1, transparent); }
.mem-chatBox { display: flex; flex-direction: column; gap: 10px; min-height: 260px; max-height: 460px; overflow-y: auto; padding: 16px; border: 1px solid var(--dsw-alias-border-l2, rgba(127,127,127,.24)); border-radius: 12px; background: var(--dsw-alias-bg-layer-1, rgba(127,127,127,.03)); }
.mem-bubble { max-width: 82%; padding: 10px 14px; border-radius: 14px; display: flex; flex-direction: column; gap: 6px; font-size: 13px; line-height: 20px; white-space: pre-wrap; word-break: break-word; }
.mem-bubbleUser { align-self: flex-end; border-bottom-right-radius: 4px; background: color-mix(in srgb, var(--dsw-alias-brand-primary, #2f8a76) 16%, var(--dsw-alias-bg-layer-2, transparent)); border: 1px solid color-mix(in srgb, var(--dsw-alias-brand-primary, #2f8a76) 36%, transparent); color: var(--dsw-alias-label-primary, inherit); }
.mem-bubbleBot { align-self: flex-start; border-bottom-left-radius: 4px; background: var(--dsw-alias-bg-layer-2, rgba(127,127,127,.1)); border: 1px solid var(--dsw-alias-border-l1, rgba(127,127,127,.24)); color: var(--dsw-alias-label-primary, inherit); }
.mem-bubbleSys { align-self: center; font-size: 12px; line-height: 18px; border-radius: 999px; padding: 5px 12px; color: var(--dsw-alias-state-success-primary, #1f6f5e); background: color-mix(in srgb, var(--dsw-alias-state-success-primary, #2f8a76) 10%, transparent); border: 1px dashed color-mix(in srgb, var(--dsw-alias-state-success-primary, #2f8a76) 38%, transparent); }
.mem-bubbleMeta { display: flex; justify-content: space-between; align-items: center; gap: 10px; font-size: 11px; line-height: 16px; color: var(--dsw-alias-label-secondary, inherit); }
.mem-secretCard { border: 1px solid color-mix(in srgb, var(--dsw-alias-state-warn-primary, #d97706) 40%, transparent); border-left: 3px solid var(--dsw-alias-state-warn-primary, #d97706); background: color-mix(in srgb, var(--dsw-alias-state-warn-primary, #d97706) 7%, var(--dsw-alias-bg-layer-1, transparent)); border-radius: 12px; padding: 16px 18px; display: flex; flex-direction: column; gap: 10px; box-shadow: 0 2px 8px rgba(0,0,0,.08); }
.mem-secretCard strong { font-weight: 500; font-size: 14px; line-height: 20px; }
.mem-composerWrap { display: flex; flex-direction: column; gap: 8px; }
.mem-composer { display: flex; gap: 8px; align-items: center; padding: 6px; border-radius: 12px; border: 1px solid var(--dsw-alias-border-l2, rgba(127,127,127,.3)); background: var(--dsw-alias-bg-layer-1, transparent); }
.mem-composerInput { flex: 1; border: none; background: transparent; color: var(--dsw-alias-label-primary, inherit); padding: 7px 10px; font: inherit; font-size: 13px; line-height: 20px; outline: none; }
.mem-chipRow { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.mem-chip { height: 24px; padding: 0 9px; border-radius: 999px; border: 1px solid var(--dsw-alias-border-l1, rgba(127,127,127,.26)); background: var(--dsw-alias-bg-layer-2, rgba(127,127,127,.08)); color: var(--dsw-alias-label-secondary, inherit); font: inherit; font-size: 11px; line-height: 16px; cursor: pointer; transition: color 120ms ease, border-color 120ms ease; }
.mem-chip:hover { color: var(--dsw-alias-label-primary, inherit); border-color: color-mix(in srgb, var(--dsw-alias-brand-primary, #2f8a76) 40%, transparent); }
.mem-splitGrid { display: grid; grid-template-columns: 1fr; gap: 14px; }
@media (min-width: 820px) { .mem-splitGrid { grid-template-columns: 1.35fr 0.95fr; align-items: start; } }
.mem-emptyState { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; padding: 36px 20px; text-align: center; color: var(--dsw-alias-label-secondary, inherit); }
`;

    function fmt(template, vars) {
      return String(template).replace(/\{(\w+)\}/g, (_m, k) => (vars && vars[k] !== undefined ? String(vars[k]) : ''));
    }

    let activeBotLabel = '';

    function PanelIcon({ size }) {
      const dim = size || 16;
      return h('svg', {
        width: dim,
        height: dim,
        viewBox: '0 0 24 24',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.8,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': true,
        focusable: false,
        style: { display: 'block', flex: 'none' },
      },
      h('line', { x1: 12, y1: 3, x2: 12, y2: 6 }),
      h('circle', { cx: 12, cy: 2.5, r: 1, fill: 'currentColor', stroke: 'none' }),
      h('rect', { x: 4, y: 6.5, width: 16, height: 13, rx: 4 }),
      h('circle', { cx: 9, cy: 12.5, r: 1.25, fill: 'currentColor', stroke: 'none' }),
      h('circle', { cx: 15, cy: 12.5, r: 1.25, fill: 'currentColor', stroke: 'none' }),
      h('path', { d: 'M9 16c1 .8 2 1.1 3 1.1s2-.3 3-1.1' }));
    }

    function LockGlyph({ size }) {
      const dim = size || 14;
      return h('svg', {
        width: dim,
        height: dim,
        viewBox: '0 0 24 24',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.8,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': true,
        focusable: false,
        style: { display: 'block', flex: 'none' },
      },
      h('rect', { x: 4, y: 11, width: 16, height: 10, rx: 2 }),
      h('path', { d: 'M8 11V7a4 4 0 0 1 8 0v4' }));
    }

    function SecretInputCard({ t, initialKey, initialLabel, reason, onSave, onDismiss }) {
      const [keyName, setKeyName] = useState(initialKey || '');
      const [label, setLabel] = useState(initialLabel || '');
      const [value, setValue] = useState('');
      const [reveal, setReveal] = useState(false);

      function submit(e) {
        if (e && e.preventDefault) e.preventDefault();
        if (!keyName.trim() || !value.trim()) return;
        void onSave({ key: keyName.trim(), label: label.trim() || keyName.trim(), value });
        setValue('');
      }

      return h('form', { className: 'mem-secretCard', onSubmit: submit },
        h('div', { className: 'mem-row', style: { justifyContent: 'space-between' } },
          h('div', { className: 'mem-row', style: { gap: 8 } },
            h(LockGlyph, { size: 15 }),
            h('strong', null, t('secretCardTitle'))),
          h('span', { className: 'mem-badge mem-badgeWarn' }, initialKey || 'SECRET')),
        reason ? h('p', { className: 'mem-sub', style: { margin: 0 } }, reason) : null,
        h('p', { className: 'mem-sub', style: { margin: 0, fontSize: 12 } }, t('secretCardHint')),
        h('div', { className: 'mem-row' },
          h('label', { className: 'mem-field', style: { flex: '1 1 180px' } },
            h('span', { className: 'mem-label' }, t('secretKey')),
            h('input', {
              className: 'mem-input mem-mono',
              value: keyName,
              readOnly: Boolean(initialKey),
              placeholder: 'OPENAI_API_KEY',
              onChange: (e) => setKeyName(e.target.value),
            })),
          h('label', { className: 'mem-field', style: { flex: '1 1 180px' } },
            h('span', { className: 'mem-label' }, t('secretLabel')),
            h('input', {
              className: 'mem-input',
              value: label,
              placeholder: 'OpenAI Key',
              onChange: (e) => setLabel(e.target.value),
            }))),
        h('label', { className: 'mem-field' },
          h('span', { className: 'mem-label' }, t('secretValue')),
          h('div', { className: 'mem-row' },
            h('input', {
              className: 'mem-input mem-mono',
              style: { flex: 1 },
              type: reveal ? 'text' : 'password',
              autoComplete: 'new-password',
              value,
              onChange: (e) => setValue(e.target.value),
            }),
            h('button', {
              type: 'button',
              className: 'mem-btn',
              onClick: () => setReveal((r) => !r),
            }, reveal ? t('secretHide') : t('secretShow')))),
        h('div', { className: 'mem-row' },
          h('button', {
            type: 'submit',
            className: 'mem-btn mem-btnPrimary',
            disabled: !keyName.trim() || !value.trim(),
          }, t('secretSave')),
          onDismiss
            ? h('button', { type: 'button', className: 'mem-btn', onClick: () => onDismiss(initialKey) }, t('secretDismiss'))
            : null));
    }

    function Panel({ locale }) {
      const t = locale && typeof locale.bind === 'function' ? locale.bind(NS) : (k) => en[k] || k;
      const [tab, setTab] = useState('chat');
      const [search, setSearch] = useState('');
      const [categoryFilter, setCategoryFilter] = useState('');
      const [messages, setMessages] = useState([]);
      const [chatDraft, setChatDraft] = useState('');
      const [secrets, setSecrets] = useState([]);
      const [pendingSecrets, setPendingSecrets] = useState([]);
      const [showSecretComposer, setShowSecretComposer] = useState(false);
      const [memories, setMemories] = useState([]);
      const [summaries, setSummaries] = useState([]);
      const [promptContext, setPromptContext] = useState('');
      const [persona, setPersona] = useState({ name: '', tone: '', language: 'pt-BR', instructions: '' });
      const [soul, setSoul] = useState({ identity: '', voice: '', values: [], boundaries: [], markdown: '' });
      const [soulMarkdown, setSoulMarkdown] = useState('');
      const [soulValuesText, setSoulValuesText] = useState('');
      const [soulBoundariesText, setSoulBoundariesText] = useState('');
      const [notice, setNotice] = useState(null);
      const [error, setError] = useState(null);

      // New memory form
      const [memContent, setMemContent] = useState('');
      const [memCat, setMemCat] = useState('preference');
      const [memTags, setMemTags] = useState('');
      const [memImp, setMemImp] = useState(3);
      const [memPin, setMemPin] = useState(false);

      // New summary form
      const [sumTitle, setSumTitle] = useState('');
      const [sumText, setSumText] = useState('');

      // Data tab
      const [dataPreview, setDataPreview] = useState('');
      const [importText, setImportText] = useState('');

      async function loadState(q = search, cat = categoryFilter) {
        setError(null);
        try {
          const params = new URLSearchParams();
          if (q.trim()) params.set('q', q.trim());
          if (cat) params.set('category', cat);
          const url = params.toString() ? `${STATE_API}?${params}` : STATE_API;
          const res = await fetch(url, { cache: 'no-store' });
          const data = await res.json();
          if (!res.ok || !data.ok) throw new Error(data.error?.message || t('actionFailed'));
          setMemories(Array.isArray(data.memories) ? data.memories : []);
          setSummaries(Array.isArray(data.summaries) ? data.summaries : []);
          setPromptContext(data.promptContext || '');
          if (data.persona) {
            setPersona(data.persona);
            if (typeof data.persona.name === 'string' && data.persona.name.trim() !== '') {
              activeBotLabel = data.persona.name.trim();
            }
          }
          if (data.soul) {
            setSoul(data.soul);
            setSoulValuesText(Array.isArray(data.soul.values) ? data.soul.values.join('\n') : '');
            setSoulBoundariesText(Array.isArray(data.soul.boundaries) ? data.soul.boundaries.join('\n') : '');
          }
          if (typeof data.soulMarkdown === 'string') setSoulMarkdown(data.soulMarkdown);
        } catch (err) {
          setError(err instanceof Error ? err.message : t('actionFailed'));
        }
      }

      async function loadChat() {
        try {
          const res = await fetch(CHAT_API, { cache: 'no-store' });
          const data = await res.json();
          if (res.ok && data.ok) {
            setMessages(Array.isArray(data.messages) ? data.messages : []);
            setPendingSecrets(Array.isArray(data.pendingSecrets) ? data.pendingSecrets : []);
          }
        } catch {
          // Non-fatal.
        }
      }

      async function loadSecrets() {
        try {
          const res = await fetch(SECRETS_API, { cache: 'no-store' });
          const data = await res.json();
          if (res.ok && data.ok) {
            setSecrets(Array.isArray(data.secrets) ? data.secrets : []);
            setPendingSecrets(Array.isArray(data.pending) ? data.pending : []);
          }
        } catch {
          // Non-fatal.
        }
      }

      useEffect(() => {
        void loadState('', '');
        void loadChat();
        void loadSecrets();
      }, []);

      async function saveMemory(e) {
        if (e && e.preventDefault) e.preventDefault();
        setError(null);
        setNotice(null);
        try {
          const res = await fetch(ITEMS_API, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              action: 'save',
              content: memContent,
              category: memCat,
              tags: memTags,
              importance: Number(memImp),
              pinned: memPin,
            }),
          });
          const data = await res.json();
          if (!res.ok || !data.ok) throw new Error(data.error?.message || t('actionFailed'));
          setMemContent('');
          setMemTags('');
          setMemPin(false);
          setNotice(t('memorySaved'));
          await loadState();
        } catch (err) {
          setError(err instanceof Error ? err.message : t('actionFailed'));
        }
      }

      async function togglePin(memory) {
        setError(null);
        try {
          const res = await fetch(ITEMS_API, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ action: 'pin', id: memory.id, pinned: !memory.pinned }),
          });
          const data = await res.json();
          if (!res.ok || !data.ok) throw new Error(data.error?.message || t('actionFailed'));
          await loadState();
        } catch (err) {
          setError(err instanceof Error ? err.message : t('actionFailed'));
        }
      }

      async function forgetMemory(id) {
        setError(null);
        setNotice(null);
        try {
          const res = await fetch(ITEMS_API, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ action: 'delete', id }),
          });
          const data = await res.json();
          if (!res.ok || !data.ok) throw new Error(data.error?.message || t('actionFailed'));
          setNotice(t('memoryRemoved'));
          await loadState();
        } catch (err) {
          setError(err instanceof Error ? err.message : t('actionFailed'));
        }
      }

      async function savePersona(e) {
        if (e && e.preventDefault) e.preventDefault();
        setError(null);
        setNotice(null);
        try {
          const res = await fetch(PERSONA_API, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(persona),
          });
          const data = await res.json();
          if (!res.ok || !data.ok) throw new Error(data.error?.message || t('actionFailed'));
          setPromptContext(data.promptContext || '');
          setNotice(t('personaSaved'));
        } catch (err) {
          setError(err instanceof Error ? err.message : t('actionFailed'));
        }
      }

      async function saveSummary(e) {
        if (e && e.preventDefault) e.preventDefault();
        setError(null);
        setNotice(null);
        try {
          const res = await fetch(SUMMARIES_API, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ action: 'save', title: sumTitle, summary: sumText }),
          });
          const data = await res.json();
          if (!res.ok || !data.ok) throw new Error(data.error?.message || t('actionFailed'));
          setSumTitle('');
          setSumText('');
          setNotice(t('summarySaved'));
          await loadState();
        } catch (err) {
          setError(err instanceof Error ? err.message : t('actionFailed'));
        }
      }

      async function deleteSummary(id) {
        setError(null);
        try {
          const res = await fetch(SUMMARIES_API, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ action: 'delete', id }),
          });
          const data = await res.json();
          if (!res.ok || !data.ok) throw new Error(data.error?.message || t('actionFailed'));
          await loadState();
        } catch (err) {
          setError(err instanceof Error ? err.message : t('actionFailed'));
        }
      }

      async function loadExport(format) {
        setError(null);
        try {
          const res = await fetch(`${STATE_API}?format=${encodeURIComponent(format)}`, { cache: 'no-store' });
          const data = await res.json();
          if (!res.ok || !data.ok) throw new Error(data.error?.message || t('actionFailed'));
          setDataPreview(JSON.stringify(format === 'a2ui' ? data.messages : data.data, null, 2));
        } catch (err) {
          setError(err instanceof Error ? err.message : t('actionFailed'));
        }
      }

      async function importData() {
        setError(null);
        setNotice(null);
        let parsed;
        try {
          parsed = JSON.parse(importText);
        } catch {
          setError('Import payload must be valid JSON.');
          return;
        }
        try {
          const res = await fetch(ITEMS_API, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ action: 'import', data: parsed }),
          });
          const data = await res.json();
          if (!res.ok || !data.ok) throw new Error(data.error?.message || t('actionFailed'));
          setImportText('');
          setNotice(fmt(t('importedOk'), { m: data.importedMemories || 0, s: data.importedSummaries || 0 }));
          await loadState();
        } catch (err) {
          setError(err instanceof Error ? err.message : t('actionFailed'));
        }
      }

      async function clearAll() {
        setError(null);
        setNotice(null);
        try {
          const res = await fetch(ITEMS_API, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ action: 'clear' }),
          });
          const data = await res.json();
          if (!res.ok || !data.ok) throw new Error(t('actionFailed'));
          setNotice(t('clearedOk'));
          await loadState();
        } catch (err) {
          setError(err instanceof Error ? err.message : t('actionFailed'));
        }
      }

      async function saveSoul(e) {
        if (e && e.preventDefault) e.preventDefault();
        setError(null);
        setNotice(null);
        try {
          const res = await fetch(SOUL_API, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              identity: soul.identity || '',
              voice: soul.voice || '',
              values: soulValuesText.split(/\r?\n|,/).map((s) => s.trim()).filter(Boolean),
              boundaries: soulBoundariesText.split(/\r?\n/).map((s) => s.trim()).filter(Boolean),
              markdown: soul.markdown || '',
            }),
          });
          const data = await res.json();
          if (!res.ok || !data.ok) throw new Error(data.error?.message || t('actionFailed'));
          if (data.soul) setSoul(data.soul);
          if (typeof data.soulMarkdown === 'string') setSoulMarkdown(data.soulMarkdown);
          if (typeof data.promptContext === 'string') setPromptContext(data.promptContext);
          setNotice(t('soulSaved'));
        } catch (err) {
          setError(err instanceof Error ? err.message : t('actionFailed'));
        }
      }

      async function sendChat(e) {
        if (e && e.preventDefault) e.preventDefault();
        const text = chatDraft.trim();
        if (!text) return;
        setError(null);
        setNotice(null);
        setChatDraft('');
        try {
          const res = await fetch(CHAT_API, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ text }),
          });
          const data = await res.json();
          if (!res.ok || !data.ok) throw new Error(data.error?.message || t('actionFailed'));
          setMessages(Array.isArray(data.messages) ? data.messages : []);
          setPendingSecrets(Array.isArray(data.pendingSecrets) ? data.pendingSecrets : []);
          if (/^\/remember\s+/i.test(text)) await loadState();
        } catch (err) {
          setError(err instanceof Error ? err.message : t('actionFailed'));
        }
      }

      async function clearChat() {
        setError(null);
        try {
          const res = await fetch(CHAT_API, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ action: 'clear' }),
          });
          const data = await res.json();
          if (!res.ok || !data.ok) throw new Error(data.error?.message || t('actionFailed'));
          setMessages([]);
        } catch (err) {
          setError(err instanceof Error ? err.message : t('actionFailed'));
        }
      }

      async function quickRemember(text) {
        setError(null);
        setNotice(null);
        try {
          const res = await fetch(ITEMS_API, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ action: 'save', content: text, category: 'fact', importance: 4 }),
          });
          const data = await res.json();
          if (!res.ok || !data.ok) throw new Error(data.error?.message || t('actionFailed'));
          setNotice(t('memorySaved'));
          await loadState();
        } catch (err) {
          setError(err instanceof Error ? err.message : t('actionFailed'));
        }
      }

      async function saveSecret({ key, label, value }) {
        setError(null);
        setNotice(null);
        try {
          const res = await fetch(SECRETS_API, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ action: 'save', key, label, value }),
          });
          const data = await res.json();
          if (!res.ok || !data.ok) throw new Error(data.error?.message || t('actionFailed'));
          setSecrets(Array.isArray(data.secrets) ? data.secrets : []);
          setPendingSecrets(Array.isArray(data.pending) ? data.pending : []);
          setShowSecretComposer(false);
          setNotice(fmt(t('secretSavedNotice'), { label: data.secret?.label || key }));
          await loadChat();
        } catch (err) {
          setError(err instanceof Error ? err.message : t('actionFailed'));
        }
      }

      async function dismissSecret(key) {
        if (!key) {
          setShowSecretComposer(false);
          return;
        }
        setError(null);
        try {
          const res = await fetch(SECRETS_API, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ action: 'dismiss', key }),
          });
          const data = await res.json();
          if (res.ok && data.ok) setPendingSecrets(Array.isArray(data.pending) ? data.pending : []);
        } catch {
          // Non-fatal.
        }
      }

      async function deleteSecret(key) {
        setError(null);
        setNotice(null);
        try {
          const res = await fetch(SECRETS_API, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ action: 'delete', key }),
          });
          const data = await res.json();
          if (!res.ok || !data.ok) throw new Error(data.error?.message || t('actionFailed'));
          setSecrets(Array.isArray(data.secrets) ? data.secrets : []);
          setNotice(fmt(t('secretDeletedNotice'), { key }));
        } catch (err) {
          setError(err instanceof Error ? err.message : t('actionFailed'));
        }
      }

      const tabs = [
        { id: 'chat', label: t('tabChat') },
        { id: 'memories', label: `${t('tabMemories')} (${memories.length})` },
        { id: 'soul', label: t('tabSoul') },
        { id: 'persona', label: t('tabPersona') },
        { id: 'history', label: `${t('tabHistory')} (${summaries.length})` },
        { id: 'data', label: t('tabData') },
      ];

      let content = null;
      if (tab === 'chat') {
        content = h('div', { className: 'mem-col' },
          h('div', { className: 'mem-chatHeader' },
            h('div', { className: 'mem-row', style: { gap: 8 } },
              h('span', { className: 'mem-statusDot' }),
              h('strong', { style: { fontWeight: 500, fontSize: 13 } }, persona.name || 'Bot'),
              soul.identity ? h('span', { className: 'mem-sub', style: { margin: 0 } }, `— ${soul.identity}`) : null),
            h('div', { className: 'mem-row' },
              h('button', {
                type: 'button',
                className: 'mem-btn',
                onClick: () => setShowSecretComposer((v) => !v),
              }, t('addSecretBtn')),
              messages.length > 0
                ? h('button', { type: 'button', className: 'mem-btn', onClick: () => { void clearChat(); } }, t('chatClear'))
                : null)),
          showSecretComposer
            ? h(SecretInputCard, {
              t,
              initialKey: '',
              initialLabel: '',
              reason: '',
              onSave: saveSecret,
              onDismiss: () => setShowSecretComposer(false),
            })
            : null,
          pendingSecrets.map((req) => h(SecretInputCard, {
            key: `req-${req.key}`,
            t,
            initialKey: req.key,
            initialLabel: req.label,
            reason: req.reason,
            onSave: saveSecret,
            onDismiss: dismissSecret,
          })),
          h('div', { className: 'mem-chatBox' },
            messages.length === 0
              ? h('div', { className: 'mem-emptyState' },
                h(PanelIcon, { size: 28 }),
                h('p', { className: 'mem-sub', style: { margin: 0 } }, t('chatEmpty')))
              : messages.map((msg) => {
                const cls = msg.role === 'user'
                  ? 'mem-bubble mem-bubbleUser'
                  : (msg.role === 'system' ? 'mem-bubble mem-bubbleSys' : 'mem-bubble mem-bubbleBot');
                return h('div', { key: msg.id, className: cls },
                  h('span', null, msg.text),
                  msg.role !== 'system'
                    ? h('div', { className: 'mem-bubbleMeta' },
                      h('span', null, msg.role === 'user' ? 'You' : (persona.name || 'Bot')),
                      msg.kind === 'text'
                        ? h('button', {
                          type: 'button',
                          className: 'mem-btn',
                          style: { height: 22, padding: '0 8px', fontSize: 11 },
                          onClick: () => { void quickRemember(msg.text); },
                        }, t('saveAsMemory'))
                        : null)
                    : null);
              })),
          h('div', { className: 'mem-composerWrap' },
            h('div', { className: 'mem-chipRow' },
              h('button', {
                type: 'button',
                className: 'mem-chip',
                onClick: () => setChatDraft('/remember '),
              }, '/remember'),
              h('button', {
                type: 'button',
                className: 'mem-chip',
                onClick: () => setChatDraft('/secret OPENAI_API_KEY'),
              }, '/secret'),
              h('button', {
                type: 'button',
                className: 'mem-chip',
                onClick: () => setChatDraft('/clear'),
              }, '/clear')),
            h('form', { className: 'mem-composer', onSubmit: sendChat },
              h('input', {
                className: 'mem-composerInput',
                placeholder: t('chatPlaceholder'),
                value: chatDraft,
                onChange: (e) => setChatDraft(e.target.value),
              }),
              h('button', {
                type: 'submit',
                className: 'mem-btn mem-btnPrimary',
                disabled: !chatDraft.trim(),
              }, t('chatSend')))),
          h('div', { className: 'mem-card' },
            h('strong', null, t('savedSecretsTitle')),
            secrets.length === 0
              ? h('p', { className: 'mem-sub', style: { margin: 0 } }, t('noSecrets'))
              : secrets.map((s) => h('div', { key: s.key, className: 'mem-row', style: { justifyContent: 'space-between' } },
                h('div', { className: 'mem-row' },
                  h('span', { className: 'mem-badge mem-badgePin' }, t('secretSavedBadge')),
                  h('strong', { className: 'mem-mono' }, s.key),
                  s.label !== s.key ? h('span', { className: 'mem-sub', style: { margin: 0 } }, s.label) : null),
                h('button', {
                  type: 'button',
                  className: 'mem-btn mem-btnDanger',
                  onClick: () => { void deleteSecret(s.key); },
                }, t('secretDelete'))))));
      } else if (tab === 'memories') {
        content = h('div', { className: 'mem-col' },
          h('form', { className: 'mem-card', onSubmit: saveMemory },
            h('strong', null, t('addMemory')),
            h('label', { className: 'mem-field' },
              h('span', { className: 'mem-label' }, t('memoryContent')),
              h('textarea', {
                className: 'mem-input mem-textarea',
                value: memContent,
                onChange: (e) => setMemContent(e.target.value),
              })),
            h('div', { className: 'mem-row' },
              h('label', { className: 'mem-field', style: { flex: '1 1 160px' } },
                h('span', { className: 'mem-label' }, t('memoryCategory')),
                h('select', { className: 'mem-input', value: memCat, onChange: (e) => setMemCat(e.target.value) },
                  h('option', { value: 'preference' }, t('catPreference')),
                  h('option', { value: 'fact' }, t('catFact')),
                  h('option', { value: 'context' }, t('catContext')),
                  h('option', { value: 'instruction' }, t('catInstruction')))),
              h('label', { className: 'mem-field', style: { flex: '2 1 200px' } },
                h('span', { className: 'mem-label' }, t('memoryTags')),
                h('input', { className: 'mem-input', value: memTags, onChange: (e) => setMemTags(e.target.value) })),
              h('label', { className: 'mem-field', style: { flex: '0 0 120px' } },
                h('span', { className: 'mem-label' }, t('memoryImportance')),
                h('input', { className: 'mem-input', type: 'number', min: 1, max: 5, value: memImp, onChange: (e) => setMemImp(e.target.value) }))),
            h('div', { className: 'mem-row', style: { justifyContent: 'space-between' } },
              h('label', { className: 'mem-row', style: { cursor: 'pointer' } },
                h('input', { type: 'checkbox', checked: memPin, onChange: (e) => setMemPin(e.target.checked) }),
                h('span', null, t('memoryPinned'))),
              h('button', { type: 'submit', className: 'mem-btn mem-btnPrimary' }, t('saveMemory')))),
          h('div', { className: 'mem-row' },
            h('input', {
              className: 'mem-input',
              style: { flex: '1 1 220px' },
              placeholder: t('searchPlaceholder'),
              value: search,
              onChange: (e) => {
                setSearch(e.target.value);
                void loadState(e.target.value, categoryFilter);
              },
            }),
            h('select', {
              className: 'mem-input',
              value: categoryFilter,
              onChange: (e) => {
                setCategoryFilter(e.target.value);
                void loadState(search, e.target.value);
              },
            },
            h('option', { value: '' }, t('allCategories')),
            h('option', { value: 'preference' }, t('catPreference')),
            h('option', { value: 'fact' }, t('catFact')),
            h('option', { value: 'context' }, t('catContext')),
            h('option', { value: 'instruction' }, t('catInstruction')))),
          memories.length === 0
            ? h('div', { className: 'mem-card' }, t('noMemories'))
            : memories.map((m) => h('div', { key: m.id, className: 'mem-card' + (m.pinned ? ' mem-cardPinned' : '') },
              h('div', { className: 'mem-row', style: { justifyContent: 'space-between' } },
                h('div', { className: 'mem-row' },
                  m.pinned ? h('span', { className: 'mem-badge mem-badgePin' }, 'PIN') : null,
                  h('span', { className: 'mem-badge' }, m.category),
                  h('span', { className: 'mem-badge' }, `★ ${m.importance}/5`),
                  (m.tags || []).map((tag) => h('span', { key: tag, className: 'mem-badge' }, `#${tag}`))),
                h('div', { className: 'mem-row' },
                  h('button', { type: 'button', className: 'mem-btn', onClick: () => { void togglePin(m); } },
                    m.pinned ? t('unpin') : t('pin')),
                  h('button', { type: 'button', className: 'mem-btn mem-btnDanger', onClick: () => { void forgetMemory(m.id); } },
                    t('forget')))),
              h('p', { style: { margin: 0 } }, m.content))));
      } else if (tab === 'soul') {
        content = h('div', { className: 'mem-splitGrid' },
          h('form', { className: 'mem-card', onSubmit: saveSoul },
            h('label', { className: 'mem-field' },
              h('span', { className: 'mem-label' }, t('soulIdentity')),
              h('input', {
                className: 'mem-input',
                value: soul.identity || '',
                onChange: (e) => setSoul({ ...soul, identity: e.target.value }),
              })),
            h('label', { className: 'mem-field' },
              h('span', { className: 'mem-label' }, t('soulVoice')),
              h('input', {
                className: 'mem-input',
                value: soul.voice || '',
                onChange: (e) => setSoul({ ...soul, voice: e.target.value }),
              })),
            h('div', { className: 'mem-row' },
              h('label', { className: 'mem-field', style: { flex: '1 1 220px' } },
                h('span', { className: 'mem-label' }, t('soulValues')),
                h('textarea', {
                  className: 'mem-input mem-textarea',
                  value: soulValuesText,
                  onChange: (e) => setSoulValuesText(e.target.value),
                })),
              h('label', { className: 'mem-field', style: { flex: '1 1 220px' } },
                h('span', { className: 'mem-label' }, t('soulBoundaries')),
                h('textarea', {
                  className: 'mem-input mem-textarea',
                  value: soulBoundariesText,
                  onChange: (e) => setSoulBoundariesText(e.target.value),
                }))),
            h('label', { className: 'mem-field' },
              h('span', { className: 'mem-label' }, t('soulMarkdown')),
              h('textarea', {
                className: 'mem-input mem-textarea mem-mono',
                value: soul.markdown || '',
                onChange: (e) => setSoul({ ...soul, markdown: e.target.value }),
              })),
            h('div', null,
              h('button', { type: 'submit', className: 'mem-btn mem-btnPrimary' }, t('saveSoul')))),
          h('div', { className: 'mem-card' },
            h('strong', null, t('soulPreview')),
            h('pre', { className: 'mem-pre' }, soulMarkdown)));
      } else if (tab === 'persona') {
        content = h('div', { className: 'mem-col' },
          h('form', { className: 'mem-card', onSubmit: savePersona },
            h('div', { className: 'mem-row' },
              h('label', { className: 'mem-field', style: { flex: '1 1 200px' } },
                h('span', { className: 'mem-label' }, t('personaName')),
                h('input', { className: 'mem-input', value: persona.name || '', onChange: (e) => setPersona({ ...persona, name: e.target.value }) })),
              h('label', { className: 'mem-field', style: { flex: '1 1 200px' } },
                h('span', { className: 'mem-label' }, t('personaTone')),
                h('input', { className: 'mem-input', value: persona.tone || '', onChange: (e) => setPersona({ ...persona, tone: e.target.value }) })),
              h('label', { className: 'mem-field', style: { flex: '0 0 120px' } },
                h('span', { className: 'mem-label' }, t('personaLanguage')),
                h('input', { className: 'mem-input', value: persona.language || '', onChange: (e) => setPersona({ ...persona, language: e.target.value }) }))),
            h('label', { className: 'mem-field' },
              h('span', { className: 'mem-label' }, t('personaInstructions')),
              h('textarea', {
                className: 'mem-input mem-textarea',
                value: persona.instructions || '',
                onChange: (e) => setPersona({ ...persona, instructions: e.target.value }),
              })),
            h('div', null,
              h('button', { type: 'submit', className: 'mem-btn mem-btnPrimary' }, t('savePersona')))),
          h('div', { className: 'mem-card' },
            h('strong', null, t('promptPreview')),
            h('pre', { className: 'mem-pre' }, promptContext)));
      } else if (tab === 'history') {
        content = h('div', { className: 'mem-col' },
          h('form', { className: 'mem-card', onSubmit: saveSummary },
            h('strong', null, t('addSummary')),
            h('label', { className: 'mem-field' },
              h('span', { className: 'mem-label' }, t('summaryTitle')),
              h('input', { className: 'mem-input', value: sumTitle, onChange: (e) => setSumTitle(e.target.value) })),
            h('label', { className: 'mem-field' },
              h('span', { className: 'mem-label' }, t('summaryText')),
              h('textarea', { className: 'mem-input mem-textarea', value: sumText, onChange: (e) => setSumText(e.target.value) })),
            h('div', null,
              h('button', { type: 'submit', className: 'mem-btn mem-btnPrimary' }, t('saveSummary')))),
          summaries.length === 0
            ? h('div', { className: 'mem-card' }, t('noSummaries'))
            : summaries.map((s) => h('div', { key: s.id, className: 'mem-card' },
              h('div', { className: 'mem-row', style: { justifyContent: 'space-between' } },
                h('strong', null, s.title),
                h('button', { type: 'button', className: 'mem-btn mem-btnDanger', onClick: () => { void deleteSummary(s.id); } },
                  t('deleteSummary'))),
              h('p', { style: { margin: 0 } }, s.summary))));
      } else {
        content = h('div', { className: 'mem-col' },
          h('div', { className: 'mem-card' },
            h('div', { className: 'mem-row' },
              h('button', { type: 'button', className: 'mem-btn', onClick: () => { void loadExport('export'); } }, t('exportJson')),
              h('button', { type: 'button', className: 'mem-btn', onClick: () => { void loadExport('a2ui'); } }, t('exportA2ui')),
              h('button', { type: 'button', className: 'mem-btn mem-btnDanger', onClick: () => { void clearAll(); } }, t('clearAll'))),
            dataPreview ? h('pre', { className: 'mem-pre' }, dataPreview) : null),
          h('div', { className: 'mem-card' },
            h('strong', null, t('importJson')),
            h('textarea', {
              className: 'mem-input mem-textarea mem-mono',
              placeholder: t('importPlaceholder'),
              value: importText,
              onChange: (e) => setImportText(e.target.value),
            }),
            h('div', null,
              h('button', { type: 'button', className: 'mem-btn mem-btnPrimary', onClick: () => { void importData(); } }, t('importJson')))));
      }

      return h('div', { className: 'mem-page' },
        h('style', null, STYLES),
        h('div', { className: 'mem-inner' },
          h('div', { className: 'mem-head' },
            h('div', { className: 'mem-brand' },
              h('div', { className: 'mem-avatar' }, h(PanelIcon, { size: 20 })),
              h('div', null,
                h('div', { className: 'mem-titleRow' },
                  h('h1', { className: 'mem-title' }, t('title')),
                  h('span', { className: 'mem-badge mem-badgePin' },
                    h('span', { className: 'mem-statusDot' }),
                    persona.name || 'Bot')),
                h('p', { className: 'mem-sub' }, t('subtitle')))),
            h('button', { type: 'button', className: 'mem-btn', onClick: () => { void loadState(); } }, t('refresh'))),
          h('div', { className: 'mem-tabs', role: 'tablist' },
            tabs.map((item) => h('button', {
              key: item.id,
              type: 'button',
              role: 'tab',
              'aria-selected': tab === item.id,
              className: 'mem-tab' + (tab === item.id ? ' mem-tabActive' : ''),
              onClick: () => setTab(item.id),
            }, item.label))),
          notice ? h('p', { className: 'mem-banner mem-bannerOk', role: 'status' }, notice) : null,
          error ? h('p', { className: 'mem-banner mem-bannerErr', role: 'alert' }, error) : null,
          content));
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => {
          const disposeEn = ctx.locale.register(NS, 'en', en);
          const disposePt = ctx.locale.register(NS, 'pt', pt);
          return () => {
            disposeEn();
            disposePt();
          };
        }, 'persistent-memory: dictionaries');
        const t = ctx.locale.bind(NS);
        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: PANEL_ID,
          locale: NS,
        }, Panel));
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: PANEL_ID,
          order: 5,
          locale: NS,
          label: () => activeBotLabel || t('panel'),
        }, PanelIcon));
      },
    };
  },
});
