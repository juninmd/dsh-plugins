import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CLIENT, createFakeGoogle } from '../../homolog/fake-google.mjs';
import { createHost } from '../../test/support/host.mjs';
import { MAX_MESSAGES, createChat, parseAnswer } from '../chat.js';
import { DEFAULT_TIMES, createDigests, lastSlot, nextSlot } from '../digests.js';
import { DigestError } from '../errors.js';
import { createGoogleAuth } from '../google-auth.js';
import { apply } from '../index.js';
import { chatLink, mediaOf } from '../media.js';
import { chatLog, parseSummary, safeMarkdown } from '../summary.js';

const API = '/api/google-chat-digest/state';
const newFile = () => join(mkdtempSync(join(tmpdir(), 'gcd-')), 'digests.json');
const answerOf = (topics) => JSON.stringify({ headline: 'Resumo', topics });

/** A model that records its requests and answers `reply`. */
function createModel(reply = answerOf([{ emoji: '🚀', title: 'Deploy', summary: 'Adiado', messages: [1] }])) {
  const model = { requests: [], reply, finish: { kind: 'stop' } };
  model.llm = {
    async prepareCall(config) {
      return {
        config,
        async* stream(options) {
          model.requests.push(options);
          yield { type: 'reasoning-delta', text: 'thinking {' };
          yield { type: 'text-delta', text: model.reply };
          yield { type: 'finish', reason: model.finish };
        },
      };
    },
  };
  return model;
}

async function setup(t, { google = createFakeGoogle(), model = createModel(), file = newFile() } = {}) {
  const host = createHost({ llm: model.llm });
  const cleanups = [];
  host.ctx.effect = (callback) => { cleanups.push(callback()); };
  apply(host.ctx, { stateFile: file, ...await google.listen() });
  t.after(() => { cleanups.forEach((cleanup) => cleanup?.()); google.close(); });
  const post = async (body) => (await host.call('POST', API, body, { 'x-dsh-locale': 'pt-BR' })).json();
  const get = async () => (await host.call('GET', API, undefined, { 'x-dsh-locale': 'pt-BR' })).json();
  /** Wait for the digest in progress. */
  const settled = async () => {
    for (let i = 0; i < 200; i += 1) {
      const state = await get();
      if (!state.running) return state;
      await new Promise((resolve) => { setTimeout(resolve, 10); });
    }
    throw new Error('still running');
  };
  const signIn = async () => {
    const { account } = await post({ action: 'connect', ...CLIENT });
    return fetch(account.signInUrl);
  };
  const digest = async (id) => (await host.call('GET', `/api/google-chat-digest/digest?id=${id}`)).json().digest;
  return { host, google, model, file, post, get, settled, signIn, digest };
}

test('signing in makes the first digest from every conversation, without exposing the credentials', async (t) => {
  const { host, model, google, get, signIn, settled, digest, file } = await setup(t);
  await get(); // the panel asked first, in Portuguese
  const page = await signIn();
  assert.match(await page.text(), /O Google Chat está conectado/);
  const state = await settled();
  assert.equal(state.error, null);
  assert.equal(state.account.state, 'connected');
  assert.equal(state.account.signInUrl, null);
  assert.equal(state.unread, true);

  const { messageCount, topics } = await digest(state.digests[0].id);
  assert.equal(messageCount, 8, 'every page was read');
  assert.equal(topics[0].title, 'Deploy');
  const [request] = model.requests;
  assert.equal(request.tools, undefined, 'the model has nothing to act with');
  assert.match(request.system, /Brazilian Portuguese/);
  const log = request.messages[0].content[0].text;
  assert.match(log, /\[1\] \S+ \| Pagamentos \| Bruno: A fila/);
  assert.match(log, /\| direct: Bruno \| Bruno: Consegue aprovar/);
  assert.match(log, /\(files: grafico-fila\.png\)/);
  assert.ok(google.calls.every(({ name }) => name.startsWith('search_')), 'only reads');

  const visible = JSON.stringify(state) + readFileSync(file, 'utf8') + JSON.stringify(host.warnings);
  for (const secret of [CLIENT.clientSecret, ...google.tokens, ...google.grants]) assert.ok(!visible.includes(secret));
  if (process.platform !== 'win32') assert.equal(statSync(file).mode & 0o777, 0o600);
});

test('the next digest starts where the last one ended, and a quiet period makes none', async (t) => {
  const { google, model, post, signIn, settled } = await setup(t);
  await signIn();
  const first = await settled();
  await post({ action: 'run' });
  const second = await settled();
  assert.equal(second.digests.length, 1);
  assert.ok(second.coveredUntil > first.coveredUntil);
  assert.equal(model.requests.length, 1, 'no model request without messages');
  const searches = google.calls.filter(({ name }) => name === 'search_messages').map((call) => call.arguments.searchParameters);
  assert.equal(searches.at(-1).startTime, searches[0].endTime);
});

test('an expired or refused token is renewed once, and a revoked access asks for a new sign-in', async (t) => {
  const { google, post, signIn, settled } = await setup(t);
  await signIn();
  await settled();
  google.tokens.clear();
  await post({ action: 'run' });
  assert.equal((await settled()).error, null);
  google.tokens.clear();
  google.grants.clear();
  await post({ action: 'run' });
  const state = await settled();
  assert.equal(state.error.code, 'signin_expired');
  assert.equal(state.account.state, 'expired');
  // The saved client is reused, so only Google's page is needed.
  const again = await post({ action: 'connect', clientId: '', clientSecret: '' });
  await fetch(again.account.signInUrl);
  assert.equal((await settled()).account.state, 'connected');
});

test('sign-in refusals are explained and save nothing', async (t) => {
  const { host, google, get, post, signIn } = await setup(t);
  assert.equal((await post({ action: 'connect', clientId: 'abc', clientSecret: 'x' })).error.code, 'invalid_client_id');
  assert.equal((await post({ action: 'connect', clientId: CLIENT.clientId })).error.code, 'missing_secret');
  google.deny = true;
  await signIn();
  assert.equal((await get()).account.error.code, 'signin_denied');
  google.deny = false;
  google.scopes = 'https://www.googleapis.com/auth/chat.spaces.readonly';
  await signIn();
  assert.equal((await get()).account.error.code, 'missing_scope');
  const { account } = await post({ action: 'connect', ...CLIENT, clientSecret: 'wrong' });
  await fetch(account.signInUrl);
  assert.equal((await get()).account.error.code, 'client_refused');
  assert.equal(host.records.size, 0);
  assert.equal((await post({ action: 'run' })).error.code, 'signed_out');
});

test('the callback only accepts its own sign-in, and its address can be pasted by hand', async (t) => {
  const { get, post, settled } = await setup(t);
  const { account } = await post({ action: 'connect', ...CLIENT });
  const redirect = new URL(account.signInUrl).searchParams.get('redirect_uri');
  assert.equal((await fetch(`${redirect}?state=forged&code=1`)).status, 404);
  assert.equal((await post({ action: 'finish', address: `${redirect}?state=forged&code=1` })).error.code, 'signin_address');
  assert.equal((await get()).account.signInUrl, account.signInUrl, 'a forged answer does not end the sign-in');
  assert.equal((await post({ action: 'cancel' })).account.signInUrl, null);
  const { account: { signInUrl } } = await post({ action: 'connect', ...CLIENT });
  const { headers } = await fetch(signInUrl, { redirect: 'manual' });
  await post({ action: 'finish', address: headers.get('location') });
  assert.equal((await settled()).account.state, 'connected');
  await assert.rejects(fetch(redirect), 'the callback server is closed');
});

test('disconnecting revokes the access and keeps the digests', async (t) => {
  const { host, google, post, signIn, settled } = await setup(t);
  await signIn();
  await settled();
  const state = await post({ action: 'disconnect' });
  assert.equal(state.account.state, 'signed_out');
  assert.equal(state.digests.length, 1);
  assert.equal(google.grants.size, 0);
  assert.equal(host.records.size, 0);
});

test('disconnecting cancels the digest in progress, and the next account is read from the start', async (t) => {
  const { google, model, post, signIn, settled } = await setup(t);
  await signIn();
  await settled();
  const { prepareCall } = model.llm;
  let started;
  const summarizing = new Promise((resolve) => { started = resolve; });
  model.llm.prepareCall = async (config, signal) => {
    started();
    await new Promise((resolve, reject) => { signal.addEventListener('abort', () => reject(signal.reason)); });
  };
  google.messages = [...google.messages, [-0.001, 'WEB', 'Ana', 'nova']];
  await new Promise((resolve) => { setTimeout(resolve, 80); });
  await post({ action: 'run' });
  await summarizing;
  const off = await post({ action: 'disconnect' });
  assert.deepEqual([off.running, off.error, off.coveredUntil, off.digests.length], [false, null, null, 1]);
  model.llm.prepareCall = prepareCall;
  await signIn();
  assert.equal((await settled()).digests.length, 2);
});

test('a renewal that ends after another sign-in does not touch the new account', async (t) => {
  for (const answer of [Response.json({ access_token: 'old', expires_in: 3600 }), Response.json({ error: 'invalid_grant' }, { status: 400 })]) {
    const google = createFakeGoogle();
    const { google: endpoints } = await google.listen();
    t.after(() => google.close());
    const auth = createGoogleAuth({ credentials: createHost().ctx.credentials, endpoints });
    const signIn = async () => { await auth.begin(CLIENT); await fetch((await auth.status()).signInUrl); };
    await signIn();
    const realFetch = globalThis.fetch;
    let release;
    globalThis.fetch = () => new Promise((resolve) => { release = () => resolve(answer); });
    const late = assert.rejects(auth.accessToken({ renew: true }), { code: 'aborted' });
    while (!release) await new Promise((resolve) => { setImmediate(resolve); });
    globalThis.fetch = realFetch;
    await auth.signOut();
    await signIn();
    release();
    await late;
    assert.equal((await auth.status()).state, 'connected');
    assert.match(await auth.accessToken(), /^access-/);
  }
});

test('an empty page does not end the reading, and a server that never ends is an error', async () => {
  const pages = [{ nextPageToken: 'a' }, { messages: [{ messageId: 'spaces/S/messages/T.M', createTime: '2026-12-24T09:00:00Z', plaintextBody: 'oi' }] }];
  const answer = (next) => { globalThis.fetch = async (_url, { body }) => Response.json({ result: { structuredContent: JSON.parse(body).params.name === 'search_messages' ? next() : {} } }); };
  const realFetch = globalThis.fetch;
  try {
    const chat = createChat({ auth: { accessToken: async () => 'x' } });
    answer(() => pages.shift());
    assert.equal((await chat.collect({})).messages.length, 1);
    answer(() => ({ nextPageToken: 'same' }));
    await assert.rejects(chat.collect({}), { code: 'invalid_response' });
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('a refusal by Google Chat or the model is reported and does not skip the messages', async (t) => {
  const { google, model, post, signIn, settled, digest } = await setup(t);
  google.chatStatus = 403;
  await signIn();
  const refused = await settled();
  assert.equal(refused.error.code, 'chat_forbidden');
  assert.match(refused.error.message, /disabled/);
  google.chatStatus = 200;
  model.finish = { kind: 'error', failure: { message: 'no credit' } };
  await post({ action: 'run' });
  assert.deepEqual((await settled()).error, { code: 'model_failed', message: 'no credit' });
  model.finish = { kind: 'stop' };
  await post({ action: 'run' });
  const state = await settled();
  assert.equal(state.error, null);
  assert.equal((await digest(state.digests[0].id)).messageCount, 8);
});

test('a busy period stops at the limit and says that messages were left out', async (t) => {
  const google = createFakeGoogle({ pageSize: 100, messages: Array.from({ length: MAX_MESSAGES + 150 }, (_, i) => [1 + i / 60, 'WEB', 'Ana', `m${i}`]) });
  const { signIn, settled, digest } = await setup(t, { google });
  await signIn();
  const { messageCount, incomplete } = await digest((await settled()).digests[0].id);
  assert.equal(messageCount, MAX_MESSAGES);
  assert.equal(incomplete, true);
});

/** The routine alone, with a clock the test moves. */
function routine({ collect = async () => ({ messages: [], truncated: false }), connected = true } = {}) {
  const clock = { now: new Date(2026, 11, 24, 8, 0).getTime() };
  const runs = [];
  const digests = createDigests({
    file: newFile(),
    now: () => clock.now,
    isConnected: async () => connected,
    summarize: async () => { throw new Error('no messages'); },
    chat: { collect: async (period) => { runs.push(new Date(clock.now).toTimeString().slice(0, 5)); return collect(period); } },
  });
  const tickAt = async (hours, minutes, day = 24) => { clock.now = new Date(2026, 11, day, hours, minutes).getTime(); await digests.tick(); };
  return { digests, runs, tickAt };
}

test('the routine runs once at each of the three times, and once for the ones missed while off', async () => {
  const { runs, tickAt } = routine();
  await tickAt(8, 0); // catches up with yesterday's 18:00
  await tickAt(8, 59);
  await tickAt(9, 0);
  await tickAt(9, 1);
  await tickAt(13, 0);
  await tickAt(18, 0);
  await tickAt(23, 0);
  await tickAt(20, 0, 26); // off for two days
  await tickAt(20, 1, 26);
  assert.deepEqual(runs, ['08:00', '09:00', '13:00', '18:00', '20:00']);
});

test('a failed run is tried three times, ten minutes apart, unless the user has to act', async () => {
  const flaky = routine({ collect: async () => { throw new DigestError('network', 'offline'); } });
  for (const minute of [0, 5, 10, 20, 30, 40]) await flaky.tickAt(9, minute);
  assert.deepEqual(flaky.runs, ['09:00', '09:10', '09:20']);
  await flaky.tickAt(13, 0);
  assert.equal(flaky.runs.length, 4, 'the next time starts over');

  const refused = routine({ collect: async () => { throw new DigestError('chat_forbidden', 'disabled'); } });
  for (const minute of [0, 10, 20]) await refused.tickAt(9, minute);
  assert.deepEqual(refused.runs, ['09:00']);

  const signedOut = routine({ connected: false });
  await signedOut.tickAt(9, 0);
  assert.deepEqual(signedOut.runs, []);
});

test('times: three different ones, and the slots cross midnight', () => {
  const { digests } = routine();
  for (const times of [['09:00', '09:00', '18:00'], ['9', '13:00', '18:00'], ['09:00', '18:00'], 'x', ['09:00', '24:00', '18:00']]) {
    assert.throws(() => digests.setTimes(times), { code: 'invalid_times' });
  }
  digests.setTimes(['20:00', '07:30', '12:00']);
  assert.deepEqual(digests.view().times, ['07:30', '12:00', '20:00']);
  const early = new Date(2026, 11, 24, 3, 0).getTime();
  assert.equal(lastSlot(DEFAULT_TIMES, early), new Date(2026, 11, 23, 18, 0).getTime());
  assert.equal(nextSlot(DEFAULT_TIMES, new Date(2026, 11, 24, 18, 0).getTime()), new Date(2026, 11, 25, 9, 0).getTime());
});

const message = (over = {}) => ({ id: 'spaces/S/messages/T.M', space: 'spaces/S', conversation: 'Time', direct: false, sender: 'Ana', at: '2026-12-24T09:00:00Z', text: 'oi', links: [], attachments: [], ...over });

test('the model cannot add pictures or addresses that were not in the messages', () => {
  const allowed = new Set(['https://ok.example/a']);
  const cases = {
    'veja https://ok.example/a.': 'veja <https://ok.example/a>.',
    '[aqui](https://evil.example) e [guia](https://ok.example/a)': 'aqui e [guia](https://ok.example/a)',
    '- [x] `a[0]` **b** & c': '- [x] `a[0]` **b** & c',
    '!![x](https://ok.example/a)': '[x](https://ok.example/a)',
    '[!](u)[x](https://ok.example/a)': '[x](https://ok.example/a)',
  };
  for (const [input, output] of Object.entries(cases)) assert.equal(safeMarkdown(input, allowed), output, input);
  const attacks = [
    '![x](https://evil.example/?q=s)', '!![x](https://evil.example)', '!![x][r]\n\n[r]: https&#58;//evil.example/p', '![x][1]\n\n[1]: HTTPS://evil.example/x.png',
    '!![a\\]](https&#58;//evil.example/p)', '![[x](https://ok.example/a)](https&colon;//evil.example)', '_www.evil.example/a_', '<https://evil.example>', 'https\\://evil.example',
    '[a](//evil.example)', '![a\n](<https&#58;//evil.example>)', 'hthttps://x<ttps://evil.example', '\uE0000\uE001![x](//evil.example)',
  ];
  for (const attack of attacks) {
    const output = safeMarkdown(attack, allowed);
    // Without these sequences CommonMark and GFM have no link, picture, or definition to form.
    assert.doesNotMatch(output.replaceAll('[x](https://ok.example/a)', ''), /\][([:]|https?:\/\/|www\.|&(?!amp;)/i, attack);
    assert.doesNotMatch(output, /!\[[^[\]]*\]\(/, attack);
  }
});

test('a summary keeps valid topics, and an unusable answer is an error', () => {
  const { topics } = parseSummary(`\`\`\`json\n${answerOf([
    { emoji: 'nope', title: 'A', summary: 'x', priority: 'urgent', messages: [1, 1, 99, 'z'], actions: ['fazer', 3] },
    { title: '', summary: 'x' },
    null,
  ])}\n\`\`\``, [message()]);
  assert.equal(topics.length, 1);
  assert.deepEqual([topics[0].emoji, topics[0].priority, topics[0].actions, topics[0].sources.length], ['💬', 'normal', ['fazer'], 1]);
  assert.deepEqual(parseSummary('{"topics": []}', [message()]).topics, [], 'only small talk');
  for (const answer of ['', 'sorry', '{"topics": [{}]}', '{"topics": {}}']) assert.throws(() => parseSummary(answer, [message()]), { code: 'invalid_summary' });
});

test('the log keeps the newest messages, with their numbers, when it does not fit', () => {
  const { text, cut } = chatLog(Array.from({ length: 200 }, (_, i) => message({ text: `${i} ${'x'.repeat(3000)}` })));
  assert.equal(cut, true);
  assert.match(text, /\[200\] [^\n]*: 199 x+$/);
  assert.ok(!text.includes('[1] '));
});

test('media: pictures load by themselves only from known hosts, and uploads open the message', () => {
  const media = mediaOf([message({
    links: ['https://youtu.be/dQw4w9WgXcQ', 'https://tracker.example/pixel.png', 'https://media.giphy.com/a.gif', 'https://docs.google.com/document/d/abcdefghijklmnopqrstuvwxyz/edit'],
    attachments: [{ name: 'a.png', mime: 'image/png', driveId: 'd1' }, { name: 'b.mp4', mime: 'video/mp4', driveId: null }],
  })]);
  assert.deepEqual(media.map(({ kind, thumb }) => [kind, thumb && new URL(thumb).hostname]), [
    ['image', 'drive.google.com'], ['video', null], ['video', 'i.ytimg.com'], ['image', 'media.giphy.com'], ['file', 'drive.google.com'],
  ]);
  assert.equal(media[1].url, 'https://chat.google.com/room/S/T/M');
  assert.equal(chatLink({ id: 'spaces/D/messages/plain', direct: true }), 'https://chat.google.com/dm/D');
});

test('answers are read from JSON and from an event stream', () => {
  assert.equal(parseAnswer('application/json', '{"result":1}').result, 1);
  assert.equal(parseAnswer('text/event-stream', ': hi\n\ndata: {"method":"x"}\n\nevent: message\ndata: {"result":\ndata: 2}\n\n').result, 2);
  assert.throws(() => parseAnswer('text/html', '<p>'), { code: 'invalid_response' });
});

test('pending items gather over the digests, stay marked after a restart, and leave with their digest', async () => {
  const file = newFile();
  const clock = { now: new Date(2026, 11, 24, 9, 0).getTime() };
  let topics;
  const make = () => createDigests({
    file, now: () => clock.now, isConnected: async () => true, summarize: async () => ({ headline: 'h', topics, cut: false }),
    chat: { collect: async () => ({ messages: [message()], truncated: false }) },
  });
  const topic = (title, priority, actions) => ({ emoji: '🚀', title, priority, summary: 's', actions, media: [], sources: [{ conversation: 'Time', direct: false, url: 'https://chat.google.com/room/S' }] });
  const digests = make();
  const run = (list) => { topics = list; clock.now += 60_000; return digests.run(); };
  await run([topic('Fila', 'normal', ['velha']), topic('Deploy', 'high', ['aprovar', 'avisar'])]);
  await run([topic('Bolo', 'normal', ['nova'])]);
  const texts = (items) => items.map(({ text }) => text);
  assert.deepEqual(texts(digests.view().pending), ['aprovar', 'avisar', 'nova', 'velha'], 'what needs attention, then the newest');
  assert.deepEqual([digests.view().pending[0].topic, digests.view().pending[0].sources[0].conversation], ['Deploy', 'Time']);

  const [first, second] = digests.view().pending;
  digests.markDone(first.id, true);
  clock.now += 1000;
  digests.markDone(second.id, true);
  const again = make().view();
  assert.deepEqual([texts(again.pending), texts(again.done)], [['nova', 'velha'], ['avisar', 'aprovar']]);
  digests.markDone(second.id, false);
  assert.deepEqual([texts(digests.view().pending), texts(digests.view().done)], [['avisar', 'nova', 'velha'], ['aprovar']]);
  for (const id of ['x', undefined, '__proto__']) assert.throws(() => digests.markDone(id, true), { code: 'item_gone' });

  await run(Array.from({ length: 13 }, (_topic, n) => topic(`T${n}`, 'high', Array.from({ length: 10 }, (_item, i) => `${n}.${i}`))));
  assert.deepEqual([digests.view().pending.length, digests.view().pendingCount], [100, 133], 'the panel gets the ones to work on');
  for (const { id } of digests.view().pending.slice(0, 25)) digests.markDone(id, true);
  assert.deepEqual([digests.view().done.length, digests.view().doneIds.length], [20, 26]);

  for (let i = 0; i < 28; i += 1) await run([topic('T', 'normal', [])]);
  assert.equal(texts(digests.view().pending).includes('avisar'), false, 'the oldest digest left with its items');
  assert.equal(Object.keys(JSON.parse(readFileSync(file, 'utf8')).done).length, 25);
});

test('a click on the panel marks an item, and a gone one is refused', async (t) => {
  const model = createModel(answerOf([{ emoji: '🚀', title: 'Deploy', summary: 'Adiado', actions: ['**Carla** avisa'], messages: [1] }]));
  const { post, signIn, settled } = await setup(t, { model });
  await signIn();
  const [item] = (await settled()).pending;
  assert.equal(item.text, '**Carla** avisa');
  const marked = await post({ action: 'done', id: item.id, isDone: true });
  assert.deepEqual([marked.pending.length, marked.done[0].id], [0, item.id]);
  assert.equal((await post({ action: 'done', id: 'nope:0:0', isDone: true })).error.code, 'item_gone');
});

test('a damaged file of digests does not stop the plugin, and changing the times keeps it', async (t) => {
  const file = newFile();
  writeFileSync(file, '{"version":1,"digests":[{"id":"old"}');
  const { get, post } = await setup(t, { file });
  const state = await get();
  assert.deepEqual([state.times, state.digests, state.unreadable.original], [DEFAULT_TIMES, [], 'digests.json']);
  await post({ action: 'times', times: ['07:00', '12:00', '19:00'] });
  assert.match(readFileSync((await get()).unreadable.file, 'utf8'), /"old"/);
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')).times, ['07:00', '12:00', '19:00']);
});

test('digests without times or with a broken entry count as damaged', async (t) => {
  for (const [times, digests] of [[undefined, []], [['9h'], []], [DEFAULT_TIMES, [null]], [DEFAULT_TIMES, [{ id: 'a', to: 'b', topics: [{}] }]]]) {
    const file = newFile();
    writeFileSync(file, JSON.stringify({ version: 1, times, digests }));
    const state = await (await setup(t, { file })).get();
    assert.deepEqual([state.times, state.digests, state.unreadable?.original], [DEFAULT_TIMES, [], 'digests.json']);
  }
});
