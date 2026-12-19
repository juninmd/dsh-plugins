/* Client half of the MCP Client (2026-07-28) bundle. */
window.__ModuleLoader__.load({
  id: '@local/mcp-client',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useEffect, useState } = React;

    const NS = 'mcpClient';
    const PANEL_ID = 'mcp-client';
    const SERVERS_API = '/api/mcp/servers';
    const TOOLS_API = '/api/mcp/tools';
    const CALL_API = '/api/mcp/call';
    const RESOURCES_API = '/api/mcp/resources';
    const TASKS_API = '/api/mcp/tasks';

    const en = {
      panel: 'MCP',
      title: 'MCP Client',
      subtitle: 'Stateless MCP 2026-07-28 client with Tasks (SEP-2663) and sandboxed MCP Apps (SEP-1865).',
      tabServers: 'Servers',
      tabTools: 'Tools',
      tabTasks: 'Tasks',
      tabApps: 'MCP Apps',
      refresh: 'Refresh',
      addServer: 'Add MCP Server',
      serverName: 'Name',
      serverUrl: 'Endpoint URL',
      serverVersion: 'Protocol version',
      serverToken: 'Bearer token (optional)',
      extTasks: 'Tasks extension (SEP-2663)',
      extUi: 'MCP Apps extension (SEP-1865)',
      saveServer: 'Save server',
      testServer: 'Test',
      deleteServer: 'Remove',
      tokenSaved: 'Token saved',
      noServers: 'No MCP servers configured yet.',
      selectServer: 'Select a server to inspect its tools.',
      discoverTools: 'Discover tools',
      runTool: 'Run tool',
      runAsTask: 'Run as Task',
      openApp: 'Open MCP App',
      toolArgs: 'Arguments (JSON)',
      noTools: 'No tools discovered yet.',
      noTasks: 'No tracked tasks yet.',
      pollTask: 'Poll (tasks/get)',
      cancelTask: 'Cancel (tasks/cancel)',
      submitInput: 'Send input (tasks/update)',
      taskInputPlaceholder: 'Input JSON or text…',
      appNotice: 'Rendered inside a strict sandboxed iframe (allow-scripts only, no same-origin access).',
      noAppLoaded: 'Select a tool with a ui:// resource or enter a ui:// URI above.',
      loadApp: 'Load App',
      serverSaved: 'MCP server saved.',
      serverDeleted: 'MCP server removed.',
      testOk: 'Connected: {n} tool(s), {apps} MCP App(s).',
      actionFailed: 'Request failed.',
    };

    const pt = {
      panel: 'MCP',
      title: 'Cliente MCP',
      subtitle: 'Cliente MCP 2026-07-28 stateless com Tasks (SEP-2663) e MCP Apps em sandbox (SEP-1865).',
      tabServers: 'Servidores',
      tabTools: 'Ferramentas',
      tabTasks: 'Tasks',
      tabApps: 'MCP Apps',
      refresh: 'Atualizar',
      addServer: 'Adicionar servidor MCP',
      serverName: 'Nome',
      serverUrl: 'URL do endpoint',
      serverVersion: 'Versão do protocolo',
      serverToken: 'Bearer token (opcional)',
      extTasks: 'Extensão Tasks (SEP-2663)',
      extUi: 'Extensão MCP Apps (SEP-1865)',
      saveServer: 'Salvar servidor',
      testServer: 'Testar',
      deleteServer: 'Remover',
      tokenSaved: 'Token salvo',
      noServers: 'Nenhum servidor MCP configurado ainda.',
      selectServer: 'Selecione um servidor para listar as ferramentas.',
      discoverTools: 'Descobrir ferramentas',
      runTool: 'Executar',
      runAsTask: 'Executar como Task',
      openApp: 'Abrir MCP App',
      toolArgs: 'Argumentos (JSON)',
      noTools: 'Nenhuma ferramenta descoberta ainda.',
      noTasks: 'Nenhuma task monitorada ainda.',
      pollTask: 'Atualizar (tasks/get)',
      cancelTask: 'Cancelar (tasks/cancel)',
      submitInput: 'Enviar input (tasks/update)',
      taskInputPlaceholder: 'JSON ou texto de entrada…',
      appNotice: 'Renderizado em iframe sandbox estrito (apenas allow-scripts, sem acesso same-origin).',
      noAppLoaded: 'Selecione uma ferramenta com recurso ui:// ou informe uma URI ui:// acima.',
      loadApp: 'Carregar App',
      serverSaved: 'Servidor MCP salvo.',
      serverDeleted: 'Servidor MCP removido.',
      testOk: 'Conectado: {n} ferramenta(s), {apps} MCP App(s).',
      actionFailed: 'Falha na requisição.',
    };

    const STYLES = `
.mcp-page { height: 100%; overflow-y: auto; overflow-x: hidden; box-sizing: border-box; background: var(--dsw-alias-bg-base, transparent); color: var(--dsw-alias-label-primary, #1f2937); font-size: 14px; line-height: 1.5; }
.mcp-inner { max-width: 980px; margin: 0 auto; padding: 0 clamp(24px, 4vw, 48px) 48px; box-sizing: border-box; display: flex; flex-direction: column; gap: 18px; }
@media (max-width: 767px) { .mcp-inner { padding-inline: 20px; } }
.mcp-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 16px; padding: 28px 0 6px; }
[data-platform='darwin'] .mcp-head { padding-top: calc(28px + var(--dsh-frame-top-clearance, 0px)); }
.mcp-brand { display: flex; align-items: center; gap: 12px; min-width: 0; }
.mcp-avatar { width: 38px; height: 38px; flex: none; border-radius: 10px; display: inline-flex; align-items: center; justify-content: center; background: color-mix(in srgb, var(--dsw-alias-brand-primary, #2f8a76) 14%, var(--dsw-alias-bg-layer-2, transparent)); border: 1px solid color-mix(in srgb, var(--dsw-alias-brand-primary, #2f8a76) 30%, var(--dsw-alias-border-l2, transparent)); color: var(--dsw-alias-brand-primary, #2f8a76); }
.mcp-title { margin: 0; font-size: 20px; line-height: 28px; font-weight: 500; letter-spacing: -0.01em; }
.mcp-sub { margin: 2px 0 0; font-size: 13px; line-height: 20px; color: var(--dsw-alias-label-secondary, #64748b); }
.mcp-tabs { display: inline-flex; flex-wrap: wrap; gap: 3px; padding: 3px; border-radius: 10px; border: 1px solid var(--dsw-alias-border-l1, rgba(127,127,127,.22)); background: var(--dsw-alias-bg-layer-2, rgba(127,127,127,.08)); align-self: flex-start; }
.mcp-tab { display: inline-flex; align-items: center; justify-content: center; height: 30px; padding: 0 12px; border: 1px solid transparent; border-radius: 7px; background: transparent; color: var(--dsw-alias-label-secondary, inherit); font: inherit; font-size: 13px; line-height: 20px; font-weight: 400; cursor: pointer; transition: background 140ms ease, color 140ms ease, border-color 140ms ease, box-shadow 140ms ease; }
.mcp-tab:hover { color: var(--dsw-alias-label-primary, inherit); background: color-mix(in srgb, var(--dsw-alias-bg-layer-1, #fff) 45%, transparent); }
.mcp-tab:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary, #4b6b8c); outline-offset: 2px; }
.mcp-tabActive { background: var(--dsw-alias-bg-layer-1, rgba(255,255,255,.1)); border-color: var(--dsw-alias-border-l2, rgba(127,127,127,.28)); color: var(--dsw-alias-label-primary, inherit); font-weight: 500; box-shadow: 0 1px 2px rgba(0,0,0,.12); }
.mcp-btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 32px; padding: 0 12px; border: 1px solid var(--dsw-alias-border-l2, rgba(127,127,127,.32)); border-radius: 8px; background: var(--dsw-alias-bg-layer-1, transparent); color: var(--dsw-alias-label-primary, inherit); font: inherit; font-size: 13px; line-height: 20px; font-weight: 400; cursor: pointer; transition: background 140ms ease, border-color 140ms ease, transform 80ms ease; }
.mcp-btn:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-2, rgba(127,127,127,.1)); border-color: color-mix(in srgb, var(--dsw-alias-label-secondary, #888) 45%, transparent); }
.mcp-btn:active:not(:disabled) { transform: translateY(0.5px); }
.mcp-btn:disabled { opacity: 0.5; cursor: default; }
.mcp-btn:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary, #4b6b8c); outline-offset: 2px; }
@media (pointer: coarse) { .mcp-btn, .mcp-tab { min-height: 40px; height: auto; padding-block: 8px; } }
.mcp-btnPrimary { background: var(--dsw-alias-brand-primary, #2f8a76); border-color: var(--dsw-alias-brand-primary, #2f8a76); color: #fff; font-weight: 500; box-shadow: 0 1px 2px rgba(0,0,0,.16); }
.mcp-btnPrimary:hover:not(:disabled) { filter: brightness(1.07); background: var(--dsw-alias-brand-primary, #2f8a76); }
.mcp-btnDanger { color: var(--dsw-alias-state-error-primary, #c24141); }
.mcp-btnDanger:hover:not(:disabled) { background: color-mix(in srgb, var(--dsw-alias-state-error-primary, #c24141) 12%, transparent); border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary, #c24141) 40%, transparent); }
.mcp-card { border: 1px solid var(--dsw-alias-border-l2, rgba(127,127,127,.26)); border-radius: 12px; background: var(--dsw-alias-bg-layer-1, transparent); padding: 16px 18px; display: flex; flex-direction: column; gap: 10px; box-shadow: 0 1px 2px rgba(0,0,0,.06); transition: border-color 150ms ease; }
.mcp-card:hover { border-color: color-mix(in srgb, var(--dsw-alias-brand-primary, #2f8a76) 28%, var(--dsw-alias-border-l2, rgba(127,127,127,.28))); }
.mcp-card strong { font-weight: 500; }
.mcp-row { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
.mcp-col { display: flex; flex-direction: column; gap: 12px; }
.mcp-field { display: flex; flex-direction: column; gap: 5px; }
.mcp-label { font-size: 12px; line-height: 16px; font-weight: 500; color: var(--dsw-alias-label-secondary, inherit); }
.mcp-input { box-sizing: border-box; border: 1px solid var(--dsw-alias-border-l2, rgba(127,127,127,.32)); background: var(--dsw-alias-bg-base, transparent); color: var(--dsw-alias-label-primary, inherit); border-radius: 8px; padding: 8px 11px; font: inherit; font-size: 13px; line-height: 20px; transition: border-color 140ms ease; }
.mcp-input:focus { border-color: var(--dsw-alias-brand-primary, #2f8a76); }
.mcp-input:focus-visible { outline: 2px solid color-mix(in srgb, var(--dsw-alias-brand-primary, #2f8a76) 55%, transparent); outline-offset: 1px; }
.mcp-textarea { min-height: 88px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; line-height: 18px; }
.mcp-badge { display: inline-flex; align-items: center; height: 22px; padding: 0 9px; border-radius: 999px; font-size: 11px; line-height: 16px; font-weight: 500; border: 1px solid var(--dsw-alias-border-l1, rgba(127,127,127,.28)); background: var(--dsw-alias-bg-layer-2, rgba(127,127,127,.08)); color: var(--dsw-alias-label-secondary, inherit); }
.mcp-badgeOk { color: var(--dsw-alias-state-success-primary, #1f6f5e); border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary, #2f8a76) 35%, transparent); background: color-mix(in srgb, var(--dsw-alias-state-success-primary, #2f8a76) 12%, transparent); }
.mcp-badgeWarn { color: var(--dsw-alias-state-warn-primary, #92400e); border-color: color-mix(in srgb, var(--dsw-alias-state-warn-primary, #d97706) 35%, transparent); background: color-mix(in srgb, var(--dsw-alias-state-warn-primary, #d97706) 12%, transparent); }
.mcp-banner { margin: 0; padding: 10px 14px; border-radius: 10px; font-size: 13px; line-height: 20px; border: 1px solid var(--dsw-alias-border-l2, rgba(127,127,127,.3)); }
.mcp-bannerOk { color: var(--dsw-alias-state-success-primary, #1f6f5e); border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary, #2f8a76) 38%, transparent); background: color-mix(in srgb, var(--dsw-alias-state-success-primary, #2f8a76) 10%, transparent); }
.mcp-bannerErr { color: var(--dsw-alias-state-error-primary, #c24141); border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary, #c24141) 38%, transparent); background: color-mix(in srgb, var(--dsw-alias-state-error-primary, #c24141) 10%, transparent); }
.mcp-pre { margin: 0; padding: 14px; border-radius: 10px; border: 1px solid var(--dsw-alias-border-l1, rgba(127,127,127,.22)); background: var(--dsw-alias-bg-base, rgba(127,127,127,.08)); color: var(--dsw-alias-label-primary, inherit); font: 12px/1.55 ui-monospace, SFMono-Regular, Menlo, monospace; overflow: auto; max-height: 280px; }
.mcp-iframe { width: 100%; height: 420px; border: 1px solid var(--dsw-alias-border-l2, rgba(127,127,127,.35)); border-radius: 10px; background: #fff; box-shadow: inset 0 1px 3px rgba(0,0,0,.08); }
`;

    function fmt(template, vars) {
      return String(template).replace(/\{(\w+)\}/g, (_m, k) => (vars && vars[k] !== undefined ? String(vars[k]) : ''));
    }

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
      h('circle', { cx: 6, cy: 12, r: 2.5 }),
      h('circle', { cx: 18, cy: 7, r: 2.5 }),
      h('circle', { cx: 18, cy: 17, r: 2.5 }),
      h('line', { x1: 8.5, y1: 11, x2: 15.5, y2: 8 }),
      h('line', { x1: 8.5, y1: 13, x2: 15.5, y2: 16 }));
    }

    function Panel({ locale }) {
      const t = locale && typeof locale.bind === 'function' ? locale.bind(NS) : (k) => en[k] || k;
      const [tab, setTab] = useState('servers');
      const [servers, setServers] = useState([]);
      const [selectedServerId, setSelectedServerId] = useState('');
      const [tools, setTools] = useState([]);
      const [tasks, setTasks] = useState([]);
      const [toolArgs, setToolArgs] = useState('{}');
      const [callResult, setCallResult] = useState(null);
      const [appUri, setAppUri] = useState('');
      const [loadedApp, setLoadedApp] = useState(null);
      const [taskInputs, setTaskInputs] = useState({});
      const [notice, setNotice] = useState(null);
      const [error, setError] = useState(null);

      // Add server form state
      const [formName, setFormName] = useState('');
      const [formUrl, setFormUrl] = useState('');
      const [formVersion, setFormVersion] = useState('2026-07-28');
      const [formToken, setFormToken] = useState('');
      const [formTasks, setFormTasks] = useState(true);
      const [formUi, setFormUi] = useState(true);

      async function loadServers() {
        setError(null);
        try {
          const res = await fetch(SERVERS_API, { cache: 'no-store' });
          const data = await res.json();
          if (!res.ok || !data.ok) throw new Error(data.error?.message || t('actionFailed'));
          const list = Array.isArray(data.servers) ? data.servers : [];
          setServers(list);
          if (!selectedServerId && list[0]) setSelectedServerId(list[0].id);
        } catch (err) {
          setError(err instanceof Error ? err.message : t('actionFailed'));
        }
      }

      async function loadTasks() {
        try {
          const res = await fetch(TASKS_API, { cache: 'no-store' });
          const data = await res.json();
          if (res.ok && data.ok) setTasks(Array.isArray(data.tasks) ? data.tasks : []);
        } catch {
          // Non-fatal.
        }
      }

      useEffect(() => {
        void loadServers();
        void loadTasks();
      }, []);

      async function saveServer(e) {
        if (e && e.preventDefault) e.preventDefault();
        setError(null);
        setNotice(null);
        try {
          const res = await fetch(SERVERS_API, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              action: 'save',
              name: formName,
              url: formUrl,
              protocolVersion: formVersion,
              token: formToken,
              extensions: { tasks: formTasks, ui: formUi },
            }),
          });
          const data = await res.json();
          if (!res.ok || !data.ok) throw new Error(data.error?.message || t('actionFailed'));
          setFormName('');
          setFormUrl('');
          setFormToken('');
          setNotice(t('serverSaved'));
          await loadServers();
        } catch (err) {
          setError(err instanceof Error ? err.message : t('actionFailed'));
        }
      }

      async function removeServer(id) {
        setError(null);
        setNotice(null);
        try {
          const res = await fetch(SERVERS_API, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ action: 'delete', id }),
          });
          const data = await res.json();
          if (!res.ok || !data.ok) throw new Error(data.error?.message || t('actionFailed'));
          setNotice(t('serverDeleted'));
          await loadServers();
        } catch (err) {
          setError(err instanceof Error ? err.message : t('actionFailed'));
        }
      }

      async function testServer(id) {
        setError(null);
        setNotice(null);
        try {
          const res = await fetch(SERVERS_API, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ action: 'test', id }),
          });
          const data = await res.json();
          if (!res.ok || !data.ok) throw new Error(data.error?.message || t('actionFailed'));
          setNotice(fmt(t('testOk'), { n: data.toolCount || 0, apps: data.appToolCount || 0 }));
        } catch (err) {
          setError(err instanceof Error ? err.message : t('actionFailed'));
        }
      }

      async function discoverTools(serverId) {
        if (!serverId) return;
        setError(null);
        try {
          const res = await fetch(`${TOOLS_API}?serverId=${encodeURIComponent(serverId)}`, { cache: 'no-store' });
          const data = await res.json();
          if (!res.ok || !data.ok) throw new Error(data.error?.message || t('actionFailed'));
          setTools(Array.isArray(data.tools) ? data.tools : []);
        } catch (err) {
          setError(err instanceof Error ? err.message : t('actionFailed'));
        }
      }

      async function runTool(toolName, asTask) {
        setError(null);
        setCallResult(null);
        let parsedArgs = {};
        try {
          parsedArgs = toolArgs.trim() === '' ? {} : JSON.parse(toolArgs);
        } catch {
          setError('Arguments must be valid JSON.');
          return;
        }
        try {
          const res = await fetch(CALL_API, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ serverId: selectedServerId, tool: toolName, arguments: parsedArgs, asTask }),
          });
          const data = await res.json();
          if (!res.ok || !data.ok) throw new Error(data.error?.message || t('actionFailed'));
          setCallResult(data);
          if (data.isTask) {
            await loadTasks();
            setTab('tasks');
          }
        } catch (err) {
          setError(err instanceof Error ? err.message : t('actionFailed'));
        }
      }

      async function taskAction(task, action) {
        setError(null);
        let input;
        if (action === 'update') {
          const raw = taskInputs[task.taskId] || '';
          try { input = JSON.parse(raw); } catch { input = raw; }
        }
        try {
          const res = await fetch(TASKS_API, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ action, serverId: task.serverId, taskId: task.taskId, input }),
          });
          const data = await res.json();
          if (!res.ok || !data.ok) throw new Error(data.error?.message || t('actionFailed'));
          await loadTasks();
        } catch (err) {
          setError(err instanceof Error ? err.message : t('actionFailed'));
        }
      }

      async function loadApp(uri) {
        if (!selectedServerId || !uri) return;
        setError(null);
        try {
          const res = await fetch(
            `${RESOURCES_API}?serverId=${encodeURIComponent(selectedServerId)}&uri=${encodeURIComponent(uri)}&mode=app`,
            { cache: 'no-store' },
          );
          const data = await res.json();
          if (!res.ok || !data.ok) throw new Error(data.error?.message || t('actionFailed'));
          setLoadedApp(data.app);
          setAppUri(uri);
          setTab('apps');
        } catch (err) {
          setError(err instanceof Error ? err.message : t('actionFailed'));
        }
      }

      const tabs = [
        { id: 'servers', label: t('tabServers') },
        { id: 'tools', label: t('tabTools') },
        { id: 'tasks', label: `${t('tabTasks')} (${tasks.length})` },
        { id: 'apps', label: t('tabApps') },
      ];

      let body = null;
      if (tab === 'servers') {
        body = h('div', { className: 'mcp-col' },
          h('form', { className: 'mcp-card', onSubmit: saveServer },
            h('strong', null, t('addServer')),
            h('div', { className: 'mcp-row' },
              h('label', { className: 'mcp-field', style: { flex: '1 1 180px' } },
                h('span', { className: 'mcp-label' }, t('serverName')),
                h('input', { className: 'mcp-input', value: formName, onChange: (e) => setFormName(e.target.value), placeholder: 'My MCP Server' })),
              h('label', { className: 'mcp-field', style: { flex: '2 1 260px' } },
                h('span', { className: 'mcp-label' }, t('serverUrl')),
                h('input', { className: 'mcp-input', value: formUrl, onChange: (e) => setFormUrl(e.target.value), placeholder: 'https://mcp.example.com/mcp' })),
              h('label', { className: 'mcp-field', style: { flex: '0 0 150px' } },
                h('span', { className: 'mcp-label' }, t('serverVersion')),
                h('select', { className: 'mcp-input', value: formVersion, onChange: (e) => setFormVersion(e.target.value) },
                  h('option', { value: '2026-07-28' }, '2026-07-28 (stateless)'),
                  h('option', { value: '2025-11-25' }, '2025-11-25 (legacy)')))),
            h('label', { className: 'mcp-field' },
              h('span', { className: 'mcp-label' }, t('serverToken')),
              h('input', { className: 'mcp-input', type: 'password', value: formToken, onChange: (e) => setFormToken(e.target.value) })),
            h('div', { className: 'mcp-row' },
              h('label', { className: 'mcp-row', style: { cursor: 'pointer' } },
                h('input', { type: 'checkbox', checked: formTasks, onChange: (e) => setFormTasks(e.target.checked) }),
                h('span', null, t('extTasks'))),
              h('label', { className: 'mcp-row', style: { cursor: 'pointer' } },
                h('input', { type: 'checkbox', checked: formUi, onChange: (e) => setFormUi(e.target.checked) }),
                h('span', null, t('extUi')))),
            h('div', null,
              h('button', { type: 'submit', className: 'mcp-btn mcp-btnPrimary' }, t('saveServer')))),
          servers.length === 0
            ? h('div', { className: 'mcp-card' }, t('noServers'))
            : servers.map((srv) => h('div', { key: srv.id, className: 'mcp-card' },
              h('div', { className: 'mcp-row', style: { justifyContent: 'space-between' } },
                h('div', { className: 'mcp-row' },
                  h('strong', null, srv.name),
                  h('span', { className: 'mcp-badge mcp-badgeOk' }, srv.protocolVersion),
                  srv.hasToken ? h('span', { className: 'mcp-badge' }, t('tokenSaved')) : null),
                h('div', { className: 'mcp-row' },
                  h('button', { type: 'button', className: 'mcp-btn', onClick: () => { void testServer(srv.id); } }, t('testServer')),
                  h('button', { type: 'button', className: 'mcp-btn mcp-btnDanger', onClick: () => { void removeServer(srv.id); } }, t('deleteServer')))),
              h('div', { className: 'mcp-sub' }, srv.url))));
      } else if (tab === 'tools') {
        body = h('div', { className: 'mcp-col' },
          h('div', { className: 'mcp-card' },
            h('div', { className: 'mcp-row' },
              h('select', { className: 'mcp-input', value: selectedServerId, onChange: (e) => setSelectedServerId(e.target.value) },
                h('option', { value: '' }, t('selectServer')),
                servers.map((s) => h('option', { key: s.id, value: s.id }, `${s.name} (${s.protocolVersion})`))),
              h('button', {
                type: 'button',
                className: 'mcp-btn mcp-btnPrimary',
                disabled: !selectedServerId,
                onClick: () => { void discoverTools(selectedServerId); },
              }, t('discoverTools'))),
            h('label', { className: 'mcp-field' },
              h('span', { className: 'mcp-label' }, t('toolArgs')),
              h('textarea', { className: 'mcp-input mcp-textarea', value: toolArgs, onChange: (e) => setToolArgs(e.target.value) }))),
          tools.length === 0
            ? h('div', { className: 'mcp-card' }, t('noTools'))
            : tools.map((tool) => h('div', { key: tool.name, className: 'mcp-card' },
              h('div', { className: 'mcp-row', style: { justifyContent: 'space-between' } },
                h('div', { className: 'mcp-row' },
                  h('strong', null, tool.name),
                  tool.uiResourceUri ? h('span', { className: 'mcp-badge mcp-badgeOk' }, 'MCP App') : null),
                h('div', { className: 'mcp-row' },
                  h('button', { type: 'button', className: 'mcp-btn mcp-btnPrimary', onClick: () => { void runTool(tool.name, false); } }, t('runTool')),
                  h('button', { type: 'button', className: 'mcp-btn', onClick: () => { void runTool(tool.name, true); } }, t('runAsTask')),
                  tool.uiResourceUri
                    ? h('button', { type: 'button', className: 'mcp-btn', onClick: () => { void loadApp(tool.uiResourceUri); } }, t('openApp'))
                    : null)),
              tool.description ? h('div', { className: 'mcp-sub' }, tool.description) : null)),
          callResult ? h('pre', { className: 'mcp-pre' }, JSON.stringify(callResult, null, 2)) : null);
      } else if (tab === 'tasks') {
        body = h('div', { className: 'mcp-col' },
          tasks.length === 0
            ? h('div', { className: 'mcp-card' }, t('noTasks'))
            : tasks.map((task) => h('div', { key: `${task.serverId}:${task.taskId}`, className: 'mcp-card' },
              h('div', { className: 'mcp-row', style: { justifyContent: 'space-between' } },
                h('div', { className: 'mcp-row' },
                  h('strong', null, task.taskId),
                  h('span', { className: 'mcp-badge ' + (task.status === 'completed' ? 'mcp-badgeOk' : 'mcp-badgeWarn') }, task.status)),
                h('div', { className: 'mcp-row' },
                  h('button', { type: 'button', className: 'mcp-btn', onClick: () => { void taskAction(task, 'get'); } }, t('pollTask')),
                  h('button', { type: 'button', className: 'mcp-btn mcp-btnDanger', onClick: () => { void taskAction(task, 'cancel'); } }, t('cancelTask')))),
              task.statusMessage ? h('div', { className: 'mcp-sub' }, task.statusMessage) : null,
              task.status === 'input_required'
                ? h('div', { className: 'mcp-row' },
                  h('input', {
                    className: 'mcp-input',
                    placeholder: t('taskInputPlaceholder'),
                    value: taskInputs[task.taskId] || '',
                    onChange: (e) => setTaskInputs((prev) => ({ ...prev, [task.taskId]: e.target.value })),
                  }),
                  h('button', { type: 'button', className: 'mcp-btn mcp-btnPrimary', onClick: () => { void taskAction(task, 'update'); } }, t('submitInput')))
                : null,
              task.result ? h('pre', { className: 'mcp-pre' }, JSON.stringify(task.result, null, 2)) : null)));
      } else {
        body = h('div', { className: 'mcp-col' },
          h('div', { className: 'mcp-card' },
            h('p', { className: 'mcp-sub', style: { margin: 0 } }, t('appNotice')),
            h('div', { className: 'mcp-row' },
              h('input', {
                className: 'mcp-input',
                style: { flex: 1 },
                placeholder: 'ui://server/dashboard.html',
                value: appUri,
                onChange: (e) => setAppUri(e.target.value),
              }),
              h('button', {
                type: 'button',
                className: 'mcp-btn mcp-btnPrimary',
                disabled: !selectedServerId || !appUri.startsWith('ui://'),
                onClick: () => { void loadApp(appUri); },
              }, t('loadApp')))),
          loadedApp
            ? h('div', { className: 'mcp-card' },
              h('strong', null, loadedApp.uri),
              h('iframe', {
                className: 'mcp-iframe',
                title: loadedApp.uri,
                sandbox: 'allow-scripts',
                referrerPolicy: 'no-referrer',
                srcDoc: loadedApp.html,
              }))
            : h('div', { className: 'mcp-card' }, t('noAppLoaded')));
      }

      return h('div', { className: 'mcp-page' },
        h('style', null, STYLES),
        h('div', { className: 'mcp-inner' },
          h('div', { className: 'mcp-head' },
            h('div', { className: 'mcp-brand' },
              h('div', { className: 'mcp-avatar' }, h(PanelIcon, { size: 20 })),
              h('div', null,
                h('h1', { className: 'mcp-title' }, t('title')),
                h('p', { className: 'mcp-sub' }, t('subtitle')))),
            h('button', {
              type: 'button',
              className: 'mcp-btn',
              onClick: () => { void loadServers(); void loadTasks(); },
            }, t('refresh'))),
          h('div', { className: 'mcp-tabs', role: 'tablist' },
            tabs.map((item) => h('button', {
              key: item.id,
              type: 'button',
              role: 'tab',
              'aria-selected': tab === item.id,
              className: 'mcp-tab' + (tab === item.id ? ' mcp-tabActive' : ''),
              onClick: () => setTab(item.id),
            }, item.label))),
          notice ? h('p', { className: 'mcp-banner mcp-bannerOk', role: 'status' }, notice) : null,
          error ? h('p', { className: 'mcp-banner mcp-bannerErr', role: 'alert' }, error) : null,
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
        }, 'mcp-client: dictionaries');
        const t = ctx.locale.bind(NS);
        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: PANEL_ID,
          locale: NS,
        }, Panel));
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: PANEL_ID,
          order: 30,
          locale: NS,
          label: () => t('panel'),
        }, PanelIcon));
      },
    };
  },
});
