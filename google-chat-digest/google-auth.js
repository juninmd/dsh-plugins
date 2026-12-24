/**
 * Google sign-in for the Chat MCP server: OAuth 2.0 for installed apps (PKCE,
 * loopback redirect) with the user's own client.
 *
 * The harness's MCP sign-in cannot be used: it only speaks for clients without
 * a secret, and Google requires the secret of its clients in every exchange.
 */

import { createHash, randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { DigestError } from './errors.js';
import { fetchWithDeadline, grantPayload } from './host-kit.js';

const RECORD_KEY = 'google-chat-digest/account';
/** Read-only on purpose: a digest never writes to Chat. */
export const SCOPES = ['chat.spaces.readonly', 'chat.messages.readonly', 'chat.memberships.readonly']
  .map((scope) => `https://www.googleapis.com/auth/${scope}`);
export const GOOGLE_ENDPOINTS = {
  authorize: 'https://accounts.google.com/o/oauth2/v2/auth',
  exchange: 'https://oauth2.googleapis.com/token',
  revoke: 'https://oauth2.googleapis.com/revoke',
};
const CLIENT_ID_PATTERN = /^[\w-]+\.apps\.googleusercontent\.com$/;
const SIGN_IN_TTL_MS = 10 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 20_000;
/** Renew before the token expires in the middle of a request. */
const EXPIRY_MARGIN_MS = 60_000;

const base64url = (bytes) => bytes.toString('base64url');
const PAGES = {
  en: { done: 'Google Chat is connected. You can close this page.', failed: 'The sign-in did not work. Go back to DeepSeek Harness and try again.' },
  pt: { done: 'O Google Chat está conectado. Você pode fechar esta página.', failed: 'O login não funcionou. Volte ao DeepSeek Harness e tente de novo.' },
};

export function createGoogleAuth({ credentials, endpoints = GOOGLE_ENDPOINTS, locale = () => 'en', onConnected = () => {}, logger }) {
  let pending = null; // the sign-in waiting for the browser
  let access = null; // { token, expiresAt }, only in memory
  let refreshing = null;
  let epoch = 0; // changes with the account, so a late renewal cannot touch the next one
  let rejected = false; // Google refused the saved grant

  async function readAccount() {
    const saved = grantPayload(await credentials.readRecord(RECORD_KEY));
    return saved && saved.clientId && saved.clientSecret && saved.refreshToken ? saved : null;
  }

  function closePending() {
    clearTimeout(pending?.timer);
    pending?.server.close();
    pending?.server.closeIdleConnections();
    pending = null;
  }

  function requestToken(params) {
    return fetchWithDeadline(endpoints.exchange, {
      method: 'POST',
      redirect: 'error',
      headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
      body: new URLSearchParams(params).toString(),
    }, { ErrorClass: DigestError, timeoutMs: REQUEST_TIMEOUT_MS }, async (response) => {
      const payload = await response.json().catch(() => null);
      if (response.ok && typeof payload?.access_token === 'string') return payload;
      const code = { invalid_grant: 'signin_expired', invalid_client: 'client_refused', unauthorized_client: 'client_refused' }[payload?.error];
      throw new DigestError(code ?? 'signin_failed', `Google answered ${response.status} ${payload?.error ?? ''}`.trim(), { status: response.status });
    });
  }

  function remember({ access_token: token, expires_in: seconds }) {
    access = { token, expiresAt: Date.now() + (Number(seconds) || 0) * 1000 };
    return token;
  }

  function newEpoch() {
    epoch += 1;
    access = null;
    refreshing = null;
    rejected = false;
  }

  async function begin({ clientId, clientSecret }) {
    const saved = await readAccount();
    const id = String(clientId ?? '').trim() || saved?.clientId || '';
    const secret = String(clientSecret ?? '').trim() || (id === saved?.clientId ? saved.clientSecret : '');
    if (!CLIENT_ID_PATTERN.test(id)) throw new DigestError('invalid_client_id', 'The client ID must end in .apps.googleusercontent.com.');
    if (secret === '') throw new DigestError('missing_secret', 'Enter the client secret.');

    const server = createServer((req, res) => {
      answerCallback(req, res).catch((error) => {
        logger?.warn?.('google-chat-digest: sign-in page: %s', error.message);
        res.writeHead(400).end();
      });
    });
    server.unref();
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
    const attempt = {
      server, id, secret, state: base64url(randomBytes(24)), verifier: base64url(randomBytes(48)), redirect: `http://127.0.0.1:${server.address().port}/`,
    };
    attempt.timer = setTimeout(() => { if (pending === attempt) closePending(); }, SIGN_IN_TTL_MS);
    attempt.timer.unref?.();
    attempt.url = `${endpoints.authorize}?${new URLSearchParams({
      client_id: id,
      redirect_uri: attempt.redirect,
      response_type: 'code',
      scope: SCOPES.join(' '),
      state: attempt.state,
      code_challenge: base64url(createHash('sha256').update(attempt.verifier).digest()),
      code_challenge_method: 'S256',
      access_type: 'offline',
      // Google only repeats the refresh token when the user consents again.
      prompt: 'consent',
    })}`;
    closePending();
    pending = attempt;
  }

  /** Finish with the address Google sent the browser to; also pasted by hand when the browser is on another computer. */
  async function finish(address) {
    const attempt = pending;
    if (!attempt) throw new DigestError('signin_missing', 'There is no sign-in in progress.');
    let params;
    try {
      params = new URL(String(address).trim(), attempt.redirect).searchParams;
    } catch {
      throw new DigestError('signin_address', 'This is not the address of the sign-in page.');
    }
    if (params.get('state') !== attempt.state) throw new DigestError('signin_address', 'This address belongs to another sign-in.');
    if (attempt.used) throw new DigestError('signin_missing', 'This sign-in is already being finished.');
    attempt.used = true; // Google accepts each code once
    try {
      if (!params.get('code')) throw new DigestError('signin_denied', 'Google did not authorize the access.');
      const granted = await requestToken({
        grant_type: 'authorization_code', code: params.get('code'), code_verifier: attempt.verifier,
        client_id: attempt.id, client_secret: attempt.secret, redirect_uri: attempt.redirect,
      });
      const scopes = String(granted.scope ?? '').split(' ');
      if (!SCOPES.every((scope) => scopes.includes(scope))) throw new DigestError('missing_scope', 'Not every permission was granted.');
      if (typeof granted.refresh_token !== 'string') throw new DigestError('signin_failed', 'Google did not return a refresh token.');
      if (pending !== attempt) throw new DigestError('signin_missing', 'The sign-in was cancelled.');
      const payload = { v: 1, clientId: attempt.id, clientSecret: attempt.secret, refreshToken: granted.refresh_token };
      await credentials.modifyRecord(RECORD_KEY, async () => ({ kind: 'grant', payload }));
      newEpoch();
      remember(granted);
    } finally {
      if (pending === attempt) closePending();
    }
    onConnected();
  }

  let callbackError = null;
  async function answerCallback(req, res) {
    const url = new URL(req.url, 'http://127.0.0.1');
    if (req.method !== 'GET' || url.pathname !== '/' || url.searchParams.get('state') !== pending?.state) {
      res.writeHead(404).end();
      return;
    }
    const text = PAGES[locale().startsWith('pt') ? 'pt' : 'en'];
    let message = text.done;
    try {
      await finish(req.url);
      callbackError = null;
    } catch (error) {
      callbackError = error instanceof DigestError ? error : new DigestError('signin_failed', 'The sign-in failed.');
      logger?.warn?.('google-chat-digest: sign-in failed: %s', error.message);
      message = text.failed;
    }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'content-security-policy': "default-src 'none'", connection: 'close' });
    res.end(`<!doctype html><meta name="viewport" content="width=device-width"><title>Google Chat</title><p>${message}</p>`);
  }

  /** A valid access token; `renew` skips the one in memory, after the server refused it. */
  async function accessToken({ renew = false } = {}) {
    if (!renew && access && access.expiresAt - EXPIRY_MARGIN_MS > Date.now()) return access.token;
    if (refreshing) return refreshing;
    const started = epoch;
    const same = () => { if (epoch !== started) throw new DigestError('aborted', 'The account changed.'); };
    const renewal = (async () => {
      const account = await readAccount();
      if (!account) throw new DigestError('signed_out', 'Google Chat is not connected.');
      try {
        const renewed = await requestToken({
          grant_type: 'refresh_token', refresh_token: account.refreshToken, client_id: account.clientId, client_secret: account.clientSecret,
        });
        same();
        return remember(renewed);
      } catch (error) {
        same();
        if (error.code === 'signin_expired') rejected = true;
        throw error;
      }
    })().finally(() => { if (refreshing === renewal) refreshing = null; });
    refreshing = renewal;
    return renewal;
  }

  async function signOut() {
    closePending();
    callbackError = null;
    const account = await readAccount();
    newEpoch();
    await credentials.deleteRecord(RECORD_KEY);
    if (!account) return;
    // The local grant is already gone; a failure here only leaves Google's side for the user to remove.
    await fetchWithDeadline(endpoints.revoke, {
      method: 'POST',
      redirect: 'error',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams([['token', account.refreshToken]]).toString(),
    }, { ErrorClass: DigestError, timeoutMs: REQUEST_TIMEOUT_MS }, async () => {})
      .catch((error) => logger?.warn?.('google-chat-digest: Google kept the access: %s', error.message));
  }

  async function status() {
    const account = await readAccount();
    return {
      state: account ? (rejected ? 'expired' : 'connected') : 'signed_out',
      clientId: account?.clientId ?? null,
      signInUrl: pending?.url ?? null,
      error: callbackError ? { code: callbackError.code, message: callbackError.message, ...(callbackError.reason ? { reason: callbackError.reason } : {}) } : null,
    };
  }

  return {
    begin: async (client) => { callbackError = null; await begin(client); },
    finish, accessToken, signOut, status, cancel: closePending, dispose: closePending,
  };
}
