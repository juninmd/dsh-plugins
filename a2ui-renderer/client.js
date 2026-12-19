/* Client half of the A2UI Surfaces renderer bundle. */
window.__ModuleLoader__.load({
  id: '@local/a2ui-renderer',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useEffect, useState } = React;

    const NS = 'a2uiRenderer';
    const PANEL_ID = 'a2ui-renderer';
    const SURFACES_API = '/api/a2ui/surfaces';
    const MESSAGES_API = '/api/a2ui/messages';
    const ACTIONS_API = '/api/a2ui/actions';

    const en = {
      panel: 'A2UI',
      title: 'A2UI Surfaces',
      subtitle: 'Interactive agent-generated UI surfaces (v0.9 / v0.9.1 / v1.0).',
      refresh: 'Refresh',
      refreshing: 'Refreshing…',
      clearAll: 'Clear all',
      composer: 'JSON Composer',
      hideComposer: 'Hide Composer',
      applyMessages: 'Render JSON',
      loadApprovalSample: 'Sample: Approval Card',
      loadFormSample: 'Sample: Form Surface',
      composerPlaceholder: 'Paste A2UI JSON message, array, JSONL, or <a2ui-json> block…',
      emptyTitle: 'No active surfaces',
      emptyText: 'Ask the agent to render a card, form, or approval screen using a2ui_render, or open JSON Composer to preview one.',
      pendingActions: '{n} pending action(s)',
      actionSent: 'Action "{name}" sent to host.',
      surfaceCleared: 'All surfaces cleared.',
      messagesApplied: 'Rendered {n} message(s).',
      inspectJson: 'Inspect JSON',
      hideJson: 'Hide JSON',
      loadFailed: 'Could not load surfaces.',
      sendFailed: 'Request failed.',
      versionLabel: 'Spec {version}',
      unsupportedComponent: 'Unsupported component: {name}',
      blockedUrl: 'Blocked unsafe URL',
    };

    const pt = {
      panel: 'A2UI',
      title: 'Superfícies A2UI',
      subtitle: 'Interfaces interativas geradas por agentes (v0.9 / v0.9.1 / v1.0).',
      refresh: 'Atualizar',
      refreshing: 'Atualizando…',
      clearAll: 'Limpar tudo',
      composer: 'Editor JSON',
      hideComposer: 'Ocultar editor',
      applyMessages: 'Renderizar JSON',
      loadApprovalSample: 'Exemplo: Card de Aprovação',
      loadFormSample: 'Exemplo: Formulário',
      composerPlaceholder: 'Cole uma mensagem JSON A2UI, array, JSONL ou bloco <a2ui-json>…',
      emptyTitle: 'Nenhuma superfície ativa',
      emptyText: 'Peça ao agente para renderizar um card, formulário ou aprovação com a2ui_render, ou abra o Editor JSON para testar.',
      pendingActions: '{n} ação(ões) pendente(s)',
      actionSent: 'Ação "{name}" enviada ao host.',
      surfaceCleared: 'Todas as superfícies foram limpas.',
      messagesApplied: '{n} mensagem(ns) renderizada(s).',
      inspectJson: 'Ver JSON',
      hideJson: 'Ocultar JSON',
      loadFailed: 'Não foi possível carregar as superfícies.',
      sendFailed: 'Falha na requisição.',
      versionLabel: 'Spec {version}',
      unsupportedComponent: 'Componente não suportado: {name}',
      blockedUrl: 'URL insegura bloqueada',
    };

    const STYLES = `
.a2ui-page { height: 100%; overflow-y: auto; overflow-x: hidden; box-sizing: border-box; background: var(--dsw-alias-bg-base, transparent); color: var(--dsw-alias-label-primary, #1f2937); font-size: 14px; line-height: 1.5; }
.a2ui-inner { max-width: 980px; margin: 0 auto; padding: 0 clamp(24px, 4vw, 48px) 48px; box-sizing: border-box; display: flex; flex-direction: column; gap: 18px; }
@media (max-width: 767px) { .a2ui-inner { padding-inline: 20px; } }
.a2ui-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 16px; padding: 28px 0 6px; }
[data-platform='darwin'] .a2ui-head { padding-top: calc(28px + var(--dsh-frame-top-clearance, 0px)); }
.a2ui-brand { display: flex; align-items: center; gap: 12px; min-width: 0; }
.a2ui-avatar { width: 38px; height: 38px; flex: none; border-radius: 10px; display: inline-flex; align-items: center; justify-content: center; background: color-mix(in srgb, var(--dsw-alias-brand-primary, #2f8a76) 14%, var(--dsw-alias-bg-layer-2, transparent)); border: 1px solid color-mix(in srgb, var(--dsw-alias-brand-primary, #2f8a76) 30%, var(--dsw-alias-border-l2, transparent)); color: var(--dsw-alias-brand-primary, #2f8a76); }
.a2ui-title { margin: 0; font-size: 20px; line-height: 28px; font-weight: 500; letter-spacing: -0.01em; }
.a2ui-sub { margin: 2px 0 0; font-size: 13px; line-height: 20px; color: var(--dsw-alias-label-secondary, #64748b); }
.a2ui-actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.a2ui-btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 32px; padding: 0 12px; border: 1px solid var(--dsw-alias-border-l2, rgba(127,127,127,.32)); border-radius: 8px; background: var(--dsw-alias-bg-layer-1, transparent); color: var(--dsw-alias-label-primary, inherit); font: inherit; font-size: 13px; line-height: 20px; font-weight: 400; cursor: pointer; transition: background 140ms ease, border-color 140ms ease, transform 80ms ease; }
.a2ui-btn:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-2, rgba(127,127,127,.1)); border-color: color-mix(in srgb, var(--dsw-alias-label-secondary, #888) 45%, transparent); }
.a2ui-btn:active:not(:disabled) { transform: translateY(0.5px); }
.a2ui-btn:disabled { opacity: 0.5; cursor: default; }
.a2ui-btn:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary, #4b6b8c); outline-offset: 2px; }
@media (pointer: coarse) { .a2ui-btn { min-height: 40px; height: auto; padding-block: 8px; } }
.a2ui-btnPrimary { background: var(--dsw-alias-brand-primary, #2f8a76); border-color: var(--dsw-alias-brand-primary, #2f8a76); color: #fff; font-weight: 500; box-shadow: 0 1px 2px rgba(0,0,0,.16); }
.a2ui-btnPrimary:hover:not(:disabled) { filter: brightness(1.07); background: var(--dsw-alias-brand-primary, #2f8a76); }
.a2ui-btnDanger { color: var(--dsw-alias-state-error-primary, #c24141); }
.a2ui-btnDanger:hover:not(:disabled) { background: color-mix(in srgb, var(--dsw-alias-state-error-primary, #c24141) 12%, transparent); border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary, #c24141) 40%, transparent); }
.a2ui-banner { margin: 0; padding: 10px 14px; border-radius: 10px; font-size: 13px; line-height: 20px; border: 1px solid var(--dsw-alias-border-l2, rgba(127,127,127,.3)); }
.a2ui-bannerOk { color: var(--dsw-alias-state-success-primary, #1f6f5e); border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary, #2f8a76) 38%, transparent); background: color-mix(in srgb, var(--dsw-alias-state-success-primary, #2f8a76) 10%, transparent); }
.a2ui-bannerErr { color: var(--dsw-alias-state-error-primary, #c24141); border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary, #c24141) 38%, transparent); background: color-mix(in srgb, var(--dsw-alias-state-error-primary, #c24141) 10%, transparent); }
.a2ui-card { border: 1px solid var(--dsw-alias-border-l2, rgba(127,127,127,.26)); border-radius: 12px; background: var(--dsw-alias-bg-layer-1, transparent); padding: 16px 18px; display: flex; flex-direction: column; gap: 12px; box-shadow: 0 1px 2px rgba(0,0,0,.06); transition: border-color 150ms ease; }
.a2ui-card:hover { border-color: color-mix(in srgb, var(--dsw-alias-brand-primary, #2f8a76) 28%, var(--dsw-alias-border-l2, rgba(127,127,127,.28))); }
.a2ui-card strong { font-weight: 500; }
.a2ui-surfaceHead { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; }
.a2ui-badge { display: inline-flex; align-items: center; height: 22px; padding: 0 9px; border-radius: 999px; font-size: 11px; line-height: 16px; font-weight: 500; border: 1px solid var(--dsw-alias-border-l1, rgba(127,127,127,.28)); background: var(--dsw-alias-bg-layer-2, rgba(127,127,127,.08)); color: var(--dsw-alias-label-secondary, inherit); }
.a2ui-badgeSuccess { color: var(--dsw-alias-state-success-primary, #1f6f5e); border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary, #2f8a76) 35%, transparent); background: color-mix(in srgb, var(--dsw-alias-state-success-primary, #2f8a76) 12%, transparent); }
.a2ui-badgeWarn { color: var(--dsw-alias-state-warn-primary, #92400e); border-color: color-mix(in srgb, var(--dsw-alias-state-warn-primary, #d97706) 35%, transparent); background: color-mix(in srgb, var(--dsw-alias-state-warn-primary, #d97706) 12%, transparent); }
.a2ui-badgeError { color: var(--dsw-alias-state-error-primary, #991b1b); border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary, #c24141) 35%, transparent); background: color-mix(in srgb, var(--dsw-alias-state-error-primary, #c24141) 12%, transparent); }
.a2ui-col { display: flex; flex-direction: column; gap: 10px; }
.a2ui-row { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
.a2ui-field { display: flex; flex-direction: column; gap: 5px; }
.a2ui-label { font-size: 12px; line-height: 16px; font-weight: 500; color: var(--dsw-alias-label-secondary, inherit); }
.a2ui-input { box-sizing: border-box; border: 1px solid var(--dsw-alias-border-l2, rgba(127,127,127,.32)); background: var(--dsw-alias-bg-base, transparent); color: var(--dsw-alias-label-primary, inherit); border-radius: 8px; padding: 8px 11px; font: inherit; font-size: 13px; line-height: 20px; transition: border-color 140ms ease; }
.a2ui-input:focus { border-color: var(--dsw-alias-brand-primary, #2f8a76); }
.a2ui-input:focus-visible { outline: 2px solid color-mix(in srgb, var(--dsw-alias-brand-primary, #2f8a76) 55%, transparent); outline-offset: 1px; }
.a2ui-textarea { min-height: 120px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; line-height: 18px; }
.a2ui-divider { border: none; border-top: 1px solid var(--dsw-alias-border-l1, rgba(127,127,127,.22)); margin: 4px 0; }
.a2ui-progressWrap { height: 8px; border-radius: 999px; background: var(--dsw-alias-bg-layer-2, rgba(127,127,127,.2)); overflow: hidden; }
.a2ui-progressBar { height: 100%; border-radius: 999px; background: var(--dsw-alias-brand-primary, #2f8a76); transition: width 220ms ease; }
.a2ui-pre { margin: 0; padding: 14px; border-radius: 10px; border: 1px solid var(--dsw-alias-border-l1, rgba(127,127,127,.22)); background: var(--dsw-alias-bg-base, rgba(127,127,127,.08)); color: var(--dsw-alias-label-primary, inherit); font: 12px/1.55 ui-monospace, SFMono-Regular, Menlo, monospace; overflow: auto; max-height: 280px; }
.a2ui-empty { text-align: center; padding: 44px 24px; border: 1px dashed var(--dsw-alias-border-l2, rgba(127,127,127,.35)); border-radius: 12px; background: var(--dsw-alias-bg-layer-1, transparent); display: flex; flex-direction: column; align-items: center; gap: 8px; }
.a2ui-modal { border: 1px solid var(--dsw-alias-border-l2, rgba(127,127,127,.35)); border-radius: 12px; padding: 16px; background: var(--dsw-alias-bg-layer-2, rgba(127,127,127,.06)); }
`;

    const APPROVAL_SAMPLE = [
      {
        version: 'v1.0',
        createSurface: {
          surfaceId: 'deploy-approval',
          title: 'Deploy Approval',
          dataModel: {
            service: 'api-gateway',
            version: 'v2.8.0',
            env: 'production',
            reason: 'Stateless MCP 2026-07-28 rollout',
          },
        },
      },
      {
        version: 'v1.0',
        updateComponents: {
          surfaceId: 'deploy-approval',
          rootId: 'root',
          components: [
            { id: 'root', component: 'Card', children: ['hdr', 'meta', 'div1', 'reason', 'btns'] },
            { id: 'hdr', component: 'Row', children: ['title', 'envBadge'] },
            { id: 'title', component: 'Heading', text: 'Approve production deploy?' },
            { id: 'envBadge', component: 'Badge', text: { path: '/env' }, variant: 'warn' },
            { id: 'meta', component: 'Text', text: { path: '/version' } },
            { id: 'div1', component: 'Divider' },
            { id: 'reason', component: 'TextField', label: 'Approval note', value: { path: '/reason' } },
            { id: 'btns', component: 'Row', children: ['approveBtn', 'rejectBtn'] },
            {
              id: 'approveBtn',
              component: 'Button',
              label: 'Approve',
              variant: 'primary',
              action: { name: 'approve_deploy', context: { service: { path: '/service' }, note: { path: '/reason' } } },
            },
            {
              id: 'rejectBtn',
              component: 'Button',
              label: 'Reject',
              variant: 'danger',
              action: { name: 'reject_deploy', context: { service: { path: '/service' } } },
            },
          ],
        },
      },
    ];

    const FORM_SAMPLE = [
      {
        version: 'v1.0',
        createSurface: {
          surfaceId: 'mcp-quick-form',
          title: 'Task Input Form',
          dataModel: { taskName: 'Weekly PR digest', schedule: 'daily', notify: true, progress: 65 },
        },
      },
      {
        version: 'v1.0',
        updateComponents: {
          surfaceId: 'mcp-quick-form',
          rootId: 'root',
          components: [
            { id: 'root', component: 'Column', children: ['h1', 'name', 'freq', 'notify', 'prog', 'submit'] },
            { id: 'h1', component: 'Heading', text: 'Configure Agent Reminder' },
            { id: 'name', component: 'TextField', label: 'Task name', value: { path: '/taskName' } },
            {
              id: 'freq',
              component: 'Select',
              label: 'Frequency',
              value: { path: '/schedule' },
              options: [
                { label: 'Daily', value: 'daily' },
                { label: 'Weekly', value: 'weekly' },
                { label: 'Hourly', value: 'hourly' },
              ],
            },
            { id: 'notify', component: 'CheckBox', label: 'Send interactive card notification', value: { path: '/notify' } },
            { id: 'prog', component: 'ProgressBar', label: 'Readiness', value: { path: '/progress' }, max: 100 },
            {
              id: 'submit',
              component: 'Button',
              label: 'Save Schedule',
              variant: 'primary',
              action: {
                name: 'save_schedule',
                context: {
                  taskName: { path: '/taskName' },
                  schedule: { path: '/schedule' },
                  notify: { path: '/notify' },
                },
              },
            },
          ],
        },
      },
    ];

    function safeFormat(template, vars) {
      return String(template).replace(/\{(\w+)\}/g, (_m, k) => (vars && vars[k] !== undefined ? String(vars[k]) : ''));
    }

    function safeUrl(raw) {
      if (typeof raw !== 'string') return null;
      try {
        const parsed = new URL(raw.trim());
        return parsed.protocol === 'https:' || parsed.protocol === 'http:' || parsed.protocol === 'mailto:'
          ? parsed.toString()
          : null;
      } catch {
        return null;
      }
    }

    function getPointer(model, pointer) {
      if (!pointer || pointer === '/' || typeof pointer !== 'string' || !pointer.startsWith('/')) {
        return pointer === '/' ? model : undefined;
      }
      const segments = pointer.slice(1).split('/').map((s) => s.replace(/~1/g, '/').replace(/~0/g, '~'));
      let cur = model;
      for (const seg of segments) {
        if (seg === '__proto__' || seg === 'constructor' || seg === 'prototype') return undefined;
        if (cur === null || typeof cur !== 'object') return undefined;
        cur = Array.isArray(cur) ? cur[Number(seg)] : cur[seg];
      }
      return cur;
    }

    function setPointer(model, pointer, value) {
      if (!pointer || pointer === '/' || typeof pointer !== 'string' || !pointer.startsWith('/')) {
        return value;
      }
      const segments = pointer.slice(1).split('/').map((s) => s.replace(/~1/g, '/').replace(/~0/g, '~'));
      const root = model && typeof model === 'object' && !Array.isArray(model) ? { ...model } : {};
      let cur = root;
      for (let i = 0; i < segments.length - 1; i += 1) {
        const key = segments[i];
        if (key === '__proto__' || key === 'constructor' || key === 'prototype') return root;
        const existing = cur[key];
        cur[key] = existing && typeof existing === 'object' && !Array.isArray(existing) ? { ...existing } : {};
        cur = cur[key];
      }
      const last = segments[segments.length - 1];
      if (last === '__proto__' || last === 'constructor' || last === 'prototype') return root;
      cur[last] = value;
      return root;
    }

    function resolveBinding(model, binding, fallback) {
      if (binding === undefined || binding === null) return fallback;
      if (typeof binding === 'object' && !Array.isArray(binding)) {
        if (typeof binding.path === 'string') {
          const val = getPointer(model, binding.path);
          return val === undefined ? fallback : val;
        }
        if (Object.prototype.hasOwnProperty.call(binding, 'literalString')) return binding.literalString;
        if (Object.prototype.hasOwnProperty.call(binding, 'literalNumber')) return binding.literalNumber;
        if (Object.prototype.hasOwnProperty.call(binding, 'literalBoolean')) return binding.literalBoolean;
      }
      return binding;
    }

    function resolveContext(model, rawContext) {
      if (!rawContext || typeof rawContext !== 'object' || Array.isArray(rawContext)) return {};
      const out = {};
      for (const [key, val] of Object.entries(rawContext)) {
        out[key] = resolveBinding(model, val, null);
      }
      return out;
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
      h('rect', { x: 3, y: 4, width: 18, height: 16, rx: 3 }),
      h('rect', { x: 6, y: 7, width: 7, height: 4, rx: 1 }),
      h('line', { x1: 6, y1: 14, x2: 18, y2: 14 }),
      h('line', { x1: 6, y1: 17, x2: 12, y2: 17 }));
    }

    function SurfaceView({ surface, t, onAction }) {
      const [localModel, setLocalModel] = useState(surface.dataModel || {});
      const [showJson, setShowJson] = useState(false);

      useEffect(() => {
        setLocalModel(surface.dataModel || {});
      }, [surface.updatedAt]);

      const byId = {};
      for (const comp of surface.components || []) {
        byId[comp.id] = comp;
      }

      function updateField(binding, nextValue) {
        if (binding && typeof binding === 'object' && typeof binding.path === 'string') {
          setLocalModel((prev) => setPointer(prev, binding.path, nextValue));
        }
      }

      function renderChildren(ids) {
        if (!Array.isArray(ids)) return null;
        return ids.map((id) => renderNode(id, 0));
      }

      function renderNode(id, depth) {
        if (depth > 20) return null;
        const comp = byId[id];
        if (!comp) return null;
        const type = comp.component;
        const key = `${surface.surfaceId}:${comp.id}`;

        if (type === 'Column') {
          return h('div', { key, className: 'a2ui-col' }, renderChildren(comp.children));
        }
        if (type === 'Row') {
          return h('div', { key, className: 'a2ui-row' }, renderChildren(comp.children));
        }
        if (type === 'Card') {
          return h('div', { key, className: 'a2ui-card' }, renderChildren(comp.children));
        }
        if (type === 'Modal') {
          return h('div', { key, className: 'a2ui-modal' }, renderChildren(comp.children));
        }
        if (type === 'Heading') {
          return h('h3', { key, style: { margin: 0, fontSize: 16, fontWeight: 650 } },
            String(resolveBinding(localModel, comp.text, '')));
        }
        if (type === 'Text') {
          return h('p', { key, style: { margin: 0 } },
            String(resolveBinding(localModel, comp.text, '')));
        }
        if (type === 'Badge') {
          const variant = comp.variant === 'success'
            ? ' a2ui-badgeSuccess'
            : comp.variant === 'warn'
              ? ' a2ui-badgeWarn'
              : comp.variant === 'error'
                ? ' a2ui-badgeError'
                : '';
          return h('span', { key, className: 'a2ui-badge' + variant },
            String(resolveBinding(localModel, comp.text, '')));
        }
        if (type === 'Divider') {
          return h('hr', { key, className: 'a2ui-divider' });
        }
        if (type === 'ProgressBar') {
          const max = Number(comp.max) > 0 ? Number(comp.max) : 100;
          const val = Math.max(0, Math.min(max, Number(resolveBinding(localModel, comp.value, 0)) || 0));
          const pct = Math.round((val / max) * 100);
          return h('div', { key, className: 'a2ui-field' },
            comp.label ? h('span', { className: 'a2ui-label' }, `${resolveBinding(localModel, comp.label, '')} (${pct}%)`) : null,
            h('div', { className: 'a2ui-progressWrap', role: 'progressbar', 'aria-valuenow': val, 'aria-valuemax': max },
              h('div', { className: 'a2ui-progressBar', style: { width: `${pct}%` } })));
        }
        if (type === 'Image') {
          const url = safeUrl(resolveBinding(localModel, comp.url, ''));
          if (!url) return h('span', { key, className: 'a2ui-badge a2ui-badgeError' }, t('blockedUrl'));
          return h('img', {
            key,
            src: url,
            alt: String(resolveBinding(localModel, comp.alt, '')),
            style: { maxWidth: '100%', borderRadius: 8 },
          });
        }
        if (type === 'List') {
          const items = resolveBinding(localModel, comp.items, []);
          if (!Array.isArray(items)) return null;
          return h('ul', { key, style: { margin: 0, paddingLeft: 20 } },
            items.map((item, idx) => h('li', { key: `${key}-${idx}` },
              typeof item === 'object' ? JSON.stringify(item) : String(item))));
        }
        if (type === 'TextField') {
          const val = String(resolveBinding(localModel, comp.value, '') ?? '');
          return h('label', { key, className: 'a2ui-field' },
            comp.label ? h('span', { className: 'a2ui-label' }, String(resolveBinding(localModel, comp.label, ''))) : null,
            h('input', {
              className: 'a2ui-input',
              type: 'text',
              value: val,
              placeholder: comp.placeholder ? String(comp.placeholder) : undefined,
              onChange: (e) => updateField(comp.value, e.target.value),
            }));
        }
        if (type === 'TextArea') {
          const val = String(resolveBinding(localModel, comp.value, '') ?? '');
          return h('label', { key, className: 'a2ui-field' },
            comp.label ? h('span', { className: 'a2ui-label' }, String(resolveBinding(localModel, comp.label, ''))) : null,
            h('textarea', {
              className: 'a2ui-input a2ui-textarea',
              value: val,
              onChange: (e) => updateField(comp.value, e.target.value),
            }));
        }
        if (type === 'DateTimeInput') {
          const val = String(resolveBinding(localModel, comp.value, '') ?? '');
          return h('label', { key, className: 'a2ui-field' },
            comp.label ? h('span', { className: 'a2ui-label' }, String(resolveBinding(localModel, comp.label, ''))) : null,
            h('input', {
              className: 'a2ui-input',
              type: comp.enableTime ? 'datetime-local' : 'date',
              value: val,
              onChange: (e) => updateField(comp.value, e.target.value),
            }));
        }
        if (type === 'CheckBox') {
          const checked = Boolean(resolveBinding(localModel, comp.value, false));
          return h('label', { key, className: 'a2ui-row', style: { cursor: 'pointer' } },
            h('input', {
              type: 'checkbox',
              checked,
              onChange: (e) => updateField(comp.value, e.target.checked),
            }),
            h('span', null, String(resolveBinding(localModel, comp.label, ''))));
        }
        if (type === 'Select') {
          const val = String(resolveBinding(localModel, comp.value, '') ?? '');
          const options = Array.isArray(comp.options) ? comp.options : [];
          return h('label', { key, className: 'a2ui-field' },
            comp.label ? h('span', { className: 'a2ui-label' }, String(resolveBinding(localModel, comp.label, ''))) : null,
            h('select', {
              className: 'a2ui-input',
              value: val,
              onChange: (e) => updateField(comp.value, e.target.value),
            }, options.map((opt, idx) => h('option', { key: `${key}-opt-${idx}`, value: String(opt.value) },
              String(opt.label ?? opt.value)))));
        }
        if (type === 'Button') {
          const variant = comp.variant === 'primary'
            ? ' a2ui-btnPrimary'
            : comp.variant === 'danger'
              ? ' a2ui-btnDanger'
              : '';
          const actionSpec = comp.action || {};
          return h('button', {
            key,
            type: 'button',
            className: 'a2ui-btn' + variant,
            onClick: () => onAction({
              surfaceId: surface.surfaceId,
              name: actionSpec.name || 'click',
              sourceComponentId: comp.id,
              context: resolveContext(localModel, actionSpec.context),
              dataModel: localModel,
            }),
          }, String(resolveBinding(localModel, comp.label ?? comp.text, 'Action')));
        }

        return h('span', { key, className: 'a2ui-badge a2ui-badgeWarn' },
          safeFormat(t('unsupportedComponent'), { name: type }));
      }

      return h('section', { className: 'a2ui-card' },
        h('div', { className: 'a2ui-surfaceHead' },
          h('div', { className: 'a2ui-row' },
            h('strong', null, surface.title || surface.surfaceId),
            h('span', { className: 'a2ui-badge' }, safeFormat(t('versionLabel'), { version: surface.version || 'v1.0' }))),
          h('button', {
            type: 'button',
            className: 'a2ui-btn',
            onClick: () => setShowJson((prev) => !prev),
          }, showJson ? t('hideJson') : t('inspectJson'))),
        renderNode(surface.rootId || 'root', 0),
        showJson ? h('pre', { className: 'a2ui-pre' }, JSON.stringify({ ...surface, dataModel: localModel }, null, 2)) : null);
    }

    function Panel({ locale }) {
      const t = locale && typeof locale.bind === 'function' ? locale.bind(NS) : (k) => en[k] || k;
      const [surfaces, setSurfaces] = useState([]);
      const [pendingActions, setPendingActions] = useState(0);
      const [busy, setBusy] = useState(false);
      const [notice, setNotice] = useState(null);
      const [error, setError] = useState(null);
      const [showComposer, setShowComposer] = useState(false);
      const [composerText, setComposerText] = useState('');

      async function loadSurfaces() {
        setBusy(true);
        setError(null);
        try {
          const res = await fetch(SURFACES_API, { cache: 'no-store' });
          const data = await res.json();
          if (!res.ok || !data.ok) throw new Error(data.error?.message || t('loadFailed'));
          setSurfaces(Array.isArray(data.surfaces) ? data.surfaces : []);
          setPendingActions(Number(data.pendingActions) || 0);
        } catch (err) {
          setError(err instanceof Error ? err.message : t('loadFailed'));
        } finally {
          setBusy(false);
        }
      }

      useEffect(() => {
        void loadSurfaces();
      }, []);

      async function sendMessages(payload) {
        setBusy(true);
        setError(null);
        setNotice(null);
        try {
          const res = await fetch(MESSAGES_API, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ messages: payload }),
          });
          const data = await res.json();
          if (!res.ok || !data.ok) throw new Error(data.error?.message || t('sendFailed'));
          setSurfaces(Array.isArray(data.surfaces) ? data.surfaces : []);
          setNotice(safeFormat(t('messagesApplied'), { n: data.applied || 0 }));
        } catch (err) {
          setError(err instanceof Error ? err.message : t('sendFailed'));
        } finally {
          setBusy(false);
        }
      }

      async function handleAction(action) {
        setError(null);
        setNotice(null);
        try {
          const res = await fetch(ACTIONS_API, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(action),
          });
          const data = await res.json();
          if (!res.ok || !data.ok) throw new Error(data.error?.message || t('sendFailed'));
          setNotice(safeFormat(t('actionSent'), { name: action.name }));
          setPendingActions((n) => n + 1);
        } catch (err) {
          setError(err instanceof Error ? err.message : t('sendFailed'));
        }
      }

      async function clearAll() {
        setBusy(true);
        setError(null);
        setNotice(null);
        try {
          const res = await fetch(SURFACES_API, { method: 'DELETE' });
          const data = await res.json();
          if (!res.ok || !data.ok) throw new Error(t('sendFailed'));
          setSurfaces([]);
          setPendingActions(0);
          setNotice(t('surfaceCleared'));
        } catch (err) {
          setError(err instanceof Error ? err.message : t('sendFailed'));
        } finally {
          setBusy(false);
        }
      }

      return h('div', { className: 'a2ui-page' },
        h('style', null, STYLES),
        h('div', { className: 'a2ui-inner' },
          h('div', { className: 'a2ui-head' },
            h('div', { className: 'a2ui-brand' },
              h('div', { className: 'a2ui-avatar' }, h(PanelIcon, { size: 20 })),
              h('div', null,
                h('h1', { className: 'a2ui-title' }, t('title')),
                h('p', { className: 'a2ui-sub' }, t('subtitle')))),
            h('div', { className: 'a2ui-actions' },
              pendingActions > 0
                ? h('span', { className: 'a2ui-badge a2ui-badgeSuccess' }, safeFormat(t('pendingActions'), { n: pendingActions }))
                : null,
              h('button', { type: 'button', className: 'a2ui-btn', onClick: () => setShowComposer((v) => !v) },
                showComposer ? t('hideComposer') : t('composer')),
              h('button', { type: 'button', className: 'a2ui-btn', disabled: busy, onClick: () => { void loadSurfaces(); } },
                busy ? t('refreshing') : t('refresh')),
              h('button', { type: 'button', className: 'a2ui-btn a2ui-btnDanger', disabled: busy, onClick: () => { void clearAll(); } },
                t('clearAll')))),
          notice ? h('p', { className: 'a2ui-banner a2ui-bannerOk', role: 'status' }, notice) : null,
          error ? h('p', { className: 'a2ui-banner a2ui-bannerErr', role: 'alert' }, error) : null,
          showComposer
            ? h('div', { className: 'a2ui-card' },
              h('div', { className: 'a2ui-actions' },
                h('button', {
                  type: 'button',
                  className: 'a2ui-btn',
                  onClick: () => setComposerText(JSON.stringify(APPROVAL_SAMPLE, null, 2)),
                }, t('loadApprovalSample')),
                h('button', {
                  type: 'button',
                  className: 'a2ui-btn',
                  onClick: () => setComposerText(JSON.stringify(FORM_SAMPLE, null, 2)),
                }, t('loadFormSample'))),
              h('textarea', {
                className: 'a2ui-input a2ui-textarea',
                placeholder: t('composerPlaceholder'),
                value: composerText,
                onChange: (e) => setComposerText(e.target.value),
              }),
              h('div', { className: 'a2ui-actions' },
                h('button', {
                  type: 'button',
                  className: 'a2ui-btn a2ui-btnPrimary',
                  disabled: busy || composerText.trim() === '',
                  onClick: () => { void sendMessages(composerText); },
                }, t('applyMessages'))))
            : null,
          surfaces.length === 0
            ? h('div', { className: 'a2ui-empty' },
              h('strong', null, t('emptyTitle')),
              h('p', { className: 'a2ui-sub' }, t('emptyText')))
            : surfaces.map((surface) => h(SurfaceView, {
              key: surface.surfaceId,
              surface,
              t,
              onAction: handleAction,
            }))));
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
        }, 'a2ui-renderer: dictionaries');
        const t = ctx.locale.bind(NS);
        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: PANEL_ID,
          locale: NS,
        }, Panel));
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: PANEL_ID,
          order: 25,
          locale: NS,
          label: () => t('panel'),
        }, PanelIcon));
      },
    };
  },
});
