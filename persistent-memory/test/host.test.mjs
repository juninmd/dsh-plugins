import test from 'node:test';
import assert from 'node:assert/strict';
import { apply } from '../index.js';

function createContext() {
  const routes = new Map();
  const tools = new Map();
  const ctx = {
    connection: { requestRejection: () => undefined },
    webServer: {
      register(route) {
        routes.set(route.path, route);
        return () => routes.delete(route.path);
      },
    },
    tools: {
      register(def) {
        tools.set(def.name, def);
        return () => tools.delete(def.name);
      },
    },
    effect(cb) { cb(); },
  };
  return { ctx, routes, tools };
}

function makeReq(method, url, body) {
  const req = { method, url, headers: { 'content-type': 'application/json' } };
  req[Symbol.asyncIterator] = async function* () {
    if (body !== undefined) yield Buffer.from(JSON.stringify(body));
  };
  return req;
}

function makeRes() {
  return {
    statusCode: 200,
    headers: {},
    body: '',
    setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
    end(b) { this.body = b === undefined ? '' : String(b); },
  };
}

test('persistent-memory host registers all 5 tools and serves state/persona/items/summaries', async () => {
  const { ctx, routes, tools } = createContext();
  apply(ctx, { filePath: null });

  for (const name of ['memory_recall', 'memory_remember', 'memory_forget', 'memory_soul', 'memory_persona', 'memory_summarize']) {
    assert.ok(tools.has(name), `missing tool ${name}`);
  }

  const soulUpdated = JSON.parse(await tools.get('memory_soul').execute({
    identity: 'Fearless builder assistant',
    values: ['clarity', 'honesty'],
  }));
  assert.ok(soulUpdated.markdown.includes('Fearless builder assistant'));

  const soulRouteRes = makeRes();
  await routes.get('/api/memory/soul').handler(
    makeReq('POST', '/api/memory/soul', { voice: 'Crisp and witty' }),
    soulRouteRes,
  );
  assert.equal(soulRouteRes.statusCode, 200);
  assert.equal(JSON.parse(soulRouteRes.body).soul.voice, 'Crisp and witty');

  await tools.get('memory_persona').execute({ name: 'Jarvis', language: 'pt-BR' });
  const saved = JSON.parse(await tools.get('memory_remember').execute({
    content: 'Use direct Portuguese answers',
    category: 'preference',
    pinned: true,
  }));
  assert.equal(saved.ok, true);

  await tools.get('memory_summarize').execute({
    title: 'Sprint 1',
    summary: 'Built A2UI, MCP 2026-07-28, and Persistent Memory.',
  });

  const recalled = JSON.parse(await tools.get('memory_recall').execute({ query: 'Portuguese' }));
  assert.equal(recalled.persona.name, 'Jarvis');
  assert.equal(recalled.soul.voice, 'Crisp and witty');
  assert.equal(recalled.memories.length, 1);
  assert.equal(recalled.summaries.length, 1);

  const soulGetRes = makeRes();
  await routes.get('/api/memory/state').handler(makeReq('GET', '/api/memory/state?format=soul'), soulGetRes);
  assert.equal(soulGetRes.statusCode, 200);
  assert.ok(JSON.parse(soulGetRes.body).markdown.includes('Crisp and witty'));

  const stateRes = makeRes();
  await routes.get('/api/memory/state').handler(makeReq('GET', '/api/memory/state?format=a2ui'), stateRes);
  assert.equal(stateRes.statusCode, 200);
  assert.equal(JSON.parse(stateRes.body).messages[0].createSurface.surfaceId, 'bot-memory-card');
});
