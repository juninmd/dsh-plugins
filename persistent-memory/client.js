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

    const en = {
      panel: 'Bot',
      title: 'Persistent Bot Memory',
      subtitle: 'Grok-bot-style soul, persistent persona, long-term memories, and cross-conversation history.',
      refresh: 'Refresh',
      tabMemories: 'Memories',
      tabSoul: 'Soul',
      tabPersona: 'Persona',
      tabHistory: 'History',
      tabData: 'Data',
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
      subtitle: 'Experiência estilo Grok bot com soul, persona persistente, memória de longo prazo e histórico entre conversas.',
      refresh: 'Atualizar',
      tabMemories: 'Memórias',
      tabSoul: 'Soul',
      tabPersona: 'Persona',
      tabHistory: 'Histórico',
      tabData: 'Dados',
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

    const STYLES = [
      '.mem-page{height:100%;overflow:auto;padding:24px;color:var(--text,#1f2937);font:14px/1.45 system-ui,-apple-system,sans-serif;}',
      '.mem-inner{max-width:960px;margin:0 auto;display:flex;flex-direction:column;gap:16px;}',
      '.mem-head{display:flex;flex-wrap:wrap;gap:12px;justify-content:space-between;align-items:flex-start;}',
      '.mem-title{margin:0;font-size:20px;font-weight:650;}',
      '.mem-sub{margin:4px 0 0;font-size:13px;opacity:.75;}',
      '.mem-tabs{display:flex;flex-wrap:wrap;gap:8px;border-bottom:1px solid rgba(127,127,127,.25);padding-bottom:8px;}',
      '.mem-tab{border:1px solid transparent;background:transparent;color:inherit;border-radius:6px;padding:6px 12px;font-size:13px;cursor:pointer;}',
      '.mem-tabActive{background:rgba(47,138,118,.15);border-color:rgba(47,138,118,.4);font-weight:600;}',
      '.mem-btn{border:1px solid rgba(127,127,127,.35);background:transparent;color:inherit;border-radius:6px;padding:6px 12px;font-size:13px;cursor:pointer;}',
      '.mem-btnPrimary{background:#2f8a76;border-color:#2f8a76;color:#fff;font-weight:600;}',
      '.mem-btnDanger{border-color:#c24141;color:#c24141;}',
      '.mem-card{border:1px solid rgba(127,127,127,.28);border-radius:10px;padding:16px;display:flex;flex-direction:column;gap:10px;}',
      '.mem-row{display:flex;flex-wrap:wrap;gap:10px;align-items:center;}',
      '.mem-col{display:flex;flex-direction:column;gap:10px;}',
      '.mem-field{display:flex;flex-direction:column;gap:4px;}',
      '.mem-label{font-size:12px;font-weight:600;opacity:.85;}',
      '.mem-input{border:1px solid rgba(127,127,127,.35);background:transparent;color:inherit;border-radius:6px;padding:7px 10px;font:inherit;}',
      '.mem-textarea{min-height:90px;font:inherit;}',
      '.mem-mono{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px;}',
      '.mem-badge{display:inline-flex;align-items:center;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:600;border:1px solid rgba(127,127,127,.35);}',
      '.mem-badgePin{background:rgba(47,138,118,.16);color:#1f6f5e;border-color:rgba(47,138,118,.4);}',
      '.mem-banner{margin:0;padding:10px 12px;border-radius:8px;font-size:13px;border:1px solid rgba(127,127,127,.3);}',
      '.mem-bannerOk{background:rgba(47,138,118,.12);border-color:rgba(47,138,118,.4);}',
      '.mem-bannerErr{background:rgba(194,65,65,.12);border-color:rgba(194,65,65,.4);}',
      '.mem-pre{margin:0;padding:10px;border-radius:8px;background:rgba(127,127,127,.1);font:12px/1.4 ui-monospace,SFMono-Regular,Menlo,monospace;overflow:auto;max-height:280px;white-space:pre-wrap;}',
    ].join('\n');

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

    function Panel({ locale }) {
      const t = locale && typeof locale.bind === 'function' ? locale.bind(NS) : (k) => en[k] || k;
      const [tab, setTab] = useState('memories');
      const [search, setSearch] = useState('');
      const [categoryFilter, setCategoryFilter] = useState('');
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

      useEffect(() => {
        void loadState('', '');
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

      const tabs = [
        { id: 'memories', label: `${t('tabMemories')} (${memories.length})` },
        { id: 'soul', label: t('tabSoul') },
        { id: 'persona', label: t('tabPersona') },
        { id: 'history', label: `${t('tabHistory')} (${summaries.length})` },
        { id: 'data', label: t('tabData') },
      ];

      let content = null;
      if (tab === 'memories') {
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
            : memories.map((m) => h('div', { key: m.id, className: 'mem-card' },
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
        content = h('div', { className: 'mem-col' },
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
            h('div', null,
              h('h1', { className: 'mem-title' }, t('title')),
              h('p', { className: 'mem-sub' }, t('subtitle'))),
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
