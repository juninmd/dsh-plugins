/* Client half of the Pull request dashboard bundle. */
window.__ModuleLoader__.load({
  id: '@local/pr-dashboard',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useEffect, useId, useRef, useState } = React;

    const NS = 'prDashboard';
    const PANEL_ID = 'pr-dashboard';
    const OVERVIEW_API = '/api/pr-dashboard/overview';
    const HOSTS_API = '/api/pr-dashboard/hosts';
    const DEFAULT_URLS = { github: 'https://github.com', gitlab: 'https://gitlab.com' };

    const en = {
      panel: 'Pull requests',
      title: 'Pull requests',
      subtitle: 'Open pull requests you created and the ones awaiting your review.',
      subtitleSettings: 'Connect GitHub and GitLab hosts.',
      refresh: 'Refresh',
      refreshing: 'Refreshing…',
      servers: 'Servers',
      back: 'Back',
      tabsLabel: 'Pull request lists',
      tabAuthored: 'Created by me',
      tabReview: 'Review requested',
      loading: 'Loading pull requests…',
      loadFailed: 'Could not load pull requests.',
      refreshFailed: 'Could not refresh pull requests.',
      retry: 'Retry',
      noHostsTitle: 'Connect your first host',
      noHostsText: 'Add the web address of a GitHub or GitLab server and a personal access token to list your pull requests.',
      addServer: 'Add server',
      emptyAuthored: 'No open pull requests created by you.',
      emptyReview: 'No pull requests with your review requested.',
      updatedAt: 'Updated {time}',
      byAuthor: 'by {author}',
      openProvider: 'Open on {provider} in a new tab',
      providerGithub: 'GitHub',
      providerGitlab: 'GitLab',
      timeJustNow: 'just now',
      timeMinutes: '{n} min ago',
      timeHours: '{n} h ago',
      timeDays: '{n} d ago',
      reviewApproved: 'Review: approved',
      reviewChangesRequested: 'Review: changes requested',
      reviewRequired: 'Review: required',
      statusReady: 'Ready to merge',
      statusBlocked: 'Blocked',
      statusBehind: 'Behind base',
      statusConflict: 'Conflicts',
      statusChecksFailing: 'Checks failing',
      statusChecksRequired: 'Checks required',
      statusChecksRunning: 'Checks running',
      statusDraft: 'Draft',
      statusAwaitingApproval: 'Awaiting approval',
      statusDiscussions: 'Unresolved discussions',
      statusChecking: 'Checking',
      statusUnknown: 'Status unknown',
      hostsHelp: 'One account per server. Tokens stay on the Host and are used only to poll the provider API. Leave the token empty when editing to keep the saved one.',
      hostsTokenSaved: 'Token saved',
      hostsAccount: 'Signed in as {account}',
      hostsEdit: 'Edit',
      hostsRemove: 'Remove',
      hostsConfirmRemove: 'Remove {name}?',
      hostsConfirm: 'Remove',
      hostsCancel: 'Cancel',
      hostsAdd: 'Add server',
      hostsNone: 'No servers connected yet.',
      formAddTitle: 'Add server',
      formEditTitle: 'Edit server',
      formName: 'Name (optional)',
      formNamePlaceholder: 'e.g. Work GitLab',
      formProvider: 'Provider',
      formUrl: 'Server URL',
      formUrlHelp: 'Use the web address of github.com, gitlab.com, GitHub Enterprise, or a self-managed GitLab, including a path prefix when the installation uses one.',
      formToken: 'Personal access token',
      formTokenHelpGithub: 'Fine-grained token with Pull requests and Metadata read access, or a classic token with the repo scope.',
      formTokenHelpGitlab: 'Token with the read_api scope.',
      formTokenKeep: 'Leave empty to keep the saved token. A new server address needs a new token.',
      formSave: 'Save server',
      formSaving: 'Saving…',
      hostSaved: 'Server saved.',
      hostRemoved: 'Server removed.',
      errorUnauthorized: 'The token was refused (401). Check the token and its scopes.',
      errorForbidden: 'Access denied (403). Check the token permissions.',
      errorRateLimit: 'The provider rate limit was reached. Try again later.',
      errorNotFound: 'The API endpoint was not found (404). Check the server URL.',
      errorNetwork: 'Could not reach the server.',
      errorTimeout: 'The server took too long to respond.',
      errorInvalidResponse: 'The server returned an unexpected response.',
      errorServer: 'The provider returned a server error.',
      errorHttp: 'The provider rejected the request.',
      errorInvalidUrl: 'Enter a valid http(s) server URL.',
      errorInvalidProvider: 'Choose GitHub or GitLab.',
      errorTokenRequired: 'Enter a personal access token.',
      errorBadRequest: 'The request was refused.',
      errorConflict: 'A server with this address already exists. Use Edit to change its token or name.',
      errorAborted: 'The request was cancelled.',
      errorUnknown: 'The request failed.',
      truncated: 'Showing up to {limit} pull requests per server in each list.',
      fetchedAt: 'Servers checked {time}',
      reviewNote: 'GitHub lists pull requests with your review requested. GitLab lists merge requests where you are assigned as reviewer, including ones you already approved. Required-approver rules are not computed.',
    };

    const pt = {
      panel: 'Pull requests',
      title: 'Pull requests',
      subtitle: 'Pull requests abertos criados por você e os que aguardam sua revisão.',
      subtitleSettings: 'Conecte servidores GitHub e GitLab.',
      refresh: 'Atualizar',
      refreshing: 'Atualizando…',
      servers: 'Servidores',
      back: 'Voltar',
      tabsLabel: 'Listas de pull requests',
      tabAuthored: 'Criados por mim',
      tabReview: 'Revisão solicitada',
      loading: 'Carregando pull requests…',
      loadFailed: 'Não foi possível carregar os pull requests.',
      refreshFailed: 'Não foi possível atualizar os pull requests.',
      retry: 'Tentar novamente',
      noHostsTitle: 'Conecte seu primeiro servidor',
      noHostsText: 'Adicione o endereço web de um servidor GitHub ou GitLab e um token de acesso pessoal para listar seus pull requests.',
      addServer: 'Adicionar servidor',
      emptyAuthored: 'Nenhum pull request aberto criado por você.',
      emptyReview: 'Nenhum pull request com revisão solicitada a você.',
      updatedAt: 'Atualizado {time}',
      byAuthor: 'por {author}',
      openProvider: 'Abrir no {provider} em uma nova aba',
      providerGithub: 'GitHub',
      providerGitlab: 'GitLab',
      timeJustNow: 'agora mesmo',
      timeMinutes: 'há {n} min',
      timeHours: 'há {n} h',
      timeDays: 'há {n} d',
      reviewApproved: 'Revisão: aprovado',
      reviewChangesRequested: 'Revisão: mudanças solicitadas',
      reviewRequired: 'Revisão: pendente',
      statusReady: 'Pronto para merge',
      statusBlocked: 'Bloqueado',
      statusBehind: 'Atrasado em relação à base',
      statusConflict: 'Conflitos',
      statusChecksFailing: 'Verificações falhando',
      statusChecksRequired: 'Verificações obrigatórias',
      statusChecksRunning: 'Verificações em andamento',
      statusDraft: 'Rascunho',
      statusAwaitingApproval: 'Aguardando aprovação',
      statusDiscussions: 'Discussões não resolvidas',
      statusChecking: 'Verificando',
      statusUnknown: 'Status desconhecido',
      hostsHelp: 'Uma conta por servidor. Os tokens ficam no Host e são usados apenas para consultar a API do provedor. Ao editar, deixe o token em branco para manter o salvo.',
      hostsTokenSaved: 'Token salvo',
      hostsAccount: 'Conectado como {account}',
      hostsEdit: 'Editar',
      hostsRemove: 'Remover',
      hostsConfirmRemove: 'Remover {name}?',
      hostsConfirm: 'Remover',
      hostsCancel: 'Cancelar',
      hostsAdd: 'Adicionar servidor',
      hostsNone: 'Nenhum servidor conectado ainda.',
      formAddTitle: 'Adicionar servidor',
      formEditTitle: 'Editar servidor',
      formName: 'Nome (opcional)',
      formNamePlaceholder: 'ex.: GitLab do trabalho',
      formProvider: 'Provedor',
      formUrl: 'URL do servidor',
      formUrlHelp: 'Use o endereço web do github.com, gitlab.com, GitHub Enterprise ou de um GitLab auto-hospedado, incluindo um prefixo de caminho quando a instalação usar um.',
      formToken: 'Token de acesso pessoal',
      formTokenHelpGithub: 'Token refinado com leitura de Pull requests e Metadata, ou token clássico com escopo repo.',
      formTokenHelpGitlab: 'Token com escopo read_api.',
      formTokenKeep: 'Deixe em branco para manter o token salvo. Um novo endereço de servidor precisa de um novo token.',
      formSave: 'Salvar servidor',
      formSaving: 'Salvando…',
      hostSaved: 'Servidor salvo.',
      hostRemoved: 'Servidor removido.',
      errorUnauthorized: 'O token foi recusado (401). Verifique o token e seus escopos.',
      errorForbidden: 'Acesso negado (403). Verifique as permissões do token.',
      errorRateLimit: 'O limite de requisições do provedor foi atingido. Tente novamente mais tarde.',
      errorNotFound: 'O endpoint da API não foi encontrado (404). Verifique a URL do servidor.',
      errorNetwork: 'Não foi possível acessar o servidor.',
      errorTimeout: 'O servidor demorou muito para responder.',
      errorInvalidResponse: 'O servidor retornou uma resposta inesperada.',
      errorServer: 'O provedor retornou um erro de servidor.',
      errorHttp: 'O provedor rejeitou a requisição.',
      errorInvalidUrl: 'Informe uma URL de servidor http(s) válida.',
      errorInvalidProvider: 'Escolha GitHub ou GitLab.',
      errorTokenRequired: 'Informe um token de acesso pessoal.',
      errorBadRequest: 'A requisição foi recusada.',
      errorConflict: 'Já existe um servidor com este endereço. Use Editar para alterar o token ou o nome.',
      errorAborted: 'A requisição foi cancelada.',
      errorUnknown: 'A requisição falhou.',
      truncated: 'Mostrando até {limit} pull requests por servidor em cada lista.',
      fetchedAt: 'Servidores verificados {time}',
      reviewNote: 'O GitHub lista pull requests com sua revisão solicitada. O GitLab lista merge requests em que você está designado como revisor, inclusive os que você já aprovou. Regras de aprovadores obrigatórios não são calculadas.',
    };

    const ERROR_KEYS = {
      unauthorized: 'errorUnauthorized',
      forbidden: 'errorForbidden',
      rate_limit: 'errorRateLimit',
      not_found: 'errorNotFound',
      network: 'errorNetwork',
      timeout: 'errorTimeout',
      invalid_response: 'errorInvalidResponse',
      server_error: 'errorServer',
      http_error: 'errorHttp',
      invalid_url: 'errorInvalidUrl',
      invalid_provider: 'errorInvalidProvider',
      token_required: 'errorTokenRequired',
      bad_request: 'errorBadRequest',
      payload_too_large: 'errorBadRequest',
      conflict: 'errorConflict',
      aborted: 'errorAborted',
    };

    const REVIEW_META = {
      approved: { key: 'reviewApproved', tone: 'success' },
      changes_requested: { key: 'reviewChangesRequested', tone: 'error' },
      review_required: { key: 'reviewRequired', tone: 'idle' },
    };

    const MERGE_META = {
      ready: { key: 'statusReady', tone: 'success' },
      blocked: { key: 'statusBlocked', tone: 'warn' },
      behind: { key: 'statusBehind', tone: 'warn' },
      conflict: { key: 'statusConflict', tone: 'error' },
      checks_failing: { key: 'statusChecksFailing', tone: 'error' },
      checks_required: { key: 'statusChecksRequired', tone: 'warn' },
      checks_running: { key: 'statusChecksRunning', tone: 'idle' },
      draft: { key: 'statusDraft', tone: 'idle' },
      awaiting_approval: { key: 'statusAwaitingApproval', tone: 'idle' },
      discussions: { key: 'statusDiscussions', tone: 'warn' },
      checking: { key: 'statusChecking', tone: 'idle' },
      unknown: { key: 'statusUnknown', tone: 'idle' },
    };

    const STYLES = `
.prd-page { height: 100%; overflow-y: auto; overflow-x: hidden; box-sizing: border-box; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font-size: 14px; line-height: 1.5; }
.prd-inner { max-width: 960px; margin: 0 auto; padding: 0 clamp(24px, 4vw, 48px) 48px; box-sizing: border-box; }
@media (max-width: 767px) { .prd-inner { padding-inline: 20px; } }
.prd-head { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 16px; padding: 28px 0 20px; }
[data-platform='darwin'] .prd-head { padding-top: calc(28px + var(--dsh-frame-top-clearance, 0px)); }
.prd-headMain { min-width: 0; }
.prd-title { margin: 0; font-size: 20px; line-height: 28px; font-weight: 500; }
.prd-sub { margin: 4px 0 0; font-size: 13px; line-height: 20px; color: var(--dsw-alias-label-secondary); }
.prd-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.prd-btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 32px; padding: 0 12px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font: inherit; font-size: 13px; line-height: 20px; cursor: pointer; }
.prd-btn:active:not(:disabled) { background: var(--dsw-alias-bg-layer-2); }
.prd-btn:disabled { opacity: 0.55; cursor: default; }
.prd-btn:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
@media (pointer: coarse) { .prd-btn { min-height: 40px; height: auto; padding-block: 8px; } }
.prd-btnDanger { color: var(--dsw-alias-state-error-primary); }
@media (hover: hover) {
  .prd-btn:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-2); }
  .prd-tab:hover { color: var(--dsw-alias-label-primary); }
  .prd-rowTitle:hover { color: var(--dsw-alias-brand-primary); text-decoration: underline; text-underline-offset: 3px; }
}
.prd-tabs { display: flex; gap: 4px; margin-bottom: 16px; border-bottom: 1px solid var(--dsw-alias-border-l2); }
.prd-tab { display: inline-flex; align-items: center; gap: 8px; margin-bottom: -1px; padding: 8px 10px; border: 0; border-bottom: 2px solid transparent; background: transparent; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 14px; line-height: 20px; cursor: pointer; }
.prd-tab[aria-selected='true'] { border-bottom-color: var(--dsw-alias-brand-primary); color: var(--dsw-alias-label-primary); font-weight: 500; }
.prd-tab:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: -2px; border-radius: 4px 4px 0 0; }
.prd-count { display: inline-flex; align-items: center; justify-content: center; min-width: 20px; height: 20px; padding: 0 6px; box-sizing: border-box; border-radius: 10px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 1; font-variant-numeric: tabular-nums; }
.prd-list { display: flex; flex-direction: column; gap: 8px; margin: 0; padding: 0; list-style: none; }
.prd-row { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 12px; padding: 12px 14px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; background: var(--dsw-alias-bg-layer-1); }
.prd-rowMain { display: flex; flex: 1 1 320px; flex-direction: column; gap: 4px; min-width: 0; }
.prd-rowTitle { color: var(--dsw-alias-label-primary); font-size: 14px; line-height: 20px; font-weight: 500; text-decoration: underline; text-decoration-color: var(--dsw-alias-border-l2); text-underline-offset: 3px; overflow-wrap: anywhere; }
.prd-rowTitle:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; border-radius: 2px; }
.prd-rowMeta { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; min-width: 0; font-size: 12.5px; line-height: 18px; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }
.prd-provider { font-weight: 500; }
.prd-repo { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px; overflow-wrap: anywhere; }
.prd-badges { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 6px; }
.prd-badge { display: inline-flex; align-items: center; height: 20px; padding: 0 8px; box-sizing: border-box; border: 1px solid currentColor; border-radius: 10px; font-size: 11px; line-height: 1; font-weight: 500; white-space: nowrap; }
.prd-badge[data-tone='success'] { color: var(--dsw-alias-state-success-primary); }
.prd-badge[data-tone='warn'] { color: var(--dsw-alias-state-warn-primary); }
.prd-badge[data-tone='error'] { color: var(--dsw-alias-state-error-primary); }
.prd-badge[data-tone='idle'] { color: var(--dsw-alias-label-secondary); }
.prd-empty { display: flex; flex-direction: column; align-items: flex-start; gap: 10px; padding: 24px 20px; border: 1px dashed var(--dsw-alias-border-l2); border-radius: 12px; background: var(--dsw-alias-bg-layer-1); }
.prd-emptyTitle { margin: 0; font-size: 15px; line-height: 22px; font-weight: 500; }
.prd-emptyText { margin: 0; max-width: 560px; font-size: 13px; line-height: 20px; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }
.prd-banner { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; margin: 0 0 12px; padding: 10px 12px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px; background: var(--dsw-alias-bg-layer-1); font-size: 13px; line-height: 20px; }
.prd-bannerError { border-color: var(--dsw-alias-state-error-primary); }
.prd-bannerSuccess { border-color: var(--dsw-alias-state-success-primary); }
.prd-bannerText { margin: 0; overflow-wrap: anywhere; }
.prd-bannerError .prd-bannerText { color: var(--dsw-alias-state-error-primary); }
.prd-errors { display: flex; flex-direction: column; gap: 8px; margin-bottom: 16px; }
.prd-error { display: flex; flex-direction: column; gap: 2px; padding: 10px 12px; border: 1px solid var(--dsw-alias-state-error-primary); border-radius: 8px; background: var(--dsw-alias-bg-layer-1); font-size: 13px; line-height: 20px; }
.prd-errorTitle { font-weight: 500; color: var(--dsw-alias-state-error-primary); overflow-wrap: anywhere; }
.prd-errorText { color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }
.prd-loading { padding: 24px 0; margin: 0; font-size: 13px; line-height: 20px; color: var(--dsw-alias-label-secondary); }
.prd-help { margin: 0; max-width: 680px; font-size: 13px; line-height: 20px; color: var(--dsw-alias-label-secondary); }
.prd-fetched { margin: -8px 0 12px; }
.prd-reviewNote { margin: 0 0 12px; max-width: 720px; }
.prd-truncated { margin: 0 0 12px; }
.prd-settings { display: flex; flex-direction: column; gap: 16px; }
.prd-hosts { display: flex; flex-direction: column; gap: 8px; margin: 0; padding: 0; list-style: none; }
.prd-host { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 12px; padding: 12px 14px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; background: var(--dsw-alias-bg-layer-1); }
.prd-hostMain { display: flex; flex: 1 1 260px; flex-direction: column; gap: 2px; min-width: 0; }
.prd-hostTitle { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; font-size: 14px; line-height: 20px; font-weight: 500; overflow-wrap: anywhere; }
.prd-hostMeta { font-size: 12.5px; line-height: 18px; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }
.prd-hostActions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.prd-confirm { font-size: 12.5px; line-height: 18px; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }
.prd-form { display: flex; flex-direction: column; gap: 12px; padding: 16px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 12px; background: var(--dsw-alias-bg-layer-1); }
.prd-formHead { display: flex; flex-direction: column; gap: 4px; }
.prd-formTitle { margin: 0; font-size: 15px; line-height: 22px; font-weight: 500; }
.prd-field { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.prd-label { font-size: 13px; line-height: 20px; font-weight: 500; color: var(--dsw-alias-label-primary); }
.prd-input { height: 36px; padding: 0 10px; box-sizing: border-box; border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font: inherit; font-size: 13px; line-height: 20px; }
.prd-input:focus { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
.prd-input[aria-invalid='true'] { border-color: var(--dsw-alias-state-error-primary); }
.prd-input::placeholder { color: var(--dsw-alias-label-secondary); opacity: 0.75; }
@media (pointer: coarse) { .prd-input { font-size: 16px; } }
.prd-fieldHint { margin: 0; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }
.prd-formError { margin: 0; font-size: 13px; line-height: 20px; color: var(--dsw-alias-state-error-primary); overflow-wrap: anywhere; }
.prd-formActions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
`;

    function translateError(error, t) {
      if (!error) return '';
      const key = typeof error.code === 'string' ? ERROR_KEYS[error.code] : undefined;
      if (key) return t(key);
      if (typeof error.message === 'string' && error.message !== '') return error.message;
      return t('errorUnknown');
    }

    function providerName(provider, t) {
      if (provider === 'github') return t('providerGithub');
      if (provider === 'gitlab') return t('providerGitlab');
      return typeof provider === 'string' ? provider : '';
    }

    function toErrorInfo(error) {
      if (error && typeof error === 'object') {
        return {
          code: typeof error.code === 'string' ? error.code : undefined,
          message: typeof error.message === 'string' ? error.message : '',
        };
      }
      return { message: String(error === undefined || error === null ? '' : error) };
    }

    function formatDate(iso) {
      const date = new Date(iso);
      if (Number.isNaN(date.getTime())) return '';
      return date.toLocaleDateString();
    }

    function timeLabel(iso, now, t) {
      const then = Date.parse(iso);
      if (!Number.isFinite(then)) return '';
      const diff = Math.max(0, now - then);
      const minute = 60000;
      const hour = 3600000;
      const day = 86400000;
      if (diff < minute) return t('timeJustNow');
      if (diff < hour) return t('timeMinutes', { n: Math.floor(diff / minute) });
      if (diff < day) return t('timeHours', { n: Math.floor(diff / hour) });
      if (diff < 30 * day) return t('timeDays', { n: Math.floor(diff / day) });
      return formatDate(iso);
    }

    async function requestJson(url, init) {
      let response;
      try {
        response = await fetch(url, init);
      } catch (error) {
        if (error && error.name === 'AbortError') throw error;
        const wrapped = new Error(error && error.message ? error.message : 'Network error');
        wrapped.code = 'network';
        throw wrapped;
      }
      let payload = null;
      try {
        payload = await response.json();
      } catch {
        payload = null;
      }
      if (!response.ok || (payload && typeof payload === 'object' && payload.ok === false)) {
        const source = payload && typeof payload === 'object' && payload.error ? payload.error : payload;
        const error = new Error(source && typeof source.message === 'string' ? source.message : 'HTTP ' + response.status);
        if (source && typeof source.code === 'string') error.code = source.code;
        error.status = response.status;
        throw error;
      }
      return payload;
    }

    async function loadOverview(force, signal) {
      const payload = await requestJson(
        OVERVIEW_API + (force ? '?refresh=1' : ''),
        { method: 'GET', headers: { accept: 'application/json' }, signal },
      );
      if (!payload || typeof payload !== 'object') {
        const error = new Error('The overview response was invalid.');
        error.code = 'invalid_response';
        throw error;
      }
      return payload;
    }

    function MergeGlyph({ size }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': true,
        focusable: false, style: { display: 'block' },
      },
      h('path', { d: 'M8 7.5V16.5', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' }),
      h('path', { d: 'M16 7.5V10C16 13.5 8 12.5 8 16', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' }),
      h('circle', { cx: 8, cy: 5.5, r: 2, fill: 'currentColor' }),
      h('circle', { cx: 16, cy: 5.5, r: 2, fill: 'currentColor' }),
      h('circle', { cx: 8, cy: 18.5, r: 2, fill: 'currentColor' }));
    }

    function PanelIcon({ size }) {
      return h(MergeGlyph, { size: size || 16 });
    }

    function glyph(size, children) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': true, focusable: false,
        style: { display: 'block', flex: 'none' },
      }, children);
    }

    function RefreshGlyph() {
      return glyph(14, [
        h('path', { key: 'arc', d: 'M20 12a8 8 0 1 1-2.4-5.7', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' }),
        h('path', { key: 'head', d: 'M20 4v4h-4', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' }),
      ]);
    }

    function SettingsGlyph() {
      return glyph(14, [
        h('path', { key: 'line1', d: 'M4 7h10', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' }),
        h('path', { key: 'line2', d: 'M4 17h6', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' }),
        h('circle', { key: 'knob1', cx: 17, cy: 7, r: 2.5, stroke: 'currentColor', strokeWidth: 1.8 }),
        h('circle', { key: 'knob2', cx: 13, cy: 17, r: 2.5, stroke: 'currentColor', strokeWidth: 1.8 }),
      ]);
    }

    function BackGlyph() {
      return glyph(14, [
        h('path', { key: 'arrow', d: 'M15 5l-7 7 7 7', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' }),
      ]);
    }

    function PlusGlyph() {
      return glyph(14, [
        h('path', { key: 'h', d: 'M5 12h14', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' }),
        h('path', { key: 'v', d: 'M12 5v14', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' }),
      ]);
    }

    function StatusBadge({ label, tone, title }) {
      return h('span', { className: 'prd-badge', 'data-tone': tone, title }, label);
    }

    function PullRequestRow({ item, t, now }) {
      const merge = item.status ? MERGE_META[item.status] : null;
      const review = item.reviewDecision ? REVIEW_META[item.reviewDecision] : null;
      const drafted = item.isDraft === true || item.status === 'draft';
      const showMerge = item.status && item.status !== 'draft';
      const showReview = review
        && !(item.status === 'awaiting_approval' && item.reviewDecision === 'review_required');
      const badges = [];
      if (drafted) badges.push(h(StatusBadge, { key: 'draft', label: t('statusDraft'), tone: 'idle' }));
      if (showReview) badges.push(h(StatusBadge, { key: 'review', label: t(review.key), tone: review.tone }));
      if (showMerge) {
        badges.push(h(StatusBadge, {
          key: 'merge',
          label: merge ? t(merge.key) : item.status,
          tone: merge ? merge.tone : 'idle',
          title: item.statusRaw || undefined,
        }));
      }
      const provider = providerName(item.provider, t);
      return h('li', { className: 'prd-row' },
        h('div', { className: 'prd-rowMain' },
          h('a', {
            className: 'prd-rowTitle',
            href: item.url,
            target: '_blank',
            rel: 'noopener noreferrer',
            title: t('openProvider', { provider }),
          }, item.title),
          h('div', { className: 'prd-rowMeta' },
            h('span', { className: 'prd-provider' }, provider),
            h('span', null, item.hostLabel || item.hostBaseUrl || ''),
            h('span', { className: 'prd-repo' }, `${item.repo} ${item.provider === 'gitlab' ? '!' : '#'}${item.number}`),
            item.author ? h('span', null, t('byAuthor', { author: item.author })) : null,
            item.updatedAt
              ? h('span', { title: item.updatedAt }, t('updatedAt', { time: timeLabel(item.updatedAt, now, t) }))
              : null,
          ),
        ),
        badges.length > 0 ? h('div', { className: 'prd-badges' }, badges) : null,
      );
    }

    function HostForm({ t, initial, onSaved, onCancel }) {
      const editing = initial !== null && initial !== undefined;
      const idPrefix = useId();
      const [provider, setProvider] = useState(editing ? initial.provider : 'github');
      const [baseUrl, setBaseUrl] = useState(editing ? initial.baseUrl : DEFAULT_URLS.github);
      const [label, setLabel] = useState(editing && initial.label ? initial.label : '');
      const [token, setToken] = useState('');
      const [busy, setBusy] = useState(false);
      const [error, setError] = useState(null);
      const aliveRef = useRef(true);

      useEffect(() => {
        aliveRef.current = true;
        return () => { aliveRef.current = false; };
      }, []);

      function changeProvider(event) {
        const next = event.target.value;
        setProvider(next);
        setBaseUrl((current) => (current === '' || current === DEFAULT_URLS[provider])
          ? DEFAULT_URLS[next] : current);
      }

      async function submit(event) {
        event.preventDefault();
        if (busy) return;
        if (!editing && token.trim() === '') {
          setError({ code: 'token_required', message: 'Enter a personal access token.' });
          return;
        }
        setBusy(true);
        setError(null);
        try {
          const body = {
            action: 'save',
            provider,
            baseUrl: baseUrl.trim(),
            label: label.trim(),
            token: token.trim(),
          };
          if (editing) body.id = initial.id;
          await requestJson(HOSTS_API, {
            method: 'POST',
            headers: { 'content-type': 'application/json', accept: 'application/json' },
            body: JSON.stringify(body),
          });
          if (aliveRef.current) await onSaved();
        } catch (submitError) {
          if (aliveRef.current) setError(toErrorInfo(submitError));
        } finally {
          if (aliveRef.current) setBusy(false);
        }
      }

      const tokenInvalid = error
        && (error.code === 'token_required' || error.code === 'unauthorized' || error.code === 'forbidden');
      const urlInvalid = error && error.code === 'invalid_url';
      const providerInvalid = error && error.code === 'invalid_provider';
      const urlHintId = idPrefix + '-url-hint';
      const tokenHintId = idPrefix + '-token-hint';

      return h('form', {
        className: 'prd-form',
        noValidate: true,
        onSubmit: (event) => { void submit(event); },
      },
      h('div', { className: 'prd-formHead' },
        h('h2', { className: 'prd-formTitle' }, t(editing ? 'formEditTitle' : 'formAddTitle'))),
      error ? h('p', { className: 'prd-formError', role: 'alert' }, translateError(error, t)) : null,
      h('div', { className: 'prd-field' },
        h('label', { className: 'prd-label', htmlFor: idPrefix + '-provider' }, t('formProvider')),
        h('select', {
          id: idPrefix + '-provider',
          className: 'prd-input',
          value: provider,
          onChange: changeProvider,
          autoFocus: true,
          disabled: busy,
          'aria-invalid': providerInvalid ? 'true' : undefined,
        },
        h('option', { value: 'github' }, 'GitHub'),
        h('option', { value: 'gitlab' }, 'GitLab'))),
      h('div', { className: 'prd-field' },
        h('label', { className: 'prd-label', htmlFor: idPrefix + '-url' }, t('formUrl')),
        h('input', {
          id: idPrefix + '-url',
          className: 'prd-input',
          type: 'text',
          value: baseUrl,
          onChange: (event) => setBaseUrl(event.target.value),
          placeholder: DEFAULT_URLS[provider],
          spellCheck: false,
          autoComplete: 'off',
          inputMode: 'url',
          disabled: busy,
          'aria-invalid': urlInvalid ? 'true' : undefined,
          'aria-describedby': urlHintId,
        }),
        h('p', { id: urlHintId, className: 'prd-fieldHint' }, t('formUrlHelp'))),
      h('div', { className: 'prd-field' },
        h('label', { className: 'prd-label', htmlFor: idPrefix + '-name' }, t('formName')),
        h('input', {
          id: idPrefix + '-name',
          className: 'prd-input',
          type: 'text',
          value: label,
          onChange: (event) => setLabel(event.target.value),
          placeholder: t('formNamePlaceholder'),
          spellCheck: false,
          autoComplete: 'off',
          disabled: busy,
        })),
      h('div', { className: 'prd-field' },
        h('label', { className: 'prd-label', htmlFor: idPrefix + '-token' }, t('formToken')),
        h('input', {
          id: idPrefix + '-token',
          className: 'prd-input',
          type: 'password',
          value: token,
          onChange: (event) => setToken(event.target.value),
          spellCheck: false,
          autoComplete: 'new-password',
          disabled: busy,
          'aria-invalid': tokenInvalid ? 'true' : undefined,
          'aria-describedby': tokenHintId,
        }),
        h('p', { id: tokenHintId, className: 'prd-fieldHint' },
          t(provider === 'github' ? 'formTokenHelpGithub' : 'formTokenHelpGitlab')),
        editing ? h('p', { className: 'prd-fieldHint' }, t('formTokenKeep')) : null),
      h('div', { className: 'prd-formActions' },
        h('button', { type: 'submit', className: 'prd-btn', disabled: busy },
          busy ? t('formSaving') : t('formSave')),
        h('button', { type: 'button', className: 'prd-btn', onClick: onCancel, disabled: busy }, t('hostsCancel'))));
    }

    function Panel({ t }) {
      const [overview, setOverview] = useState(null);
      const [phase, setPhase] = useState('loading');
      const [loadError, setLoadError] = useState(null);
      const [busy, setBusy] = useState(false);
      const [refreshError, setRefreshError] = useState(null);
      const [notice, setNotice] = useState(null);
      const [view, setView] = useState('list');
      const [tab, setTab] = useState('authored');
      const [formOpen, setFormOpen] = useState(false);
      const [editingHost, setEditingHost] = useState(null);
      const [confirmingId, setConfirmingId] = useState(null);
      const [removingId, setRemovingId] = useState(null);
      const [actionError, setActionError] = useState(null);
      const [now, setNow] = useState(() => Date.now());
      const mountedRef = useRef(true);
      const busyRef = useRef(false);
      const requestRef = useRef(null);
      const addButtonRef = useRef(null);

      useEffect(() => {
        mountedRef.current = true;
        const controller = new AbortController();
        requestRef.current = controller;
        loadOverview(false, controller.signal).then((data) => {
          if (controller.signal.aborted || !mountedRef.current) return;
          setOverview(data);
          setPhase('ready');
        }).catch((error) => {
          if (controller.signal.aborted || !mountedRef.current) return;
          setLoadError(toErrorInfo(error));
          setPhase('error');
        });
        return () => {
          mountedRef.current = false;
          controller.abort();
          if (requestRef.current !== null) requestRef.current.abort();
        };
      }, []);

      useEffect(() => {
        const timer = setInterval(() => setNow(Date.now()), 60000);
        return () => clearInterval(timer);
      }, []);

      useEffect(() => {
        if (!notice) return undefined;
        const timer = setTimeout(() => setNotice(null), 5000);
        return () => clearTimeout(timer);
      }, [notice]);

      async function refresh() {
        if (busyRef.current) return false;
        busyRef.current = true;
        setBusy(true);
        setRefreshError(null);
        if (requestRef.current !== null) requestRef.current.abort();
        const controller = new AbortController();
        requestRef.current = controller;
        try {
          const data = await loadOverview(true, controller.signal);
          if (controller.signal.aborted || !mountedRef.current) return false;
          setOverview(data);
          setPhase('ready');
          setLoadError(null);
          return true;
        } catch (error) {
          if (controller.signal.aborted || !mountedRef.current) return false;
          const info = toErrorInfo(error);
          setRefreshError(info);
          if (overview === null) {
            setLoadError(info);
            setPhase('error');
          }
          return false;
        } finally {
          busyRef.current = false;
          if (mountedRef.current) setBusy(false);
        }
      }

      function openSettings() {
        setView('settings');
        setEditingHost(null);
        setFormOpen(overview === null || !overview.hosts || overview.hosts.length === 0);
        setActionError(null);
        setRefreshError(null);
        setNotice(null);
      }

      function openList() {
        setView('list');
        setFormOpen(false);
        setEditingHost(null);
        setActionError(null);
        setNotice(null);
      }

      function startAddHost() {
        setEditingHost(null);
        setFormOpen(true);
        setActionError(null);
        setConfirmingId(null);
      }

      function startEditHost(host) {
        setEditingHost(host);
        setFormOpen(true);
        setActionError(null);
        setConfirmingId(null);
      }

      function cancelForm() {
        setFormOpen(false);
        setEditingHost(null);
        setTimeout(() => { addButtonRef.current?.focus(); }, 0);
      }

      async function handleSaved() {
        setFormOpen(false);
        setEditingHost(null);
        setActionError(null);
        setNotice({ key: 'hostSaved', tone: 'success' });
        const ok = await refresh();
        if (ok && mountedRef.current) setView('list');
      }

      async function removeHost(host) {
        if (removingId !== null) return;
        setRemovingId(host.id);
        setActionError(null);
        try {
          await requestJson(HOSTS_API, {
            method: 'POST',
            headers: { 'content-type': 'application/json', accept: 'application/json' },
            body: JSON.stringify({ action: 'delete', id: host.id }),
          });
          if (!mountedRef.current) return;
          setConfirmingId(null);
          setNotice({ key: 'hostRemoved', tone: 'success' });
          setOverview((current) => current === null ? current : {
            ...current,
            hosts: (current.hosts || []).filter((entry) => entry.id !== host.id),
            errors: (current.errors || []).filter((entry) => entry.hostId !== host.id),
            authored: (current.authored || []).filter((entry) => entry.hostId !== host.id),
            reviewRequested: (current.reviewRequested || []).filter((entry) => entry.hostId !== host.id),
          });
          await refresh();
        } catch (error) {
          if (mountedRef.current) setActionError(toErrorInfo(error));
        } finally {
          if (mountedRef.current) setRemovingId(null);
        }
      }

      const hosts = overview && Array.isArray(overview.hosts) ? overview.hosts : [];
      const authored = overview && Array.isArray(overview.authored) ? overview.authored : [];
      const reviewRequested = overview && Array.isArray(overview.reviewRequested)
        ? overview.reviewRequested : [];
      const errors = overview && Array.isArray(overview.errors) ? overview.errors : [];
      const usableHosts = hosts.filter((entry) => !entry.error);
      const truncatedAuthored = overview && overview.truncated ? overview.truncated.authored : false;
      const truncatedReview = overview && overview.truncated ? overview.truncated.reviewRequested : false;

      function renderHostRow(host) {
        const confirming = confirmingId === host.id;
        const name = host.label || host.baseUrl;
        return h('li', { key: host.id, className: 'prd-host' },
          h('div', { className: 'prd-hostMain' },
            h('div', { className: 'prd-hostTitle' },
              h('span', { className: 'prd-provider' }, providerName(host.provider, t)),
              h('span', null, name)),
            h('div', { className: 'prd-hostMeta' }, host.baseUrl),
            host.account
              ? h('div', { className: 'prd-hostMeta' }, t('hostsAccount', { account: host.account }))
              : null,
            host.tokenSet === false
              ? null
              : h('div', { className: 'prd-hostMeta' }, t('hostsTokenSaved')),
            host.error
              ? h('p', { className: 'prd-formError', role: 'alert' }, translateError(host.error, t))
              : null),
          h('div', { className: 'prd-hostActions' },
            confirming ? [
              h('span', { key: 'question', className: 'prd-confirm' },
                t('hostsConfirmRemove', { name })),
              h('button', {
                key: 'confirm',
                type: 'button',
                className: 'prd-btn prd-btnDanger',
                disabled: removingId === host.id,
                onClick: () => { void removeHost(host); },
              }, t('hostsConfirm')),
              h('button', {
                key: 'cancel',
                type: 'button',
                className: 'prd-btn',
                disabled: removingId === host.id,
                onClick: () => setConfirmingId(null),
              }, t('hostsCancel')),
            ] : [
              h('button', {
                key: 'edit',
                type: 'button',
                className: 'prd-btn',
                onClick: () => startEditHost(host),
              }, t('hostsEdit')),
              h('button', {
                key: 'remove',
                type: 'button',
                className: 'prd-btn prd-btnDanger',
                onClick: () => setConfirmingId(host.id),
              }, t('hostsRemove')),
            ]));
      }

      function renderSettings() {
        return h('div', { className: 'prd-settings' },
          h('p', { className: 'prd-help' }, t('hostsHelp')),
          hosts.length === 0
            ? h('p', { className: 'prd-help' }, t('hostsNone'))
            : h('ul', { className: 'prd-hosts' }, hosts.map(renderHostRow)),
          formOpen
            ? h(HostForm, {
              key: editingHost ? `edit-${editingHost.id}` : 'new-host',
              t,
              initial: editingHost,
              onSaved: handleSaved,
              onCancel: cancelForm,
            })
            : h('div', { className: 'prd-formActions' },
              h('button', {
                type: 'button',
                className: 'prd-btn',
                ref: addButtonRef,
                onClick: startAddHost,
              }, h(PlusGlyph), t('hostsAdd'))));
      }

      function renderErrors() {
        if (errors.length === 0) return null;
        return h('div', { className: 'prd-errors' },
          errors.map((error) => h('div', {
            key: error.hostId,
            className: 'prd-error',
            role: 'alert',
          },
          h('span', { className: 'prd-errorTitle' },
            error.label || error.baseUrl || providerName(error.provider, t)),
          h('span', { className: 'prd-errorText' }, translateError(error, t)))));
      }

      function renderTabs() {
        const tabButton = (id, labelKey, count) => h('button', {
          key: id,
          id: 'prd-tab-' + id,
          type: 'button',
          role: 'tab',
          className: 'prd-tab',
          'aria-selected': tab === id ? 'true' : 'false',
          'aria-controls': 'prd-panel-' + id,
          tabIndex: tab === id ? 0 : -1,
          'data-tab': id,
          onClick: () => setTab(id),
        }, t(labelKey), h('span', { className: 'prd-count' }, String(count)));
        return h('div', {
          className: 'prd-tabs',
          role: 'tablist',
          'aria-label': t('tabsLabel'),
          onKeyDown: (event) => {
            if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
            event.preventDefault();
            const next = tab === 'authored' ? 'review' : 'authored';
            setTab(next);
            const target = event.currentTarget.querySelector('[data-tab="' + next + '"]');
            if (target && typeof target.focus === 'function') target.focus();
          },
        }, [tabButton('authored', 'tabAuthored', `${authored.length}${truncatedAuthored ? '+' : ''}`),
          tabButton('review', 'tabReview', `${reviewRequested.length}${truncatedReview ? '+' : ''}`)]);
      }

      function renderTabPanel(id, panelItems, panelTruncated, emptyKey) {
        return h('div', {
          key: id,
          id: 'prd-panel-' + id,
          role: 'tabpanel',
          'aria-labelledby': 'prd-tab-' + id,
          hidden: tab !== id,
        },
        id === 'review'
          ? h('p', { className: 'prd-help prd-reviewNote' }, t('reviewNote'))
          : null,
        panelTruncated
          ? h('p', { className: 'prd-help prd-truncated' },
            t('truncated', { limit: overview && overview.limit ? overview.limit : 300 }))
          : null,
        panelItems.length === 0
          ? (usableHosts.length > 0 || errors.length === 0
            ? h('p', { className: 'prd-emptyText', role: 'status' }, t(emptyKey))
            : null)
          : h('ul', { className: 'prd-list' },
            panelItems.map((item) => h(PullRequestRow, { key: item.id, item, t, now }))));
      }

      let content;
      if (view === 'settings') {
        content = renderSettings();
      } else if (phase === 'loading') {
        content = h('p', { className: 'prd-loading', role: 'status', 'aria-busy': 'true' }, t('loading'));
      } else if (phase === 'error') {
        content = h('div', { className: 'prd-empty' },
          h('p', { className: 'prd-emptyTitle' }, t('loadFailed')),
          h('p', { className: 'prd-emptyText', role: 'alert' }, translateError(loadError, t)),
          h('button', {
            type: 'button',
            className: 'prd-btn',
            onClick: () => { void refresh(); },
          }, t('retry')));
      } else if (hosts.length === 0) {
        content = h('div', { className: 'prd-empty' },
          h('p', { className: 'prd-emptyTitle' }, t('noHostsTitle')),
          h('p', { className: 'prd-emptyText' }, t('noHostsText')),
          h('button', {
            type: 'button',
            className: 'prd-btn',
            onClick: openSettings,
          }, h(PlusGlyph), t('addServer')));
      } else {
        const fetchedLine = overview && overview.fetchedAt
          ? h('p', { className: 'prd-help prd-fetched' },
            t('fetchedAt', { time: timeLabel(overview.fetchedAt, now, t) }))
          : null;
        content = h('div', null, renderErrors(), fetchedLine, renderTabs(),
          renderTabPanel('authored', authored, truncatedAuthored, 'emptyAuthored'),
          renderTabPanel('review', reviewRequested, truncatedReview, 'emptyReview'));
      }

      const feedback = [];
      if (notice) {
        feedback.push(h('p', {
          key: 'notice',
          className: 'prd-banner prd-bannerSuccess',
          role: 'status',
        }, h('span', { className: 'prd-bannerText' }, t(notice.key))));
      }
      if (actionError) {
        feedback.push(h('p', {
          key: 'action',
          className: 'prd-banner prd-bannerError',
          role: 'alert',
        }, h('span', { className: 'prd-bannerText' }, translateError(actionError, t))));
      }
      if (refreshError && (view === 'settings' || overview !== null)) {
        feedback.push(h('p', {
          key: 'refresh',
          className: 'prd-banner prd-bannerError',
          role: 'alert',
        }, h('span', { className: 'prd-bannerText' },
          t('refreshFailed') + ' ' + translateError(refreshError, t))));
      }

      const headerActions = view === 'settings'
        ? [h('button', {
          key: 'back',
          type: 'button',
          className: 'prd-btn',
          onClick: openList,
        }, h(BackGlyph), t('back'))]
        : [
          h('button', {
            key: 'refresh',
            type: 'button',
            className: 'prd-btn',
            disabled: busy || phase === 'loading',
            onClick: () => { void refresh(); },
          }, h(RefreshGlyph), busy ? t('refreshing') : t('refresh')),
          h('button', {
            key: 'servers',
            type: 'button',
            className: 'prd-btn',
            onClick: openSettings,
          }, h(SettingsGlyph), t('servers')),
        ];

      return h('div', {
        className: 'prd-page',
        'aria-busy': busy || phase === 'loading' ? 'true' : undefined,
      },
      h('style', null, STYLES),
      h('div', { className: 'prd-inner' },
        h('div', { className: 'prd-head' },
          h('div', { className: 'prd-headMain' },
            h('h1', { className: 'prd-title' }, t('title')),
            h('p', { className: 'prd-sub' },
              t(view === 'settings' ? 'subtitleSettings' : 'subtitle'))),
          h('div', { className: 'prd-actions' }, headerActions)),
        feedback,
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
        }, 'pr-dashboard: dictionaries');
        const t = ctx.locale.bind(NS);
        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: PANEL_ID,
          locale: NS,
        }, Panel));
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: PANEL_ID,
          order: 20,
          locale: NS,
          label: () => t('panel'),
        }, PanelIcon));
      },
    };
  },
});
