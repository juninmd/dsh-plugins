// Generated from shared/host-kit.js by scripts/sync-shared.mjs. Do not edit.
/**
 * Host kit: what every plugin's Host half needs around its own logic.
 *
 * Authenticated JSON routes, agent tools that answer JSON text, credential
 * records, and outbound requests with one deadline. A plugin supplies handlers
 * and error classes; the kit owns admission, parsing, limits, and status codes.
 */

import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join } from 'node:path';

/** A request the kit itself refuses, before a plugin handler runs. */
class RequestError extends Error {
  constructor(httpStatus, code, message) {
    super(message);
    this.code = code;
    this.httpStatus = httpStatus;
  }
}

const TEXT_OUTPUT = {
  schema: { type: 'string' },
  render: (_args, value) => [{ type: 'text', text: value }],
};

/** Safe view of a failure: known errors keep code and message, anything else stays on the Host. */
export function describeError(error, knownErrors = []) {
  if (error?.name === 'AbortError') return { code: 'aborted', message: 'The request was cancelled.' };
  if (!(error instanceof RequestError) && !knownErrors.some((known) => error instanceof known)) {
    return { code: 'internal_error', message: 'Unexpected error.' };
  }
  const view = { code: error.code, message: error.message };
  for (const field of ['reason', 'status', 'rpcCode']) {
    if (error[field] !== undefined && error[field] !== null) view[field] = error[field];
  }
  return view;
}

export function sendJson(res, status, payload) {
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.end(JSON.stringify(payload));
}

async function readJsonBody(req, maxBytes, anyJson) {
  const essence = String(req.headers['content-type'] ?? '').split(';', 1)[0].trim().toLowerCase();
  if (essence !== 'application/json') {
    throw new RequestError(415, 'bad_request', 'content-type must be application/json');
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.byteLength;
    if (size > maxBytes) {
      req.resume?.();
      throw new RequestError(413, 'payload_too_large', 'The request body is too large.');
    }
    chunks.push(buffer);
  }
  let body;
  try {
    body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new RequestError(400, 'bad_request', 'The request body must be JSON.');
  }
  if (!anyJson && (body === null || typeof body !== 'object' || Array.isArray(body))) {
    throw new RequestError(400, 'bad_request', 'The request body must be a JSON object.');
  }
  return body;
}

/**
 * @param ctx - the plugin context (`webServer`, `connection`, `tools`).
 * @param options.plugin - plugin name, used in effect labels and logs.
 * @param options.knownErrors - error classes whose code and message may leave the Host.
 * @param options.statuses - HTTP status per error code; other known codes answer 400.
 * @param options.toolError - when given, a failing tool answers `{ ok: false, error: toolError(error) }`
 *   so the model can react; otherwise the failure reaches the harness as a tool error.
 */
/** Last UI language a panel request named (`x-dsh-locale`); the command API carries none. */
let lastClientLocale = 'en';
const LOCALE_HEADER_PATTERN = /^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/;

export function clientLocale() {
  return lastClientLocale;
}

export function createHostKit(ctx, { plugin, knownErrors = [], statuses = {}, toolError, maxBodyBytes = 64 * 1024 }) {
  function fail(res, error, path) {
    const view = describeError(error, knownErrors);
    const unexpected = view.code === 'internal_error';
    if (unexpected) ctx.logger?.warn?.('%s: %s failed: %s', plugin, path, error?.stack ?? error);
    sendJson(res, error?.httpStatus ?? (unexpected ? 500 : statuses[view.code] ?? 400), { ok: false, error: view });
  }

  /**
   * Register an authenticated route. `handlers` maps a method to
   * `({ req, res, url, body }) => payload`; returning undefined means the
   * handler already answered. `anyJson` also admits non-object bodies.
   */
  function route(path, handlers, { anyJson = false } = {}) {
    const allow = Object.keys(handlers).join(', ');
    ctx.effect(() => ctx.webServer.register({
      kind: 'exact',
      auth: 'required',
      path,
      handler: async (req, res) => {
        // DeepSeek Harness 0.2.2+ admits routes through `auth: 'required'` and no longer has
        // `connection.requestRejection`; keep the explicit check only where it still exists.
        const rejection = ctx.connection?.requestRejection?.({ headers: req.headers });
        if (rejection !== undefined) {
          res.statusCode = rejection;
          res.end();
          return;
        }
        if (!Object.hasOwn(handlers, req.method)) {
          res.statusCode = 405;
          res.setHeader('allow', allow);
          res.end();
          return;
        }
        const locale = req.headers?.['x-dsh-locale'];
        if (typeof locale === 'string' && LOCALE_HEADER_PATTERN.test(locale)) lastClientLocale = locale;
        try {
          const body = req.method === 'POST' ? await readJsonBody(req, maxBodyBytes, anyJson) : undefined;
          const url = new URL(String(req.url ?? '/'), 'http://localhost');
          const payload = await handlers[req.method]({ req, res, url, body });
          if (payload !== undefined) sendJson(res, 200, payload);
        } catch (error) {
          fail(res, error, path);
        }
      },
    }), `${plugin}: ${allow} ${path}`);
  }

  /** Register an agent tool whose result object is returned as JSON text. */
  function tool({ name, description, properties = {}, required, concurrent = false, execute }) {
    ctx.effect(() => ctx.tools.register({
      name,
      description,
      parameters: { type: 'object', properties, ...(required ? { required } : {}), additionalProperties: false },
      output: TEXT_OUTPUT,
      isConcurrencySafe: () => concurrent,
      async execute(args, exec) {
        try {
          return JSON.stringify(await execute(args ?? {}, exec));
        } catch (error) {
          if (!toolError) throw error;
          return JSON.stringify({ ok: false, error: toolError(error) });
        }
      },
    }), `${plugin}: ${name} tool`);
  }

  return { route, tool };
}

/** Ids the plugins use for credential records: `<scope>/<id>`. */
export const RECORD_ID_PATTERN = /^[a-z][a-z0-9-]*$/;

/** Every readable `grant` record of one scope, parsed; `parse` returns null to skip a record. */
export async function readGrants(credentials, scope, parse) {
  const grants = [];
  for (const entry of await credentials.listRecords()) {
    const key = String(entry.key);
    const id = key.startsWith(`${scope}/`) ? key.slice(scope.length + 1) : '';
    if (!RECORD_ID_PATTERN.test(id)) continue;
    let record;
    try {
      record = await credentials.readRecord(key);
    } catch {
      continue; // one unreadable record must not hide the others
    }
    const parsed = parse(grantPayload(record));
    if (parsed) grants.push({ ...parsed, id });
  }
  return grants;
}

/** The v1 payload of a `grant` record, or null. */
export function grantPayload(record) {
  const payload = record?.kind === 'grant' ? record.payload : null;
  return payload && typeof payload === 'object' && payload.v === 1 ? payload : null;
}

/** A saved token may only be reused on the origin it was issued for. */
export function sameOrigin(left, right) {
  try {
    return new URL(left).origin === new URL(right).origin;
  } catch {
    return false;
  }
}

const NETWORK_REASONS = {
  ENOTFOUND: 'dns',
  EAI_AGAIN: 'dns',
  ECONNREFUSED: 'refused',
  ECONNRESET: 'reset',
  CERT_HAS_EXPIRED: 'certificate',
  DEPTH_ZERO_SELF_SIGNED_CERT: 'certificate',
  SELF_SIGNED_CERT_IN_CHAIN: 'certificate',
  UNABLE_TO_VERIFY_LEAF_SIGNATURE: 'certificate',
  ERR_TLS_CERT_ALTNAME_INVALID: 'certificate',
  // An https:// address whose server only speaks plain http.
  ERR_SSL_WRONG_VERSION_NUMBER: 'tls',
  ERR_SSL_PACKET_LENGTH_TOO_LONG: 'tls',
  EPROTO: 'tls',
};
const REASON_TEXT = {
  dns: 'The server name could not be resolved.',
  refused: 'The server refused the connection.',
  reset: 'The connection was reset.',
  certificate: 'The server certificate could not be verified.',
  tls: 'The server did not answer over HTTPS.',
};

/** Message plus a stable `reason` the Client can translate. */
function networkFailure(error) {
  const code = typeof error?.cause?.code === 'string' ? error.cause.code : undefined;
  const reason = NETWORK_REASONS[code];
  if (reason) return { message: REASON_TEXT[reason], reason };
  if (code) return { message: `Network error (${code}).` };
  return { message: error?.message ? `Network error: ${error.message}` : 'The server could not be reached.' };
}

/**
 * `fetch` whose deadline and cancellation cover the whole exchange, including
 * the body read by `consume`, so a stalled response cannot hang a request.
 *
 * @param options.ErrorClass - thrown as `new ErrorClass(code, message, { reason })` with code
 *   `timeout`, `aborted`, or `network`; errors of this class thrown by `consume` pass through.
 */
export async function fetchWithDeadline(url, init, { ErrorClass, timeoutMs, signal, fetchImpl = globalThis.fetch }, consume) {
  const deadline = new AbortController();
  const timer = setTimeout(() => deadline.abort(new Error('timeout')), timeoutMs);
  const combined = signal ? AbortSignal.any([signal, deadline.signal]) : deadline.signal;
  try {
    combined.throwIfAborted();
    return await consume(await fetchImpl(url, { ...init, signal: combined }));
  } catch (error) {
    if (error instanceof ErrorClass) throw error;
    if (signal?.aborted || (error?.name === 'AbortError' && !deadline.signal.aborted)) {
      throw new ErrorClass('aborted', 'The request was cancelled.');
    }
    if (deadline.signal.aborted) throw new ErrorClass('timeout', `The server did not respond within ${timeoutMs / 1000} s.`);
    const { message, reason } = networkFailure(error);
    throw new ErrorClass('network', message, { reason });
  } finally {
    clearTimeout(timer);
  }
}

/** `$DSH_HOME/data/<plugin>/<name>`, else `~/.dsh/data/<plugin>/<name>`. */
export function pluginDataFile(plugin, name, env = process.env) {
  const home = typeof env.DSH_HOME === 'string' && env.DSH_HOME.trim() !== ''
    ? env.DSH_HOME.trim().replace(/^~(?=$|[\\/])/, homedir())
    : join(homedir(), '.dsh');
  return join(home, 'data', plugin, name);
}

/** Replace `file` with `value` as JSON in one step (temp file + rename), readable by the owner only. */
export function writeJsonAtomic(file, value) {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const temp = `${file}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
  writeFileSync(temp, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 });
  renameSync(temp, file);
}

/**
 * A plugin's JSON state file that never costs the user what it cannot read.
 *
 * A damaged file (a slip in a manual edit, a disk error) must neither stop the
 * plugin nor be replaced: it stays where it is until something is saved, and
 * is then moved aside.
 *
 * @param options.parse - turns the parsed JSON into the state, and throws when it is not one.
 * @returns `value` (undefined without a readable file), `write`, and `unreadable`, which tells the panel where the damaged file is.
 */
export function openStateFile(file, { plugin, parse, logger }) {
  const prefix = `${basename(file)}.unreadable-`;
  let value;
  let damage = null;
  /** The damaged file once it is out of the way, also by an earlier start; its time makes the names sort by age. */
  let keptAs = null;
  try {
    value = parse(JSON.parse(readFileSync(file, 'utf8')));
  } catch (error) {
    if (error.code !== 'ENOENT') damage = error;
  }
  if (damage) logger?.warn?.('%s: could not read %s, starting empty: %s', plugin, file, damage.message);
  else {
    try {
      const latest = readdirSync(dirname(file)).filter((name) => name.startsWith(prefix)).sort().at(-1);
      if (latest) keptAs = join(dirname(file), latest);
    } catch {
      // No folder yet, so nothing was kept in it.
    }
  }
  return {
    value,
    get unreadable() {
      const kept = damage ? file : keptAs;
      return kept && existsSync(kept) ? { file: kept, original: basename(file) } : null;
    },
    write(next) {
      // The user may have deleted the damaged file by hand.
      if (!damage || !existsSync(file)) {
        writeJsonAtomic(file, next);
        damage = null;
        return;
      }
      const copy = join(dirname(file), prefix + new Date().toISOString().replace(/[:.]/g, '-'));
      renameSync(file, copy);
      try {
        writeJsonAtomic(file, next);
      } catch (error) {
        renameSync(copy, file);
        throw error;
      }
      keptAs = copy;
      damage = null;
    },
  };
}

/**
 * The harness's chats, followed while they are loaded: a profile without a Web UI has neither service.
 *
 * @returns `sessions` (the session controller, or null), `workspaceList()` (null while unknown), and `location(wanted)`,
 *   the argument for `sessions.create`: the Workspace whose title `wanted` accepts, else the first one, else the
 *   harness's default folder.
 */
export function followChats(ctx, plugin) {
  const chats = {
    sessions: null,
    workspaces: null,
    workspaceList() {
      try {
        return chats.workspaces?.list?.() ?? null;
      } catch {
        return null; // the registry is still starting
      }
    },
    location(wanted) {
      const list = chats.workspaceList() ?? [];
      const chosen = (wanted && list.find(({ title }) => wanted(String(title ?? '')))) || list[0];
      return chosen?.id ? { workspaceId: chosen.id } : {};
    },
  };
  for (const [key, service] of [['sessions', 'sessionController'], ['workspaces', 'workspaceRegistry']]) {
    ctx.plugin({
      name: `${plugin}-${key}`,
      inject: [service],
      apply(sub) {
        chats[key] = sub[service];
        sub.effect(() => () => { chats[key] = null; }, `${plugin}: ${service}`);
      },
    });
  }
  return chats;
}
