/**
 * Client kit: what every plugin's browser half needs around its own panel.
 *
 * Inlined into each `client.js` by `scripts/sync-shared.mjs`, because the
 * harness serves one file per plugin. Keep it free of imports.
 */

const KIT_TEXT = {
  en: {
    errorUnauthorized: 'The server refused the token (401).',
    errorForbidden: 'Access denied (403).',
    errorNotFound: 'Not found.',
    errorNetwork: 'Could not reach the server.',
    errorNetworkDns: 'The server name could not be resolved. Check the address.',
    errorNetworkRefused: 'The server refused the connection. Check the address and that it is running.',
    errorNetworkReset: 'The server closed the connection.',
    errorNetworkCertificate: 'The server certificate could not be verified.',
    errorNetworkTls: 'The server did not answer over HTTPS. If it uses plain http, type http:// at the start of the address.',
    errorTimeout: 'The server took too long to respond.',
    errorInvalidResponse: 'The server returned an unexpected response.',
    errorBadRequest: 'The request was refused: {message}',
    errorPayloadTooLarge: 'The content is too large to send.',
    errorAborted: 'The request was cancelled.',
    errorInternalError: 'Something went wrong in the plugin. The harness log has the details.',
    errorUnknown: 'The request failed.',
    unreadable: 'What this plugin had saved could not be read, so it started empty. Nothing was deleted: the file is at {file}. To bring it back, close the harness, repair the file, and name it {original}. If you no longer need it, delete it and this notice goes away.',
    dismiss: 'Dismiss',
  },
  pt: {
    errorUnauthorized: 'O servidor recusou o token (401).',
    errorForbidden: 'Acesso negado (403).',
    errorNotFound: 'Não encontrado.',
    errorNetwork: 'Não foi possível acessar o servidor.',
    errorNetworkDns: 'O nome do servidor não foi encontrado. Verifique o endereço.',
    errorNetworkRefused: 'O servidor recusou a conexão. Verifique o endereço e se ele está no ar.',
    errorNetworkReset: 'O servidor encerrou a conexão.',
    errorNetworkCertificate: 'Não foi possível verificar o certificado do servidor.',
    errorNetworkTls: 'O servidor não respondeu em HTTPS. Se ele usa http simples, digite http:// no início do endereço.',
    errorTimeout: 'O servidor demorou muito para responder.',
    errorInvalidResponse: 'O servidor retornou uma resposta inesperada.',
    errorBadRequest: 'A requisição foi recusada: {message}',
    errorPayloadTooLarge: 'O conteúdo é grande demais para enviar.',
    errorAborted: 'A requisição foi cancelada.',
    errorInternalError: 'Algo deu errado no plugin. O log do harness tem os detalhes.',
    errorUnknown: 'A requisição falhou.',
    unreadable: 'Não foi possível ler o que este plugin tinha salvo, então ele começou vazio. Nada foi apagado: o arquivo está em {file}. Para recuperar, feche o harness, conserte o arquivo e deixe o nome dele como {original}. Se não precisar mais dele, apague o arquivo e este aviso some.',
    dismiss: 'Fechar',
  },
};

/** Active UI language, sent so Host replies outside a panel (slash commands) can match it. */
let activeLocale = '';

/** Headers every plugin route call sends. */
export function kitHeaders() {
  return activeLocale ? { accept: 'application/json', 'x-dsh-locale': activeLocale } : { accept: 'application/json' };
}

/**
 * Call a plugin route. `body` makes it a JSON POST. Failures throw an Error
 * carrying the Host's `code` and `reason`; an aborted request rethrows as is.
 */
export async function requestJson(url, { method, body, signal } = {}) {
  const init = { method: method || (body === undefined ? 'GET' : 'POST'), headers: kitHeaders(), cache: 'no-store', signal };
  if (body !== undefined) {
    init.headers['content-type'] = 'application/json';
    init.body = JSON.stringify(body);
  }
  let response;
  try {
    response = await fetch(url, init);
  } catch (error) {
    if (error && error.name === 'AbortError') throw error;
    throw Object.assign(new Error('Network error'), { code: 'network' });
  }
  const payload = await response.json().catch(() => null);
  if (response.ok && payload && typeof payload === 'object' && payload.ok !== false) return payload;
  const view = payload && payload.error ? payload.error : {};
  throw Object.assign(new Error(view.message || `HTTP ${response.status}`), {
    code: view.code || (response.ok ? 'invalid_response' : undefined),
    reason: view.reason,
    status: response.status,
  });
}

/** Look shared by the plugin pages: harness theme tokens, focus rings, and touch targets. */
export function kitStyles(p) {
  return `
@keyframes ${p}-fade-in { from { opacity: 0; translate: 0 4px; } to { opacity: 1; translate: 0 0; } }
@keyframes ${p}-banner-in { from { opacity: 0; translate: 0 -4px; } to { opacity: 1; translate: 0 0; } }
.${p}-page { height: 100%; overflow-y: auto; overflow-x: hidden; box-sizing: border-box; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font-size: 14px; line-height: 1.5; }
.${p}-inner { container-type: inline-size; max-width: 960px; margin: 0 auto; padding: 0 clamp(14px, 4vw, 48px) 48px; box-sizing: border-box; }
.${p}-head { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 16px; padding: 28px 0 20px; }
[data-platform='darwin'] .${p}-head { padding-top: calc(28px + var(--dsh-frame-top-clearance, 0px)); }
.${p}-headMain { min-width: 0; }
.${p}-title { margin: 0; font-size: 20px; line-height: 28px; font-weight: 500; overflow-wrap: anywhere; }
.${p}-sub { margin: 4px 0 0; font-size: 13px; line-height: 20px; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }
.${p}-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.${p}-btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-width: 0; max-width: 100%; height: 32px; padding: 0 12px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font: inherit; font-size: 13px; line-height: 20px; cursor: pointer; transition: background-color 140ms ease, border-color 140ms ease, color 140ms ease, opacity 140ms ease, transform 120ms cubic-bezier(0.2, 0, 0, 1); }
.${p}-btn:active:not(:disabled) { background: var(--dsw-alias-bg-layer-2); }
.${p}-btn:disabled { opacity: 0.55; cursor: default; }
.${p}-btn:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
.${p}-btnDanger { color: var(--dsw-alias-state-error-primary); }
@media (hover: hover) { .${p}-btn:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-2); } }
.${p}-btnPrimary { background: var(--dsw-alias-label-primary); border-color: transparent; color: var(--dsw-alias-bg-base); }
.${p}-btnPrimary:active:not(:disabled) { background: var(--dsw-alias-label-primary); opacity: 0.82; }
@media (hover: hover) { .${p}-btnPrimary:hover:not(:disabled) { background: var(--dsw-alias-label-primary); opacity: 0.9; } }
@media (pointer: coarse) { .${p}-btn, .${p}-tab, .${p}-input { min-height: 40px; } .${p}-btn { height: auto; padding-block: 8px; } .${p}-input { font-size: 16px; } }
.${p}-tabs { display: flex; gap: 4px; margin-bottom: 16px; border-bottom: 1px solid var(--dsw-alias-border-l2); overflow-x: auto; overscroll-behavior-x: contain; scrollbar-width: thin; }
.${p}-tab { display: inline-flex; align-items: center; gap: 8px; padding: 8px 10px; border: 0; background: transparent; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 14px; line-height: 20px; white-space: nowrap; cursor: pointer; transition: color 140ms ease, box-shadow 180ms cubic-bezier(0.2, 0, 0, 1); }
.${p}-tab[aria-selected='true'] { box-shadow: inset 0 -2px 0 var(--dsw-alias-brand-primary); color: var(--dsw-alias-label-primary); font-weight: 500; }
@media (hover: hover) { .${p}-tab:hover:not([aria-selected='true']) { color: var(--dsw-alias-label-primary); } }
.${p}-tab:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: -2px; border-radius: 4px 4px 0 0; }
.${p}-count { display: inline-flex; align-items: center; justify-content: center; min-width: 20px; height: 20px; padding: 0 6px; box-sizing: border-box; border-radius: 10px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 1; font-variant-numeric: tabular-nums; }
.${p}-badge { display: inline-flex; align-items: center; height: 20px; padding: 0 8px; box-sizing: border-box; border: 1px solid currentColor; border-radius: 10px; color: var(--dsw-alias-label-secondary); font-size: 11px; line-height: 1; font-weight: 500; white-space: nowrap; transition: color 160ms ease, border-color 160ms ease; }
.${p}-badge[data-tone='success'] { color: var(--dsw-alias-state-success-primary); }
.${p}-badge[data-tone='warn'] { color: var(--dsw-alias-state-warn-primary); }
.${p}-badge[data-tone='error'] { color: var(--dsw-alias-state-error-primary); }
.${p}-banner { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; margin: 0 0 12px; padding: 10px 12px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px; background: var(--dsw-alias-bg-layer-1); font-size: 13px; line-height: 20px; overflow-wrap: anywhere; }
.${p}-bannerClose { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 24px; height: 24px; margin: -2px -4px -2px 0; padding: 0; border: 0; border-radius: 6px; background: transparent; color: inherit; font: inherit; font-size: 16px; line-height: 1; opacity: 0.7; cursor: pointer; transition: opacity 140ms ease, background-color 140ms ease; }
.${p}-bannerClose:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; opacity: 1; }
@media (hover: hover) { .${p}-bannerClose:hover { opacity: 1; background: var(--dsw-alias-bg-layer-2); } }
.${p}-bannerError { border-color: var(--dsw-alias-state-error-primary); color: var(--dsw-alias-state-error-primary); }
.${p}-bannerSuccess { border-color: var(--dsw-alias-state-success-primary); }
.${p}-card { display: flex; flex-direction: column; gap: 12px; padding: 16px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 12px; background: var(--dsw-alias-bg-layer-1); transition: border-color 160ms ease, background-color 160ms ease; }
.${p}-stack { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
.${p}-line { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; min-width: 0; }
.${p}-spread { justify-content: space-between; }
.${p}-empty { display: flex; flex-direction: column; align-items: flex-start; gap: 10px; padding: 24px 20px; border: 1px dashed var(--dsw-alias-border-l2); border-radius: 12px; background: var(--dsw-alias-bg-layer-1); }
.${p}-field { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.${p}-label { font-size: 13px; line-height: 20px; font-weight: 500; color: var(--dsw-alias-label-primary); }
.${p}-hint { margin: 0; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }
.${p}-input { height: 36px; min-width: 0; max-width: 100%; padding: 0 10px; box-sizing: border-box; border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font: inherit; font-size: 13px; line-height: 20px; transition: border-color 140ms ease, background-color 140ms ease; }
.${p}-input:focus { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
.${p}-input:disabled { opacity: 0.6; cursor: default; }
.${p}-input[aria-invalid='true'] { border-color: var(--dsw-alias-state-error-primary); }
.${p}-input::placeholder { color: var(--dsw-alias-label-secondary); opacity: 0.75; }
.${p}-textarea { height: auto; min-height: 88px; padding: 8px 10px; resize: vertical; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px; }
.${p}-pre { margin: 0; padding: 10px; max-width: 100%; max-height: 260px; box-sizing: border-box; overflow: auto; overscroll-behavior: contain; border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; background: var(--dsw-alias-bg-layer-2); font: 12px/1.4 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
.${p}-page [role='tabpanel']:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; border-radius: 8px; }
@media (prefers-reduced-motion: no-preference) {
  .${p}-btn:active:not(:disabled) { transform: scale(0.975); }
  .${p}-banner { animation: ${p}-banner-in 180ms cubic-bezier(0.2, 0, 0, 1); }
  .${p}-page [role='tabpanel'] { animation: ${p}-fade-in 180ms cubic-bezier(0.2, 0, 0, 1); }
}
@container (max-width: 520px) {
  .${p}-head { gap: 12px; padding: 20px 0 14px; }
  .${p}-card { gap: 10px; padding: 12px; }
  .${p}-empty { padding: 18px 14px; }
  .${p}-actions { width: 100%; }
}
`;
}

export function createClientKit({ React, ns, prefix, panelId, dictionaries }) {
  const h = React.createElement;
  const texts = {};
  for (const locale of Object.keys(dictionaries)) texts[locale] = { ...KIT_TEXT[locale], ...dictionaries[locale] };

  /** Translate a failure by its `code` and `reason`; an unmapped code falls back to the Host's message. */
  function errorText(error, t) {
    if (!error) return '';
    const pascal = (text) => String(text || '').replace(/(?:^|_)([a-z])/g, (_match, letter) => letter.toUpperCase());
    const base = `error${pascal(error.code)}`;
    for (const key of [base + pascal(error.reason), base]) {
      if (key !== 'error' && Object.hasOwn(texts.en, key)) return t(key, { message: error.message || '' });
    }
    return error.message || t('errorUnknown');
  }

  /** Tab list with roving focus: arrows, Home, and End move the selection. `items`: { id, label, count }. */
  function Tabs({ id, label, items, value, onChange }) {
    function onKeyDown(event) {
      const index = items.findIndex((item) => item.id === value);
      const last = items.length - 1;
      const next = { ArrowRight: index === last ? 0 : index + 1, ArrowLeft: index <= 0 ? last : index - 1, Home: 0, End: last }[event.key];
      if (next === undefined) return;
      event.preventDefault();
      onChange(items[next].id);
      event.currentTarget.children[next].focus();
    }
    return h('div', { className: `${prefix}-tabs`, role: 'tablist', 'aria-label': label, onKeyDown },
      items.map((item) => h('button', {
        key: item.id,
        id: `${id}-tab-${item.id}`,
        type: 'button',
        role: 'tab',
        className: `${prefix}-tab`,
        'aria-selected': item.id === value ? 'true' : 'false',
        'aria-controls': item.id === value ? `${id}-panel-${item.id}` : undefined,
        tabIndex: item.id === value ? 0 : -1,
        onClick: () => onChange(item.id),
      }, item.label, item.count === undefined ? null : h('span', { className: `${prefix}-count` }, String(item.count)))));
  }

  /** Props that tie a tab's content to its button in `Tabs`. */
  function tabPanelProps(id, tab) {
    return { id: `${id}-panel-${tab}`, role: 'tabpanel', 'aria-labelledby': `${id}-tab-${tab}`, tabIndex: 0 };
  }

  /** Says where the damaged state file is; `unreadable` comes from the Host's `openStateFile`. */
  function Unreadable({ t, unreadable }) {
    return unreadable ? h('p', { className: `${prefix}-banner ${prefix}-bannerError`, role: 'alert' }, t('unreadable', unreadable)) : null;
  }

  /** A 24×24 outline icon that inherits the text color; hidden from screen readers. */
  function glyph(size, children) {
    return h('svg', {
      width: size, height: size, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': true, focusable: false,
      style: { display: 'block', flex: 'none' },
    }, children);
  }

  /** Register the dictionaries, the main panel, and its sidebar row; returns the bound translator. */
  function register(ctx, { order, Panel, PanelIcon }) {
    ctx.effect(() => {
      const disposers = Object.keys(texts).map((locale) => ctx.locale.register(ns, locale, texts[locale]));
      return () => { for (const dispose of disposers) dispose(); };
    }, `${panelId}: dictionaries`);
    const t = ctx.locale.bind(ns);
    activeLocale = ctx.locale.getLocale?.().active ?? '';
    ctx.on?.('locale/change', (snapshot) => { activeLocale = snapshot.active; });
    ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: panelId, locale: ns }, Panel));
    ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
      name: 'sidebar.panellist', id: panelId, order, locale: ns, label: () => t('panel'),
    }, PanelIcon));
    return t;
  }

  /** Follows the harness's chat navigation while it is loaded; `current()` is null without it. */
  function followNavigation(ctx) {
    let navigation = null;
    ctx.plugin?.({
      name: `${panelId}-navigation`,
      inject: ['uiWorkspace'],
      apply(sub) {
        navigation = sub.uiWorkspace;
        sub.effect(() => () => { navigation = null; }, `${panelId}: chat navigation`);
      },
    });
    return () => (typeof navigation?.openSession === 'function' ? navigation : null);
  }

  return { errorText, Tabs, tabPanelProps, Unreadable, glyph, register, followNavigation };
}
