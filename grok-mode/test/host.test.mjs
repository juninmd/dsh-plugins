import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CONTEXT_NAME, INSTRUCTIONS_SECTION_NAME, SECTION_NAME, STATE_PATH, apply, memoryContextText } from '../index.js';

function createContext() {
  const routes = new Map();
  const tools = new Map();
  const sections = new Map();
  const contexts = new Map();
  const commands = new Map();
  const ctx = {
    connection: { requestRejection: ({ headers }) => (headers.authorization === 'bad' ? 401 : undefined) },
    webServer: { register(route) { routes.set(route.path, route); return () => routes.delete(route.path); } },
    tools: { register(def) { tools.set(def.name, def); return () => tools.delete(def.name); } },
    systemPrompt: {
      section(def) { sections.set(def.name, def); return () => sections.delete(def.name); },
      context(def) { contexts.set(def.name, def); return () => contexts.delete(def.name); },
    },
    effect(cb) { cb(); },
    plugin(def) {
      def.apply({ commands: { register(cmd) { commands.set(cmd.name, cmd); return () => commands.delete(cmd.name); } } });
    },
  };
  return { ctx, routes, tools, sections, contexts, commands };
}

function makeReq(method, body, headers = {}) {
  const req = { method, url: STATE_PATH, headers: { 'content-type': 'application/json', ...headers } };
  req[Symbol.asyncIterator] = async function* () {
    if (body !== undefined) yield Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
  };
  return req;
}

function makeRes() {
  return {
    statusCode: 200, headers: {}, body: '',
    setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
    end(b) { this.body = b === undefined ? '' : String(b); },
    json() { return JSON.parse(this.body); },
  };
}

function setup() {
  const env = createContext();
  apply(env.ctx, { stateFile: join(mkdtempSync(join(tmpdir(), 'grok-host-')), 'state.json') });
  return env;
}

test('registers prompt section, memory context, tools, commands, and route', () => {
  const { routes, tools, sections, contexts, commands } = setup();
  assert.ok(routes.has(STATE_PATH));
  assert.deepEqual([...tools.keys()].sort(), ['grok_mode', 'memory_forget', 'memory_remember', 'memory_search', 'memory_update']);
  assert.deepEqual([...commands.keys()].sort(), ['forget', 'grok', 'memories', 'private', 'remember', 'style']);
  const section = sections.get(SECTION_NAME);
  assert.equal(section.interpolate, false);
  assert.ok(section.order > 10000 && section.order < 10200);
  assert.match(section.text({}), /Grok mode/);
  assert.equal(contexts.get(CONTEXT_NAME).text({}), '');
});

test('agent tools switch modes and manage memories end to end', async () => {
  const { tools, sections, contexts } = setup();
  const mode = JSON.parse(await tools.get('grok_mode').execute({ mode: 'fun' }));
  assert.equal(mode.mode, 'fun');
  assert.equal(mode.previous, 'grok');
  assert.match(sections.get(SECTION_NAME).text({}), /fun mode is on/);
  const bad = JSON.parse(await tools.get('grok_mode').execute({ mode: 'evil' }));
  assert.equal(bad.ok, false);
  assert.equal(bad.error.code, 'invalid_mode');
  await tools.get('grok_mode').execute({ mode: 'off' });
  assert.equal(sections.get(SECTION_NAME).text({}), '');

  const saved = JSON.parse(await tools.get('memory_remember').execute({ text: 'Prefers answers in Portuguese', tags: ['language'] }));
  assert.equal(saved.ok, true);
  await tools.get('memory_remember').execute({ text: 'Uses TypeScript at work' });
  const context = contexts.get(CONTEXT_NAME).text({});
  assert.match(context, /<grok-mode-memories>/);
  assert.match(context, new RegExp(`\\[${saved.memory.id}\\] Prefers answers in Portuguese \\(language\\)`));

  const found = JSON.parse(await tools.get('memory_search').execute({ query: 'portuguese' }));
  assert.equal(found.count, 1);
  assert.equal(found.total, 2);

  const ambiguous = JSON.parse(await tools.get('memory_forget').execute({ query: 'zzz' }));
  assert.equal(ambiguous.ok, false);
  assert.equal(ambiguous.error.code, 'not_found');
  const forgot = JSON.parse(await tools.get('memory_forget').execute({ query: 'typescript work' }));
  assert.equal(forgot.ok, true);
  assert.equal(forgot.forgotten[0].text, 'Uses TypeScript at work');
  const byId = JSON.parse(await tools.get('memory_forget').execute({ id: saved.memory.id }));
  assert.equal(byId.ok, true);
  assert.equal(contexts.get(CONTEXT_NAME).text({}), '');
  const none = JSON.parse(await tools.get('memory_forget').execute({}));
  assert.equal(none.error.code, 'bad_request');
});

test('slash commands mirror the tools', async () => {
  const { commands } = setup();
  assert.match((await commands.get('grok').handler({ rawInput: '' })).text, /Grok mode: Grok/);
  assert.equal((await commands.get('grok').handler({ rawInput: ' DeepSearch ' })).kind, 'success');
  assert.match((await commands.get('grok').handler({ rawInput: '' })).text, /DeepSearch/);
  assert.equal((await commands.get('grok').handler({ rawInput: 'nope' })).kind, 'error');
  const remembered = await commands.get('remember').handler({ rawInput: ' Has a cat called Byte ' });
  assert.match(remembered.text, /^Remembered \[m_[a-f0-9]{8}\]: Has a cat called Byte$/);
  assert.match((await commands.get('memories').handler({ rawInput: 'cat' })).text, /Byte/);
  assert.equal((await commands.get('remember').handler({ rawInput: '   ' })).kind, 'error');
  assert.match((await commands.get('forget').handler({ rawInput: 'cat byte' })).text, /^Forgot: Has a cat/);
  assert.match((await commands.get('memories').handler({ rawInput: '' })).text, /No memories saved yet/);
});

test('state route reads, mutates, validates, and enforces the connection fence', async () => {
  const { routes } = setup();
  const handler = routes.get(STATE_PATH).handler;
  let res = makeRes();
  await handler(makeReq('GET'), res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.json().mode, 'grok');
  assert.deepEqual(res.json().modes, ['grok', 'fun', 'deepsearch', 'deepersearch', 'off']);
  assert.deepEqual(res.json().styles, ['default', 'concise', 'formal', 'socratic']);

  res = makeRes();
  await handler(makeReq('POST', { action: 'remember', text: 'Likes dark mode' }), res);
  assert.equal(res.statusCode, 200);
  const id = res.json().memories[0].id;

  res = makeRes();
  await handler(makeReq('POST', { action: 'set-mode', mode: 'deepsearch' }), res);
  assert.equal(res.json().mode, 'deepsearch');

  res = makeRes();
  await handler(makeReq('POST', { action: 'set-mode', mode: 'nope' }), res);
  assert.equal(res.statusCode, 400);

  res = makeRes();
  await handler(makeReq('POST', { action: 'forget', id: 'm_00000000' }), res);
  assert.equal(res.statusCode, 404);

  res = makeRes();
  await handler(makeReq('POST', { action: 'forget', id }), res);
  assert.equal(res.json().memories.length, 0);

  res = makeRes();
  await handler(makeReq('POST', '[1]'), res);
  assert.equal(res.statusCode, 400);

  res = makeRes();
  await handler(makeReq('POST', 'x'.repeat(20000)), res);
  assert.equal(res.statusCode, 413);

  res = makeRes();
  await handler(makeReq('POST', { action: 'clear-memories' }, { 'content-type': 'text/plain' }), res);
  assert.equal(res.statusCode, 415);

  res = makeRes();
  await handler(makeReq('DELETE'), res);
  assert.equal(res.statusCode, 405);

  res = makeRes();
  await handler(makeReq('GET', undefined, { authorization: 'bad' }), res);
  assert.equal(res.statusCode, 401);
});

test('memory context is bounded', () => {
  const memories = Array.from({ length: 60 }, (_, i) => ({
    id: `m_${String(i).padStart(8, '0')}`, text: `memory ${i} ${'x'.repeat(100)}`, tags: [], updatedAt: new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString(),
  }));
  const text = memoryContextText(memories);
  assert.ok(text.length < 4600);
  assert.match(text, /older memories not shown/);
  assert.match(text, /memory 59 /);
  assert.doesNotMatch(text, /memory 0 /);
});

test('style, private mode, custom instructions, and memory edits', async () => {
  const { tools, sections, contexts, commands, routes } = setup();
  const handler = routes.get(STATE_PATH).handler;
  const post = async (body) => { const res = makeRes(); await handler(makeReq('POST', body), res); return res; };

  const saved = JSON.parse(await tools.get('memory_remember').execute({ text: 'Lives in Recife' }));
  const edited = JSON.parse(await tools.get('memory_update').execute({ id: saved.memory.id, text: 'Lives in Recife, Brazil', tags: ['home'] }));
  assert.equal(edited.memory.text, 'Lives in Recife, Brazil');
  assert.deepEqual(edited.memory.tags, ['home']);
  assert.equal(JSON.parse(await tools.get('memory_update').execute({ id: 'm_00000000', text: 'x' })).error.code, 'not_found');

  assert.equal((await commands.get('style').handler({ rawInput: 'socratic' })).kind, 'success');
  assert.match(sections.get(SECTION_NAME).text({}), /Socratic/);
  assert.equal((await commands.get('style').handler({ rawInput: 'loud' })).kind, 'error');
  const viaTool = JSON.parse(await tools.get('grok_mode').execute({ mode: 'deepersearch', style: 'formal' }));
  assert.equal(viaTool.style, 'formal');
  assert.match(sections.get(SECTION_NAME).text({}), /DeeperSearch[\s\S]*8 to 15 searches[\s\S]*formal/);

  assert.match(contexts.get(CONTEXT_NAME).text({}), /Recife/);
  assert.match((await commands.get('private').handler({ rawInput: 'on' })).text, /Private mode on/);
  assert.equal(contexts.get(CONTEXT_NAME).text({}), '');
  assert.match(sections.get(SECTION_NAME).text({}), /Private mode is on/);
  assert.equal(JSON.parse(await tools.get('memory_remember').execute({ text: 'secret plan' })).error.code, 'private_mode');
  assert.equal(JSON.parse(await tools.get('memory_search').execute({})).error.code, 'private_mode');
  assert.equal((await post({ action: 'remember', text: 'nope' })).statusCode, 409);
  assert.match((await commands.get('grok').handler({ rawInput: 'status' })).text, /private: on/);
  await commands.get('private').handler({ rawInput: '' });
  assert.match(contexts.get(CONTEXT_NAME).text({}), /Recife/);

  assert.equal(sections.get(INSTRUCTIONS_SECTION_NAME).text({}), '');
  let res = await post({ action: 'set-instructions', about: 'Senior TypeScript dev in Recife', respond: 'Answer in Portuguese, code in English' });
  assert.equal(res.json().instructions.respond, 'Answer in Portuguese, code in English');
  const custom = sections.get(INSTRUCTIONS_SECTION_NAME).text({});
  assert.match(custom, /know about them\nSenior TypeScript dev/);
  assert.match(custom, /how the user wants you to respond\nAnswer in Portuguese/i);
  assert.equal((await post({ action: 'set-instructions', about: 'x'.repeat(4001) })).statusCode, 400);
  assert.equal((await post({ action: 'set-style', style: 'concise' })).json().style, 'concise');
  assert.doesNotMatch(sections.get(SECTION_NAME).text({}), /↳/);
  assert.equal((await post({ action: 'set-private', value: 'yes' })).statusCode, 400);
  res = await post({ action: 'update-memory', id: saved.memory.id, text: 'Lives in Olinda' });
  assert.equal(res.json().memories[0].text, 'Lives in Olinda');
});
