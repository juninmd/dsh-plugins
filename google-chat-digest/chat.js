/** Reads messages from Google's Chat MCP server (Streamable HTTP, stateless calls). */

import { DigestError } from './errors.js';
import { fetchWithDeadline } from './host-kit.js';

/**
 * The endpoint for hosts that cannot show Google's approval prompts. It also
 * has no tool that sends messages.
 */
export const CHAT_MCP_URL = 'https://chatmcp.googleapis.com/mcp/v1self';
const TIMEOUT_MS = 45_000;
const PAGE_SIZE = 100; // the server's maximum
/** Bounds the cost of one digest. */
export const MAX_MESSAGES = 600;
const MAX_PAGES = 50;
export const URL_PATTERN = /https?:\/\/[^\s<>()[\]|"'`]+/gi;

/** JSON-RPC answer from a JSON body or from an event stream. */
export function parseAnswer(contentType, text) {
  const candidates = contentType.includes('text/event-stream')
    ? text.split(/\r?\n\r?\n/).map((event) => event.split(/\r?\n/).filter((line) => line.startsWith('data:')).map((line) => line.slice(5)).join('\n'))
    : [text];
  for (const candidate of candidates) {
    try {
      const message = JSON.parse(candidate);
      if (message && ('result' in message || 'error' in message)) return message;
    } catch { /* not the answer: a comment or a notification */ }
  }
  throw new DigestError('invalid_response', 'The Chat server returned something that is not a JSON-RPC answer.');
}

function toolValue({ result, error }) {
  if (error) throw new DigestError('chat_refused', String(error.message ?? 'The Chat server refused the request.'));
  const text = (result.content ?? []).filter((part) => part.type === 'text').map((part) => part.text).join('\n');
  if (result.isError) throw new DigestError('chat_refused', text.slice(0, 500) || 'The Chat server refused the request.');
  if (result.structuredContent) return result.structuredContent;
  try {
    return JSON.parse(text);
  } catch {
    throw new DigestError('invalid_response', 'The Chat server returned an unexpected result.');
  }
}

export const cleanUrl = (url) => url.replace(/[.,;:!?*_~]+$/, '');

function normalize(raw) {
  const text = [
    typeof raw.plaintextBody === 'string' ? raw.plaintextBody.trim() : '',
    raw.quotedMessageMetadata?.quoteType === 'FORWARD' ? String(raw.quotedMessageMetadata.plaintextBody ?? '').trim() : '',
  ].filter(Boolean).join('\n> ');
  const attachments = [...(raw.attachments ?? []), ...(raw.quotedMessageMetadata?.attachments ?? [])]
    .map(({ filename, mimeType, driveFileId }) => ({ name: String(filename || 'file'), mime: String(mimeType ?? ''), driveId: driveFileId || null }));
  return {
    id: raw.messageId,
    space: raw.messageId.split('/').slice(0, 2).join('/'),
    sender: String(raw.sender?.displayName || raw.sender?.email || '?'),
    at: raw.createTime,
    text,
    links: [...new Set((text.match(URL_PATTERN) ?? []).map(cleanUrl))],
    attachments,
  };
}

export function createChat({ auth, url = CHAT_MCP_URL }) {
  let nextId = 1;

  async function send(name, args, token, signal) {
    return fetchWithDeadline(url, {
      method: 'POST',
      redirect: 'error', // the token is only for this address
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: `Bearer ${token}` },
      body: JSON.stringify({ jsonrpc: '2.0', id: nextId++, method: 'tools/call', params: { name, arguments: args } }),
    }, { ErrorClass: DigestError, timeoutMs: TIMEOUT_MS, signal }, async (response) => {
      if (response.status === 401) return null;
      const text = await response.text();
      if (response.status === 403) throw new DigestError('chat_forbidden', forbiddenReason(text), { status: 403 });
      if (response.status === 429) throw new DigestError('chat_busy', 'Google is limiting requests.', { status: 429 });
      if (!response.ok) throw new DigestError('chat_failed', `The Chat server answered ${response.status}.`, { status: response.status });
      return toolValue(parseAnswer(response.headers.get('content-type') ?? '', text));
    });
  }

  function forbiddenReason(text) {
    try {
      const { error, result } = JSON.parse(text);
      return String(error?.message ?? result.content[0].text).slice(0, 500);
    } catch {
      return 'Google refused the access.';
    }
  }

  async function call(name, args, signal) {
    const value = await send(name, args, await auth.accessToken(), signal)
      ?? await send(name, args, await auth.accessToken({ renew: true }), signal);
    if (value === null) throw new DigestError('chat_unauthorized', 'Google refused the token.', { status: 401 });
    return value;
  }

  /** Names of the spaces the user is in; direct messages have none here. */
  async function spaceNames(signal) {
    const { conversations = [] } = await call('search_conversations', { pageSize: 1000 }, signal);
    return new Map(conversations.map(({ conversationId, displayName }) => [conversationId, displayName]));
  }

  /** Messages of every conversation created in the period, oldest first. */
  async function collect({ from, to, signal }) {
    const found = new Map();
    let pageToken;
    const tokens = new Set(); // a repeated token would loop forever
    do {
      const page = await call('search_messages', {
        searchParameters: { startTime: from, endTime: to },
        pageSize: PAGE_SIZE,
        ...(pageToken ? { pageToken } : {}),
      }, signal);
      for (const raw of page.messages ?? []) if (typeof raw.messageId === 'string') found.set(raw.messageId, normalize(raw));
      pageToken = page.nextPageToken;
      if (tokens.has(pageToken)) break;
      tokens.add(pageToken);
    } while (pageToken && found.size < MAX_MESSAGES && tokens.size < MAX_PAGES);
    if (pageToken && found.size === 0) throw new DigestError('invalid_response', 'The Chat server sent only empty pages.');

    const messages = [...found.values()]
      .filter((message) => message.text !== '' || message.attachments.length > 0)
      .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
    if (messages.length === 0) return { messages, truncated: false };
    const names = await spaceNames(signal);
    const people = new Map();
    for (const { space, sender } of messages) people.set(space, new Set([...(people.get(space) ?? []), sender]));
    for (const message of messages) {
      message.direct = !names.has(message.space);
      message.conversation = names.get(message.space) || [...people.get(message.space)].slice(0, 3).join(', ');
    }
    return { messages, truncated: Boolean(pageToken) };
  }

  return { collect };
}
