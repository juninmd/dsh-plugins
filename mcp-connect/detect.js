/** Finds a server's real MCP address and how it wants people to sign in. */

import { McpConnectError } from './errors.js';
import { fetchWithDeadline } from './host-kit.js';

const TIMEOUT_MS = 12_000;
const HELLO = JSON.stringify({
  jsonrpc: '2.0',
  id: 1,
  method: 'initialize',
  params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'dsh-mcp-connect', version: '1.0.0' } },
});

const isLoopback = (host) => ['localhost', '127.0.0.1', '[::1]'].includes(host);

export function checkedUrl(text) {
  let url;
  try {
    url = new URL(text);
  } catch {
    throw new McpConnectError('invalid_url', 'Enter a valid http(s) address.');
  }
  if (!/^https?:$/.test(url.protocol)) throw new McpConnectError('invalid_url', 'Enter a valid http(s) address.');
  url.hash = '';
  return url;
}

/** Plain http to another machine exposes the token to the network. */
export function isInsecure(text) {
  try {
    const url = new URL(text);
    return url.protocol === 'http:' && !isLoopback(url.hostname);
  } catch {
    return false;
  }
}

/** The given address, then the paths servers commonly use when it is a home page or an old SSE endpoint. */
function candidates(url) {
  const list = [url.href];
  const path = url.pathname.replace(/\/$/, '');
  if (path === '' || path.endsWith('/sse')) {
    const guess = new URL(url);
    guess.pathname = path.replace(/\/sse$/, '') + '/mcp';
    list.push(guess.href);
  }
  return list;
}

async function request(url, init, options) {
  return fetchWithDeadline(url, { redirect: 'manual', ...init }, { ErrorClass: McpConnectError, timeoutMs: TIMEOUT_MS, ...options }, async (response) => {
    const view = { status: response.status, headers: response.headers };
    // An event stream may never end, and only the headers matter here.
    await response.body?.cancel().catch(() => {});
    return view;
  });
}

async function advertisesOAuth(url, challenge, options) {
  if (/resource_metadata=/i.test(challenge)) return true;
  const { origin, pathname } = new URL(url);
  const suffix = pathname.replace(/\/$/, '');
  const paths = [...new Set([`oauth-protected-resource${suffix}`, 'oauth-protected-resource', 'oauth-authorization-server'])];
  const found = await Promise.all(paths.map((path) => request(`${origin}/.well-known/${path}`, { headers: { accept: 'application/json' } }, options)
    .then(({ status, headers }) => status === 200 && /json/i.test(headers.get('content-type') ?? ''), () => false)));
  return found.includes(true);
}

/**
 * @param headers - resolved headers; they only ever go to the origin of `address`.
 * @returns `{ url, auth }` with `auth` one of `ok`, `oauth`, `token`, or `rejected` (the sent token was refused).
 */
export async function detectServer(address, headers = {}, options = {}) {
  const start = checkedUrl(address);
  const queue = candidates(start);
  const hasAuth = Object.keys(headers).some((name) => /auth|key|token|cookie/i.test(name));
  let failure;
  for (let i = 0; i < queue.length && i < 4; i += 1) {
    const url = queue[i];
    const { status, headers: answer } = await request(url, {
      method: 'POST',
      headers: { ...headers, 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
      body: HELLO,
    }, options);
    const type = answer.get('content-type') ?? '';
    if (status === 401) {
      if (hasAuth) return { url, auth: 'rejected' };
      return { url, auth: await advertisesOAuth(url, answer.get('www-authenticate') ?? '', options) ? 'oauth' : 'token' };
    }
    if (status === 403) return { url, auth: hasAuth ? 'rejected' : 'token' };
    if (status >= 300 && status < 400 && URL.canParse(answer.get('location') ?? '', url)) {
      const next = new URL(answer.get('location'), url);
      if (next.origin === start.origin && !queue.includes(next.href)) queue.splice(i + 1, 0, next.href);
    } else if ((status < 300 || (status >= 400 && status < 500 && ![404, 405, 410].includes(status))) && /json|event-stream/i.test(type)) {
      // Another 4xx in JSON is a server that wants a different protocol version, which the harness negotiates.
      return { url, auth: 'ok' };
    } else if (status >= 500) {
      failure = new McpConnectError('server_error', `The server answered HTTP ${status}.`);
    }
  }
  throw failure ?? new McpConnectError('not_mcp', 'No MCP server answered at this address.');
}
