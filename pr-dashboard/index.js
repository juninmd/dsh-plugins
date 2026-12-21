/**
 * Pull request dashboard, Host half.
 *
 * Two authenticated HTTP routes serve the browser panel, and one agent tool
 * exposes the read-only overview. Provider tokens live in the credentials
 * service as `pr-dashboard/<host>` grant records and never cross the wire.
 */

import {
  MAX_ITEMS_PER_LIST, ProviderError, SCOPE, errorView, fetchHostPullRequests,
  hostIdFor, normalizeProvider, normalizeServerUrl, serverHostLabel,
  validStoredBaseUrl, validateCredential,
} from './providers.js';

export const name = 'pr-dashboard';
export const inject = ['webServer', 'connection', 'credentials', 'tools'];

const OVERVIEW_PATH = '/api/pr-dashboard/overview';
const HOSTS_PATH = '/api/pr-dashboard/hosts';
const HOST_ID_PATTERN = /^[a-z][a-z0-9-]*$/;
const CACHE_TTL_MS = 60_000;
const MAX_BODY_BYTES = 64 * 1024;

export function apply(ctx) {
  const credentials = ctx.credentials;
  const connection = ctx.connection;
  const webServer = ctx.webServer;

  let cache = null;
  let revision = 0;

  function grantPayload(record) {
    if (!record || record.kind !== 'grant' || !record.payload || typeof record.payload !== 'object') return null;
    const payload = record.payload;
    if (payload.v !== 1) return null;
    if (payload.provider !== 'github' && payload.provider !== 'gitlab') return null;
    if (!validStoredBaseUrl(payload.baseUrl)) return null;
    if (typeof payload.token !== 'string' || payload.token === '') return null;
    return payload;
  }

  async function readHosts() {
    const entries = await credentials.listRecords();
    const hosts = [];
    for (const entry of entries) {
      const key = String(entry.key);
      if (!key.startsWith(`${SCOPE}/`)) continue;
      const id = key.slice(SCOPE.length + 1);
      if (!HOST_ID_PATTERN.test(id)) continue;
      let payload;
      try {
        payload = grantPayload(await credentials.readRecord(key));
      } catch {
        payload = null;
      }
      if (payload === null) continue;
      let label;
      try {
        label = typeof payload.label === 'string' && payload.label.trim() !== ''
          ? payload.label.trim()
          : serverHostLabel(payload.baseUrl);
      } catch {
        continue;
      }
      hosts.push({
        id,
        provider: payload.provider,
        baseUrl: payload.baseUrl,
        label,
        account: typeof payload.account === 'string' && payload.account !== '' ? payload.account : null,
        token: payload.token,
      });
    }
    hosts.sort((left, right) => left.provider.localeCompare(right.provider)
      || left.label.localeCompare(right.label));
    return hosts;
  }

  function publicHost(host) {
    return {
      id: host.id,
      provider: host.provider,
      baseUrl: host.baseUrl,
      label: host.label,
      account: host.account ?? null,
      tokenSet: true,
    };
  }

  function byUpdatedDesc(left, right) {
    const leftTime = left.updatedAt ? Date.parse(left.updatedAt) : 0;
    const rightTime = right.updatedAt ? Date.parse(right.updatedAt) : 0;
    const leftSafe = Number.isFinite(leftTime) ? leftTime : 0;
    const rightSafe = Number.isFinite(rightTime) ? rightTime : 0;
    if (leftSafe !== rightSafe) return rightSafe - leftSafe;
    return String(left.title).localeCompare(String(right.title));
  }

  async function buildOverview(force = false, signal) {
    if (!force && cache !== null && Date.now() - cache.at < CACHE_TTL_MS) {
      return { ...cache.data, cached: true };
    }
    const startedRevision = revision;
    const hosts = await readHosts();
    const results = await Promise.all(hosts.map(async (host) => {
      try {
        return { host, result: await fetchHostPullRequests(host, { signal }) };
      } catch (error) {
        return { host, error };
      }
    }));
    const authored = [];
    const reviewRequested = [];
    const errors = [];
    const publicHosts = [];
    const truncated = { authored: false, reviewRequested: false };
    for (const entry of results) {
      const base = publicHost(entry.host);
      if (entry.error !== undefined) {
        const error = errorView(entry.error);
        errors.push({
          hostId: base.id,
          provider: base.provider,
          baseUrl: base.baseUrl,
          label: base.label,
          ...error,
        });
        publicHosts.push({ ...base, error });
        continue;
      }
      const result = entry.result;
      publicHosts.push({ ...base, account: result.account ?? base.account, error: null });
      authored.push(...result.authored);
      reviewRequested.push(...result.reviewRequested);
      if (result.truncated && result.truncated.authored) truncated.authored = true;
      if (result.truncated && result.truncated.reviewRequested) truncated.reviewRequested = true;
    }
    authored.sort(byUpdatedDesc);
    reviewRequested.sort(byUpdatedDesc);
    const data = {
      hosts: publicHosts,
      authored,
      reviewRequested,
      errors,
      truncated,
      limit: MAX_ITEMS_PER_LIST,
      fetchedAt: new Date().toISOString(),
      cached: false,
    };
    if (revision === startedRevision) cache = { at: Date.now(), data };
    return data;
  }

  function hostIdOrThrow(value) {
    if (typeof value !== 'string' || !HOST_ID_PATTERN.test(value)) {
      throw new ProviderError('bad_request', 'Invalid host id.');
    }
    return value;
  }

  function cleanedLabel(value) {
    if (typeof value !== 'string') return '';
    return value.replace(/\s+/g, ' ').trim().slice(0, 120);
  }

  async function saveHost(body) {
    const provider = normalizeProvider(body.provider);
    const baseUrl = normalizeServerUrl(provider, typeof body.baseUrl === 'string' ? body.baseUrl : '');
    const label = cleanedLabel(body.label);
    const tokenInput = typeof body.token === 'string' ? body.token.trim() : '';
    const requestedId = body.id === undefined || body.id === null ? null : hostIdOrThrow(body.id);
    const nextId = hostIdFor(provider, baseUrl);
    const targetKey = `${SCOPE}/${nextId}`;
    const sourceKey = requestedId === null ? null : `${SCOPE}/${requestedId}`;
    const sourceRecord = sourceKey === null ? undefined : await credentials.readRecord(sourceKey);
    const source = grantPayload(sourceRecord);
    const targetRecord = sourceKey === targetKey ? sourceRecord : await credentials.readRecord(targetKey);
    const target = sourceKey === targetKey ? source : grantPayload(targetRecord);
    if (sourceKey !== null && sourceKey !== targetKey && targetRecord !== undefined && target !== null) {
      throw new ProviderError('conflict', 'A server with this address already exists.');
    }
    const base = source ?? target;
    // A saved token is only reused on the server it was issued for; another origin must get its own.
    const reusable = base !== null && new URL(base.baseUrl).origin === new URL(baseUrl).origin;
    const token = tokenInput !== '' ? tokenInput : (reusable && typeof base.token === 'string' ? base.token : '');
    if (token === '') throw new ProviderError('token_required', 'Enter a personal access token.');
    const serverChanged = base === null || base.provider !== provider || base.baseUrl !== baseUrl;
    const tokenChanged = tokenInput !== '' && tokenInput !== (base && typeof base.token === 'string' ? base.token : '');
    let account = base && typeof base.account === 'string' && base.account !== '' ? base.account : null;
    if (serverChanged || tokenChanged) {
      account = (await validateCredential({ provider, baseUrl, token })).account;
    }
    const displayLabel = label !== '' ? label : serverHostLabel(baseUrl);
    const payload = { v: 1, provider, baseUrl, label: displayLabel, account, token };
    await credentials.modifyRecord(targetKey, async () => ({ kind: 'grant', payload }));
    if (sourceKey !== null && sourceKey !== targetKey) {
      await credentials.deleteRecord(sourceKey);
    }
    revision += 1;
    cache = null;
    return publicHost({ id: nextId, provider, baseUrl, label: displayLabel, account });
  }

  async function deleteHost(body) {
    const id = hostIdOrThrow(body.id);
    await credentials.deleteRecord(`${SCOPE}/${id}`);
    revision += 1;
    cache = null;
    return { ok: true };
  }

  function sendJson(res, status, payload) {
    res.statusCode = status;
    res.setHeader('content-type', 'application/json; charset=utf-8');
    res.setHeader('cache-control', 'no-store');
    res.end(JSON.stringify(payload));
  }

  function rejected(req, res) {
    // DeepSeek Harness 0.2.2+ admits routes through `auth: 'required'` and no longer has
    // `connection.requestRejection`; keep the explicit check only where it still exists.
    if (typeof connection?.requestRejection !== 'function') return false;
    const rejection = connection.requestRejection({ headers: req.headers });
    if (rejection === undefined) return false;
    res.statusCode = rejection;
    res.end();
    return true;
  }

  async function readJsonBody(req) {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      size += buffer.byteLength;
      if (size > MAX_BODY_BYTES) {
        req.resume();
        return { ok: false, status: 413, code: 'payload_too_large' };
      }
      chunks.push(buffer);
    }
    const text = Buffer.concat(chunks).toString('utf8');
    if (text.trim() === '') return { ok: false, status: 400, code: 'bad_request' };
    try {
      return { ok: true, value: JSON.parse(text) };
    } catch {
      return { ok: false, status: 400, code: 'bad_request' };
    }
  }

  function errorStatus(code) {
    switch (code) {
      case 'bad_request':
      case 'invalid_url':
      case 'invalid_provider':
      case 'token_required':
        return 400;
      case 'conflict':
        return 409;
      case 'unauthorized':
      case 'forbidden':
      case 'not_found':
        return 422;
      case 'rate_limit':
        return 429;
      case 'network':
      case 'timeout':
      case 'invalid_response':
      case 'server_error':
      case 'http_error':
        return 502;
      default:
        return 500;
    }
  }

  ctx.effect(() => webServer.register({
    kind: 'exact',
    auth: 'required',
    path: OVERVIEW_PATH,
    handler: async (req, res) => {
      if (rejected(req, res)) return;
      if (req.method !== 'GET') {
        res.statusCode = 405;
        res.setHeader('allow', 'GET');
        res.end();
        return;
      }
      try {
        const url = new URL(String(req.url ?? '/'), 'http://localhost');
        const force = url.searchParams.get('refresh') === '1';
        sendJson(res, 200, await buildOverview(force));
      } catch (error) {
        sendJson(res, 500, { ok: false, error: errorView(error) });
      }
    },
  }), `pr-dashboard: GET ${OVERVIEW_PATH}`);

  ctx.effect(() => webServer.register({
    kind: 'exact',
    auth: 'required',
    path: HOSTS_PATH,
    handler: async (req, res) => {
      if (rejected(req, res)) return;
      if (req.method !== 'POST') {
        res.statusCode = 405;
        res.setHeader('allow', 'POST');
        res.end();
        return;
      }
      const essence = String(req.headers['content-type'] ?? '').split(';', 1)[0].trim().toLowerCase();
      if (essence !== 'application/json') {
        sendJson(res, 415, {
          ok: false,
          error: { code: 'bad_request', message: 'content-type must be application/json' },
        });
        return;
      }
      let read;
      try {
        read = await readJsonBody(req);
      } catch {
        sendJson(res, 400, { ok: false, error: { code: 'bad_request', message: 'The request body could not be read.' } });
        return;
      }
      if (!read.ok) {
        sendJson(res, read.status, {
          ok: false,
          error: {
            code: read.code,
            message: read.code === 'payload_too_large' ? 'The request body is too large.' : 'The request body must be JSON.',
          },
        });
        return;
      }
      const body = read.value;
      if (!body || typeof body !== 'object' || Array.isArray(body)) {
        sendJson(res, 400, { ok: false, error: { code: 'bad_request', message: 'The request body must be a JSON object.' } });
        return;
      }
      try {
        if (body.action === 'delete') {
          sendJson(res, 200, await deleteHost(body));
          return;
        }
        if (body.action === 'save') {
          sendJson(res, 200, { ok: true, host: await saveHost(body) });
          return;
        }
        sendJson(res, 400, { ok: false, error: { code: 'bad_request', message: 'action must be save or delete.' } });
      } catch (error) {
        const view = errorView(error);
        sendJson(res, errorStatus(view.code), { ok: false, error: view });
      }
    },
  }), `pr-dashboard: POST ${HOSTS_PATH}`);

  ctx.effect(() => ctx.tools.register({
    name: 'pr_dashboard',
    description: 'List open pull requests the user created and open pull requests whose review the user was asked for, '
      + 'across the hosts configured in the Pull requests panel. Returns a JSON string with hosts, authored, '
      + 'reviewRequested, errors, truncated, limit, fetchedAt, and cached. Provider tokens stay on the Host and are '
      + 'never included in the result. Pass refresh=true to bypass the short Host cache and query the provider APIs again.',
    parameters: {
      type: 'object',
      properties: {
        refresh: {
          type: 'boolean',
          description: 'Bypass the short Host cache and fetch fresh results (uses provider API rate limits).',
        },
      },
      additionalProperties: false,
    },
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: value }],
    },
    isConcurrencySafe: () => true,
    async execute(args, exec) {
      const force = Boolean(args && typeof args === 'object' && args.refresh === true);
      const data = await buildOverview(force, exec.signal);
      return JSON.stringify(data);
    },
  }), 'pr-dashboard: agent tool');
}
