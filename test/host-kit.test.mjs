import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHostKit, fetchWithDeadline, openStateFile, readGrants, sameOrigin } from '../shared/host-kit.js';
import { createHost } from './support/host.mjs';

class DemoError extends Error {
  constructor(code, message, { reason } = {}) {
    super(message);
    this.code = code;
    this.reason = reason;
  }
}

function setup(options) {
  const host = createHost(options);
  const kit = createHostKit(host.ctx, { plugin: 'demo', knownErrors: [DemoError], statuses: { gone: 410 }, maxBodyBytes: 100 });
  return { host, kit };
}

test('a route refuses wrong methods, content types, oversized, malformed, and non-object bodies before the handler', async () => {
  const { host, kit } = setup();
  let handled = 0;
  kit.route('/demo', { GET: () => ({ ok: true }), POST: () => { handled += 1; return { ok: true }; } });
  const wrongMethod = await host.call('DELETE', '/demo');
  assert.equal(wrongMethod.statusCode, 405);
  assert.equal(wrongMethod.headers.allow, 'GET, POST');
  assert.equal((await host.call('constructor', '/demo')).statusCode, 405);
  assert.equal((await host.call('POST', '/demo', '{}', { 'content-type': 'text/plain' })).statusCode, 415);
  assert.equal((await host.call('POST', '/demo', JSON.stringify('é'.repeat(60)))).json().error.code, 'payload_too_large');
  for (const body of ['', '{', '[1]', 'null', '"x"']) assert.equal((await host.call('POST', '/demo', body)).statusCode, 400, body);
  assert.equal(handled, 0);
  assert.equal((await host.call('POST', '/demo', {}, { 'content-type': 'application/json; charset=utf-8' })).statusCode, 200);
  assert.equal(handled, 1);
});

test('known failures keep their code; unexpected ones are logged on the Host and hidden from the browser', async () => {
  const { host, kit } = setup();
  let failure;
  kit.route('/demo', { GET: () => { throw failure; } });
  failure = new DemoError('gone', 'It left.');
  assert.deepEqual([(await host.call('GET', '/demo')).statusCode, (await host.call('GET', '/demo')).json().error], [410, { code: 'gone', message: 'It left.' }]);
  failure = new DemoError('other', 'Nope.');
  assert.equal((await host.call('GET', '/demo')).statusCode, 400);
  assert.equal(host.warnings.length, 0);
  failure = new Error('secret path /root/.env');
  const res = await host.call('GET', '/demo');
  assert.equal(res.statusCode, 500);
  assert.doesNotMatch(res.body, /secret/);
  assert.match(String(host.warnings[0]), /secret path/);
});

test('a harness older than 0.2.2 can still reject a request', async () => {
  const { host, kit } = setup({ rejection: ({ headers }) => (headers.authorization === 'bad' ? 401 : undefined) });
  kit.route('/demo', { GET: () => ({ ok: true }) });
  assert.equal((await host.call('GET', '/demo', undefined, { authorization: 'bad' })).statusCode, 401);
  assert.equal((await host.call('GET', '/demo')).statusCode, 200);
});

test('one unreadable credential does not hide the others, and other scopes stay out', async () => {
  const { host } = setup();
  const grant = (token) => ({ kind: 'grant', payload: { v: 1, token } });
  host.records.set('demo/a', grant('1')).set('demo/broken', grant('2')).set('demo/old', { kind: 'grant', payload: { v: 0 } }).set('other/b', grant('3')).set('demo/../x', grant('4'));
  const read = host.ctx.credentials.readRecord;
  host.ctx.credentials.readRecord = async (key) => { if (key === 'demo/broken') throw new Error('locked'); return read(key); };
  assert.deepEqual(await readGrants(host.ctx.credentials, 'demo', (payload) => payload && { token: payload.token }), [{ token: '1', id: 'a' }]);
});

test('a token never crosses scheme, host, or port', () => {
  assert.equal(sameOrigin('https://a.dev/x', 'https://a.dev/y'), true);
  for (const other of ['http://a.dev', 'https://b.dev', 'https://a.dev:8443', 'nope']) assert.equal(sameOrigin('https://a.dev', other), false, other);
});

test('outbound failures get a stable code, and the deadline covers a stalled body', async () => {
  const request = (fetchImpl, { signal, consume = (response) => response.text() } = {}) => fetchWithDeadline(
    'https://a.dev', {}, { ErrorClass: DemoError, timeoutMs: 40, signal, fetchImpl }, consume);
  const refused = async () => { throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED' } }); };
  await assert.rejects(request(refused), { code: 'network', reason: 'refused' });
  const stalled = async (_url, { signal }) => new Response(new ReadableStream({
    start(controller) { signal.addEventListener('abort', () => controller.error(signal.reason)); },
  }));
  await assert.rejects(request(stalled), { code: 'timeout' });
  const cancel = new AbortController();
  const pending = request(stalled, { signal: cancel.signal });
  cancel.abort();
  await assert.rejects(pending, { code: 'aborted' });
  await assert.rejects(request(async () => new Response('x'), { signal: AbortSignal.abort() }), { code: 'aborted' });
  await assert.rejects(request(async () => new Response('x'), { consume: () => { throw new DemoError('empty', 'x'); } }), { code: 'empty' });
});

test('an https address that answers plain http says so, so the user can switch to http://', async () => {
  for (const code of ['ERR_SSL_WRONG_VERSION_NUMBER', 'ERR_SSL_PACKET_LENGTH_TOO_LONG', 'EPROTO']) {
    const plainHttp = async () => { throw Object.assign(new TypeError('fetch failed'), { cause: { code } }); };
    await assert.rejects(
      fetchWithDeadline('https://a.dev', {}, { ErrorClass: DemoError, timeoutMs: 40, fetchImpl: plainHttp }, (r) => r.text()),
      { code: 'network', reason: 'tls' }, code);
  }
});

/** `content` undefined leaves the folder without a state file. */
function stateFile(content) {
  const folder = mkdtempSync(join(tmpdir(), 'state-file-'));
  const file = join(folder, 'items.json');
  if (content !== undefined) writeFileSync(file, content);
  const warnings = [];
  const open = () => openStateFile(file, {
    plugin: 'demo',
    parse: ({ items }) => { if (!Array.isArray(items)) throw new Error('unknown format'); return items; },
    logger: { warn: (...args) => warnings.push(args) },
  });
  return { folder, file, open, warnings };
}

test('a state file that is missing or fine opens with no notice', () => {
  for (const [content, value] of [[undefined, undefined], ['{"items":[1]}', [1]]]) {
    const { file, open, warnings } = stateFile(content);
    const state = open();
    assert.deepEqual([state.value, state.unreadable, warnings], [value, null, []]);
    state.write({ items: [2] });
    assert.deepEqual(open().value, [2]);
    assert.equal(state.unreadable, null, file);
  }
});

test('a damaged state file is only moved when something is saved, and the notice lasts until it is deleted', () => {
  for (const damaged of ['{"items":[1],}', '{"other":1}', 'null', '']) {
    const { folder, file, open, warnings } = stateFile(damaged);
    const state = open();
    assert.equal(state.value, undefined);
    assert.equal(warnings.length, 1);
    assert.deepEqual(state.unreadable, { file, original: 'items.json' });
    assert.equal(readFileSync(file, 'utf8'), damaged);

    state.write({ items: [2] });
    state.write({ items: [3] });
    const copy = state.unreadable.file;
    assert.equal(readFileSync(copy, 'utf8'), damaged);
    assert.equal(readdirSync(folder).length, 2, 'only the first save moves a file');
    const later = open();
    assert.deepEqual([later.value, later.unreadable.file], [[3], copy]);
    rmSync(copy);
    assert.equal(later.unreadable, null);
  }
});

test('a damaged state file comes back when the save that replaced it fails', () => {
  const { file, open } = stateFile('{');
  const state = open();
  assert.throws(() => state.write({ items: 1n }), TypeError);
  assert.equal(readFileSync(file, 'utf8'), '{');
  assert.equal(state.unreadable.file, file);
});

test('deleting the damaged state file while the harness runs does not block the next save', () => {
  const { file, open } = stateFile('{');
  const state = open();
  rmSync(file);
  assert.equal(state.unreadable, null);
  state.write({ items: [1] });
  assert.deepEqual([open().value, state.unreadable], [[1], null]);
});
