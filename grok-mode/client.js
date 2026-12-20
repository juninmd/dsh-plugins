/* Client half of the Grok mode bundle: personality modes, memories, and prompt ideas. */
window.__ModuleLoader__.load({
  id: '@local/grok-mode',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useCallback, useEffect, useId, useState } = React;

    const NS = 'grokMode';
    const PANEL_ID = 'grok-mode';
    const STATE_API = '/api/grok-mode/state';

    const en = {
      panel: 'Grok mode',
      title: 'Grok mode',
      subtitle: 'Personality, long-term memory, and research superpowers for every session.',
      loading: 'Loading…',
      loadFailed: 'Could not load Grok mode.',
      retry: 'Retry',
      saveFailed: 'Could not save the change.',
      modesHeading: 'Personality',
      modesHelp: 'Applies to every session from the next reply. Also: /grok fun in the chat.',
      mode_grok: 'Grok',
      mode_grok_desc: 'Witty, direct, and truth-seeking. Answers first, one joke at most.',
      mode_fun: 'Fun',
      mode_fun_desc: 'Playful and irreverent, with jokes and pop culture. Still accurate.',
      mode_deepsearch: 'DeepSearch',
      mode_deepsearch_desc: '3 to 6 web searches, cross-checked, short report with sources.',
      mode_deepersearch: 'DeeperSearch',
      mode_deepersearch_desc: '8 to 15 searches on primary sources, structured report with confidence.',
      mode_off: 'Off',
      mode_off_desc: 'The standard DeepSeek Harness voice, without a personality layer.',
      active: 'Active',
      styleHeading: 'Response style',
      styleHelp: 'Works with any personality. Also: /style concise.',
      style_default: 'Default',
      style_concise: 'Concise',
      style_formal: 'Formal',
      style_socratic: 'Socratic',
      followUps: 'Suggest follow-up questions at the end of answers',
      privateLabel: 'Private mode',
      privateHelp: 'Hide memories from the agent and stop saving new ones. Also: /private.',
      privateBanner: 'Private mode is on. The agent does not see your memories and will not save new ones.',
      privateOff: 'Turn off',
      instructionsHeading: 'Custom instructions',
      instructionsHelp: 'Sent with every session, like Grok\'s Customize settings.',
      aboutLabel: 'What should the agent know about you?',
      aboutPlaceholder: 'e.g. Senior TypeScript developer in São Paulo, working on DeepSeek Harness plugins.',
      respondLabel: 'How should the agent respond?',
      respondPlaceholder: 'e.g. Answer in Portuguese, keep code and identifiers in English, show the command before explaining it.',
      chars: '{n} / {max}',
      save: 'Save',
      saved: 'Saved',
      memoryHeading: 'Memory',
      memoryHelp: 'Facts and preferences the agent keeps across sessions. Ask it to remember or forget, or use /remember and /forget.',
      memoryPlaceholder: 'e.g. Prefers answers in Portuguese with code in TypeScript',
      memoryAdd: 'Remember',
      memoryFilter: 'Filter memories',
      memoryEmpty: 'No memories yet. Tell the agent something about you and ask it to remember.',
      memoryNoMatch: 'No memory matches this filter.',
      memoryEdit: 'Edit',
      memoryEditLabel: 'Edit “{text}”',
      memoryForget: 'Forget',
      memoryForgetLabel: 'Forget “{text}”',
      memoryClear: 'Forget all',
      memoryClearConfirm: 'Forget all {n} memories? This cannot be undone.',
      memoryClearYes: 'Forget all',
      memoryExport: 'Export JSON',
      cancel: 'Cancel',
      memoryCount: '{n} saved',
      ideasHeading: 'Try asking',
      ideasHelp: 'Click to copy, then paste in a new session.',
      copied: 'Copied',
      idea1: 'What happened in tech today? Give me the 5 stories that matter, with sources.',
      idea2: 'Roast my last commit message, then suggest a better one.',
      idea3: 'Explain quantum entanglement like I\'m a smart 12-year-old.',
      idea4: 'Remember that I prefer short answers with code examples.',
      idea5: 'DeeperSearch: compare the latest open-weight LLMs on coding benchmarks.',
      idea6: 'Remind me every Friday at 5 PM to review my open pull requests.',
    };

    const pt = {
      panel: 'Modo Grok',
      title: 'Modo Grok',
      subtitle: 'Personalidade, memória de longo prazo e superpoderes de pesquisa em todas as sessões.',
      loading: 'Carregando…',
      loadFailed: 'Não foi possível carregar o Modo Grok.',
      retry: 'Tentar de novo',
      saveFailed: 'Não foi possível salvar a alteração.',
      modesHeading: 'Personalidade',
      modesHelp: 'Vale para todas as sessões a partir da próxima resposta. Também: /grok fun no chat.',
      mode_grok: 'Grok',
      mode_grok_desc: 'Espirituoso, direto e comprometido com a verdade. Resposta primeiro, no máximo uma piada.',
      mode_fun: 'Divertido',
      mode_fun_desc: 'Brincalhão e irreverente, com piadas e cultura pop. Sem perder a precisão.',
      mode_deepsearch: 'DeepSearch',
      mode_deepsearch_desc: '3 a 6 buscas na web, checadas entre si, relatório curto com fontes.',
      mode_deepersearch: 'DeeperSearch',
      mode_deepersearch_desc: '8 a 15 buscas em fontes primárias, relatório estruturado com nível de confiança.',
      mode_off: 'Desligado',
      mode_off_desc: 'A voz padrão do DeepSeek Harness, sem camada de personalidade.',
      active: 'Ativo',
      styleHeading: 'Estilo de resposta',
      styleHelp: 'Combina com qualquer personalidade. Também: /style concise.',
      style_default: 'Padrão',
      style_concise: 'Conciso',
      style_formal: 'Formal',
      style_socratic: 'Socrático',
      followUps: 'Sugerir perguntas de continuação ao fim das respostas',
      privateLabel: 'Modo privado',
      privateHelp: 'Esconde as memórias do agente e para de salvar novas. Também: /private.',
      privateBanner: 'O modo privado está ligado. O agente não vê suas memórias e não salva novas.',
      privateOff: 'Desligar',
      instructionsHeading: 'Instruções personalizadas',
      instructionsHelp: 'Enviadas em todas as sessões, como o Customize do Grok.',
      aboutLabel: 'O que o agente deve saber sobre você?',
      aboutPlaceholder: 'ex.: Dev TypeScript sênior em São Paulo, trabalhando em plugins do DeepSeek Harness.',
      respondLabel: 'Como o agente deve responder?',
      respondPlaceholder: 'ex.: Responda em português, mantenha código e nomes em inglês, mostre o comando antes de explicar.',
      chars: '{n} / {max}',
      save: 'Salvar',
      saved: 'Salvo',
      memoryHeading: 'Memória',
      memoryHelp: 'Fatos e preferências que o agente guarda entre sessões. Peça para lembrar ou esquecer, ou use /remember e /forget.',
      memoryPlaceholder: 'ex.: Prefere respostas em português com código em TypeScript',
      memoryAdd: 'Lembrar',
      memoryFilter: 'Filtrar memórias',
      memoryEmpty: 'Nenhuma memória ainda. Conte algo sobre você ao agente e peça para ele lembrar.',
      memoryNoMatch: 'Nenhuma memória corresponde ao filtro.',
      memoryEdit: 'Editar',
      memoryEditLabel: 'Editar “{text}”',
      memoryForget: 'Esquecer',
      memoryForgetLabel: 'Esquecer “{text}”',
      memoryClear: 'Esquecer tudo',
      memoryClearConfirm: 'Esquecer todas as {n} memórias? Não dá para desfazer.',
      memoryClearYes: 'Esquecer tudo',
      memoryExport: 'Exportar JSON',
      cancel: 'Cancelar',
      memoryCount: '{n} salvas',
      ideasHeading: 'Experimente perguntar',
      ideasHelp: 'Clique para copiar e cole em uma nova sessão.',
      copied: 'Copiado',
      idea1: 'O que aconteceu em tecnologia hoje? Me dê as 5 notícias que importam, com fontes.',
      idea2: 'Zoe a mensagem do meu último commit e sugira uma melhor.',
      idea3: 'Explique entrelaçamento quântico como se eu fosse uma criança esperta de 12 anos.',
      idea4: 'Lembre que eu prefiro respostas curtas com exemplos de código.',
      idea5: 'DeeperSearch: compare os LLMs open-weight mais recentes em benchmarks de código.',
      idea6: 'Me lembre toda sexta às 17h de revisar meus pull requests abertos.',
    };

    const MODE_ORDER = ['grok', 'fun', 'deepsearch', 'deepersearch', 'off'];
    const MODE_EMOJI = { grok: '🪐', fun: '🎉', deepsearch: '🔎', deepersearch: '🧭', off: '⏻' };
    const STYLE_ORDER = ['default', 'concise', 'formal', 'socratic'];
    const IDEAS = ['idea1', 'idea2', 'idea3', 'idea4', 'idea5', 'idea6'];

    const STYLES = `
.grk-page { height: 100%; overflow-y: auto; box-sizing: border-box; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font-size: 14px; line-height: 1.5; }
.grk-inner { max-width: 880px; margin: 0 auto; padding: 0 clamp(20px, 4vw, 48px) 48px; box-sizing: border-box; }
.grk-head { padding: 28px 0 4px; }
[data-platform='darwin'] .grk-head { padding-top: calc(28px + var(--dsh-frame-top-clearance, 0px)); }
.grk-title { margin: 0; font-size: 20px; line-height: 28px; font-weight: 500; display: flex; align-items: center; gap: 10px; }
.grk-sub { margin: 4px 0 0; font-size: 13px; color: var(--dsw-alias-label-secondary); }
.grk-chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
.grk-chip { padding: 0 8px; border-radius: 999px; background: var(--dsw-alias-bg-layer-2); font-size: 12px; line-height: 22px; color: var(--dsw-alias-label-secondary); }
.grk-section { margin-top: 26px; }
.grk-h2 { margin: 0 0 2px; font-size: 15px; font-weight: 500; display: flex; align-items: center; gap: 8px; }
.grk-help { margin: 0 0 12px; font-size: 12px; color: var(--dsw-alias-label-secondary); }
.grk-modes { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 10px; }
.grk-mode { position: relative; display: flex; flex-direction: column; gap: 4px; padding: 12px 14px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 12px; background: var(--dsw-alias-bg-layer-1); color: inherit; font: inherit; text-align: left; cursor: pointer; }
.grk-mode[aria-checked='true'] { border-color: var(--dsw-alias-brand-primary); box-shadow: 0 0 0 1px var(--dsw-alias-brand-primary) inset; }
.grk-mode:focus-visible, .grk-seg:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
.grk-modeName { display: flex; align-items: center; gap: 8px; font-weight: 500; }
.grk-modeDesc { font-size: 12px; color: var(--dsw-alias-label-secondary); }
.grk-badge { margin-left: auto; padding: 0 8px; border-radius: 10px; background: var(--dsw-alias-brand-primary); color: #fff; font-size: 11px; line-height: 18px; }
.grk-segs { display: inline-flex; flex-wrap: wrap; gap: 2px; padding: 3px; border-radius: 10px; background: var(--dsw-alias-bg-layer-2); }
.grk-seg { height: 30px; padding: 0 14px; border: 0; border-radius: 8px; background: transparent; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 13px; cursor: pointer; }
.grk-seg[aria-checked='true'] { background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font-weight: 500; box-shadow: 0 1px 2px rgba(0,0,0,.08); }
.grk-check { display: flex; align-items: center; gap: 8px; margin-top: 12px; font-size: 13px; cursor: pointer; }
.grk-checkHelp { display: block; font-size: 12px; color: var(--dsw-alias-label-secondary); }
.grk-banner { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; margin-top: 16px; padding: 10px 12px; border-radius: 10px; background: var(--dsw-alias-bg-layer-2); font-size: 13px; }
.grk-row { display: flex; gap: 8px; flex-wrap: wrap; }
.grk-input, .grk-textarea { flex: 1 1 240px; min-width: 0; padding: 0 10px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px; background: var(--dsw-alias-bg-layer-1); color: inherit; font: inherit; box-sizing: border-box; }
.grk-input { height: 34px; }
.grk-textarea { width: 100%; min-height: 76px; padding: 8px 10px; resize: vertical; }
.grk-input:focus-visible, .grk-textarea:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 0; }
.grk-label { display: block; margin: 12px 0 4px; font-size: 13px; font-weight: 500; }
.grk-counter { margin: 2px 0 0; font-size: 11px; text-align: right; color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; }
.grk-btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 34px; padding: 0 12px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px; background: var(--dsw-alias-bg-layer-1); color: inherit; font: inherit; font-size: 13px; cursor: pointer; white-space: nowrap; }
.grk-btn:disabled { opacity: .55; cursor: default; }
.grk-btn:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
.grk-btnPrimary { background: var(--dsw-alias-label-primary); color: var(--dsw-alias-bg-base); border-color: transparent; }
.grk-btnDanger { color: var(--dsw-alias-state-error-primary); }
@media (hover: hover) { .grk-btn:hover:not(:disabled), .grk-mode:hover { background: var(--dsw-alias-bg-layer-2); } .grk-btnPrimary:hover:not(:disabled) { background: var(--dsw-alias-label-primary); opacity: .9; } }
.grk-list { list-style: none; margin: 12px 0 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
.grk-mem { display: flex; align-items: flex-start; gap: 8px; padding: 10px 12px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; background: var(--dsw-alias-bg-layer-1); }
.grk-memText { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.grk-memMeta { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; font-size: 11px; color: var(--dsw-alias-label-secondary); }
.grk-tag { padding: 0 6px; border-radius: 8px; background: var(--dsw-alias-bg-layer-2); font-size: 11px; }
.grk-empty { padding: 16px; border: 1px dashed var(--dsw-alias-border-l2); border-radius: 10px; color: var(--dsw-alias-label-secondary); font-size: 13px; }
.grk-count { font-size: 12px; font-weight: 400; color: var(--dsw-alias-label-secondary); }
.grk-ideas { display: flex; flex-wrap: wrap; gap: 8px; }
.grk-idea { padding: 8px 12px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 999px; background: var(--dsw-alias-bg-layer-1); color: inherit; font: inherit; font-size: 13px; text-align: left; cursor: pointer; }
.grk-idea:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
@media (hover: hover) { .grk-idea:hover { background: var(--dsw-alias-bg-layer-2); } }
.grk-alert { margin-top: 12px; padding: 10px 12px; border-radius: 8px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-state-error-primary); font-size: 13px; }
.grk-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 10px; font-size: 13px; }
.grk-muted { font-size: 12px; color: var(--dsw-alias-label-secondary); }
`;

    function glyph(size, children) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': true, focusable: false,
        style: { display: 'block', flex: 'none' },
      }, children);
    }

    function SparkGlyph({ size }) {
      return glyph(size || 16, [
        h('path', { key: 'a', d: 'M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z', stroke: 'currentColor', strokeWidth: 1.6, strokeLinejoin: 'round' }),
        h('path', { key: 'b', d: 'M18.5 15.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8.8-2.2z', fill: 'currentColor' }),
      ]);
    }

    function PanelIcon({ size }) {
      return h(SparkGlyph, { size: size || 16 });
    }

    async function callApi(method, body) {
      const init = { method, headers: { accept: 'application/json' } };
      if (body !== undefined) {
        init.headers['content-type'] = 'application/json';
        init.body = JSON.stringify(body);
      }
      const response = await fetch(STATE_API, init);
      let data = null;
      try { data = await response.json(); } catch { data = null; }
      if (!response.ok || !data || data.ok !== true) {
        const message = data && data.error && data.error.message ? data.error.message : `HTTP ${response.status}`;
        throw new Error(message);
      }
      return data;
    }

    function formatDate(iso) {
      const date = new Date(iso);
      return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
    }

    function MemoryItem({ t, memory, busy, act, privateMode }) {
      const [editing, setEditing] = useState(false);
      const [text, setText] = useState(memory.text);
      async function save(event) {
        event.preventDefault();
        if (await act({ action: 'update-memory', id: memory.id, text })) setEditing(false);
      }
      if (editing) {
        return h('li', { className: 'grk-mem' },
          h('form', { className: 'grk-row', style: { flex: 1 }, onSubmit: save },
            h('input', { className: 'grk-input', value: text, maxLength: 500, 'aria-label': t('memoryEditLabel', { text: memory.text }), onChange: (e) => setText(e.target.value), autoFocus: true }),
            h('button', { type: 'submit', className: 'grk-btn grk-btnPrimary', disabled: busy || text.trim() === '' }, t('save')),
            h('button', { type: 'button', className: 'grk-btn', onClick: () => { setText(memory.text); setEditing(false); } }, t('cancel'))));
      }
      return h('li', { className: 'grk-mem' },
        h('span', { className: 'grk-memText' }, memory.text,
          h('span', { className: 'grk-memMeta' },
            memory.tags.map((tag) => h('span', { key: tag, className: 'grk-tag' }, tag)),
            h('span', null, formatDate(memory.updatedAt)))),
        h('button', { type: 'button', className: 'grk-btn', disabled: busy || privateMode, 'aria-label': t('memoryEditLabel', { text: memory.text }), onClick: () => setEditing(true) }, t('memoryEdit')),
        h('button', { type: 'button', className: 'grk-btn grk-btnDanger', disabled: busy, 'aria-label': t('memoryForgetLabel', { text: memory.text }), onClick: () => { void act({ action: 'forget', id: memory.id }); } }, t('memoryForget')));
    }

    function Instructions({ t, state, busy, act, id }) {
      const [about, setAbout] = useState(state.instructions.about);
      const [respond, setRespond] = useState(state.instructions.respond);
      const [savedFlash, setSavedFlash] = useState(false);
      const max = state.limits.instructionChars;
      const dirty = about !== state.instructions.about || respond !== state.instructions.respond;
      async function save(event) {
        event.preventDefault();
        if (await act({ action: 'set-instructions', about, respond })) {
          setSavedFlash(true);
          setTimeout(() => setSavedFlash(false), 1800);
        }
      }
      return h('form', { onSubmit: save },
        h('label', { className: 'grk-label', htmlFor: `${id}-about` }, t('aboutLabel')),
        h('textarea', { id: `${id}-about`, className: 'grk-textarea', value: about, maxLength: max, placeholder: t('aboutPlaceholder'), onChange: (e) => setAbout(e.target.value) }),
        h('p', { className: 'grk-counter' }, t('chars', { n: about.length, max })),
        h('label', { className: 'grk-label', htmlFor: `${id}-respond` }, t('respondLabel')),
        h('textarea', { id: `${id}-respond`, className: 'grk-textarea', value: respond, maxLength: max, placeholder: t('respondPlaceholder'), onChange: (e) => setRespond(e.target.value) }),
        h('p', { className: 'grk-counter' }, t('chars', { n: respond.length, max })),
        h('div', { className: 'grk-actions' },
          h('button', { type: 'submit', className: 'grk-btn grk-btnPrimary', disabled: busy || !dirty }, t('save')),
          savedFlash ? h('span', { className: 'grk-muted', role: 'status' }, `✓ ${t('saved')}`) : null));
    }

    function exportMemories(memories) {
      const blob = new Blob([`${JSON.stringify({ exportedAt: new Date().toISOString(), memories }, null, 2)}\n`], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'grok-mode-memories.json';
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    function Panel({ t }) {
      const [state, setState] = useState(null);
      const [phase, setPhase] = useState('loading');
      const [error, setError] = useState('');
      const [busy, setBusy] = useState(false);
      const [draft, setDraft] = useState('');
      const [filter, setFilter] = useState('');
      const [confirmClear, setConfirmClear] = useState(false);
      const [copied, setCopied] = useState('');
      const id = useId();

      const load = useCallback(async () => {
        setPhase('loading');
        try {
          setState(await callApi('GET'));
          setPhase('ready');
        } catch {
          setPhase('error');
        }
      }, []);

      useEffect(() => { void load(); }, [load]);

      async function act(body) {
        setBusy(true);
        setError('');
        try {
          setState(await callApi('POST', body));
          return true;
        } catch (failure) {
          setError(`${t('saveFailed')} ${failure.message}`);
          return false;
        } finally {
          setBusy(false);
        }
      }

      async function addMemory(event) {
        event.preventDefault();
        const text = draft.trim();
        if (text === '') return;
        if (await act({ action: 'remember', text })) setDraft('');
      }

      async function copyIdea(text, key) {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(key);
          setTimeout(() => setCopied((current) => (current === key ? '' : current)), 1600);
        } catch {
          setCopied('');
        }
      }

      let body;
      if (phase === 'loading' && state === null) {
        body = h('p', { className: 'grk-help', role: 'status' }, t('loading'));
      } else if (phase === 'error' && state === null) {
        body = h('div', { className: 'grk-alert', role: 'alert' }, t('loadFailed'), ' ',
          h('button', { type: 'button', className: 'grk-btn', onClick: () => { void load(); } }, t('retry')));
      } else {
        const needle = filter.trim().toLowerCase();
        const memories = state.memories.filter((m) => needle === '' || m.text.toLowerCase().includes(needle) || m.tags.some((tag) => tag.includes(needle)));
        body = [
          state.privateMode ? h('div', { key: 'banner', className: 'grk-banner', role: 'status' },
            h('span', null, '🕶️ ', t('privateBanner')),
            h('button', { type: 'button', className: 'grk-btn', disabled: busy, onClick: () => { void act({ action: 'set-private', value: false }); } }, t('privateOff'))) : null,
          h('section', { key: 'modes', className: 'grk-section', 'aria-labelledby': `${id}-modes` },
            h('h2', { id: `${id}-modes`, className: 'grk-h2' }, t('modesHeading')),
            h('p', { className: 'grk-help' }, t('modesHelp')),
            h('div', { className: 'grk-modes', role: 'radiogroup', 'aria-labelledby': `${id}-modes` },
              MODE_ORDER.map((mode) => h('button', {
                key: mode, type: 'button', role: 'radio', className: 'grk-mode',
                'aria-checked': state.mode === mode ? 'true' : 'false', disabled: busy,
                onClick: () => { if (state.mode !== mode) void act({ action: 'set-mode', mode }); },
              },
              h('span', { className: 'grk-modeName' },
                h('span', { 'aria-hidden': true }, MODE_EMOJI[mode]), t(`mode_${mode}`),
                state.mode === mode ? h('span', { className: 'grk-badge' }, t('active')) : null),
              h('span', { className: 'grk-modeDesc' }, t(`mode_${mode}_desc`)))))),
          h('section', { key: 'style', className: 'grk-section', 'aria-labelledby': `${id}-style` },
            h('h2', { id: `${id}-style`, className: 'grk-h2' }, t('styleHeading')),
            h('p', { className: 'grk-help' }, t('styleHelp')),
            h('div', { className: 'grk-segs', role: 'radiogroup', 'aria-labelledby': `${id}-style` },
              STYLE_ORDER.map((style) => h('button', {
                key: style, type: 'button', role: 'radio', className: 'grk-seg',
                'aria-checked': state.style === style ? 'true' : 'false', disabled: busy,
                onClick: () => { if (state.style !== style) void act({ action: 'set-style', style }); },
              }, t(`style_${style}`)))),
            h('label', { className: 'grk-check' },
              h('input', { type: 'checkbox', checked: state.followUps, disabled: busy || state.mode === 'off' || state.style === 'concise', onChange: (e) => { void act({ action: 'set-follow-ups', value: e.target.checked }); } }),
              t('followUps')),
            h('label', { className: 'grk-check' },
              h('input', { type: 'checkbox', role: 'switch', checked: state.privateMode, disabled: busy, onChange: (e) => { void act({ action: 'set-private', value: e.target.checked }); } }),
              h('span', null, t('privateLabel'), h('span', { className: 'grk-checkHelp' }, t('privateHelp'))))),
          h('section', { key: 'instructions', className: 'grk-section', 'aria-labelledby': `${id}-instr` },
            h('h2', { id: `${id}-instr`, className: 'grk-h2' }, t('instructionsHeading')),
            h('p', { className: 'grk-help' }, t('instructionsHelp')),
            h(Instructions, { t, state, busy, act, id })),
          h('section', { key: 'memory', className: 'grk-section', 'aria-labelledby': `${id}-memory` },
            h('h2', { id: `${id}-memory`, className: 'grk-h2' }, t('memoryHeading'),
              h('span', { className: 'grk-count' }, t('memoryCount', { n: state.memories.length }))),
            h('p', { className: 'grk-help' }, t('memoryHelp')),
            h('form', { className: 'grk-row', onSubmit: addMemory },
              h('input', { className: 'grk-input', value: draft, maxLength: state.limits.memoryChars, placeholder: t('memoryPlaceholder'), 'aria-label': t('memoryPlaceholder'), disabled: state.privateMode, onChange: (e) => setDraft(e.target.value) }),
              h('button', { type: 'submit', className: 'grk-btn grk-btnPrimary', disabled: busy || state.privateMode || draft.trim() === '' }, t('memoryAdd'))),
            state.memories.length > 3 ? h('div', { className: 'grk-row', style: { marginTop: 8 } },
              h('input', { className: 'grk-input', type: 'search', value: filter, placeholder: t('memoryFilter'), 'aria-label': t('memoryFilter'), onChange: (e) => setFilter(e.target.value) })) : null,
            state.memories.length === 0
              ? h('p', { className: 'grk-empty', style: { marginTop: 12 } }, t('memoryEmpty'))
              : memories.length === 0
                ? h('p', { className: 'grk-empty', style: { marginTop: 12 } }, t('memoryNoMatch'))
                : h('ul', { className: 'grk-list' }, memories.map((memory) => h(MemoryItem, { key: `${memory.id}:${memory.updatedAt}`, t, memory, busy, act, privateMode: state.privateMode }))),
            state.memories.length > 0 ? (confirmClear
              ? h('div', { className: 'grk-actions', role: 'group' },
                h('span', null, t('memoryClearConfirm', { n: state.memories.length })),
                h('button', { type: 'button', className: 'grk-btn grk-btnDanger', disabled: busy, onClick: async () => { await act({ action: 'clear-memories' }); setConfirmClear(false); } }, t('memoryClearYes')),
                h('button', { type: 'button', className: 'grk-btn', onClick: () => setConfirmClear(false) }, t('cancel')))
              : h('div', { className: 'grk-actions' },
                h('button', { type: 'button', className: 'grk-btn', onClick: () => exportMemories(state.memories) }, t('memoryExport')),
                h('button', { type: 'button', className: 'grk-btn grk-btnDanger', disabled: busy, onClick: () => setConfirmClear(true) }, t('memoryClear')))) : null),
          h('section', { key: 'ideas', className: 'grk-section', 'aria-labelledby': `${id}-ideas` },
            h('h2', { id: `${id}-ideas`, className: 'grk-h2' }, t('ideasHeading')),
            h('p', { className: 'grk-help' }, t('ideasHelp')),
            h('div', { className: 'grk-ideas' }, IDEAS.map((key) => h('button', {
              key, type: 'button', className: 'grk-idea', onClick: () => { void copyIdea(t(key), key); },
            }, copied === key ? `✓ ${t('copied')}` : t(key))))),
        ];
      }

      const chips = state === null ? null : h('div', { className: 'grk-chips' },
        h('span', { className: 'grk-chip' }, `${MODE_EMOJI[state.mode]} ${t(`mode_${state.mode}`)}`),
        h('span', { className: 'grk-chip' }, t(`style_${state.style}`)),
        h('span', { className: 'grk-chip' }, t('memoryCount', { n: state.memories.length })),
        state.privateMode ? h('span', { className: 'grk-chip' }, `🕶️ ${t('privateLabel')}`) : null);

      return h('div', { className: 'grk-page', 'aria-busy': busy || phase === 'loading' ? 'true' : undefined },
        h('style', null, STYLES),
        h('div', { className: 'grk-inner' },
          h('div', { className: 'grk-head' },
            h('h1', { className: 'grk-title' }, h(SparkGlyph, { size: 20 }), t('title')),
            h('p', { className: 'grk-sub' }, t('subtitle')),
            chips),
          error ? h('div', { className: 'grk-alert', role: 'alert' }, error) : null,
          body));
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
        }, 'grok-mode: dictionaries');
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
          label: () => t('panel'),
        }, PanelIcon));
      },
    };
  },
});
