import test from 'node:test';
import assert from 'node:assert/strict';
import { apply } from '../index.js';

function createContext() {
  const routes = new Map();
  const tools = new Map();
  const records = new Map();
  const ctx = {
    credentials: {
      async listRecords() {
        return [...records.entries()].map(([key, rec]) => ({ key, kind: rec.kind }));
      },
      async readRecord(key) { return records.get(key); },
      async modifyRecord(key, mutate) {
        const next = await mutate(records.get(key));
        if (next !== undefined) records.set(key, next);
        return records.get(key);
      },
      async deleteRecord(key) { records.delete(key); },
    },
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
  return { ctx, routes, tools, records };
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

test('persistent-memory host registers all tools, persistent chat, and secure secret cards without leaking values', async () => {
  const { ctx, routes, tools } = createContext();
  apply(ctx, { filePath: null });

  for (const name of [
    'memory_recall', 'memory_remember', 'memory_forget', 'memory_soul', 'memory_persona', 'memory_summarize',
    'bot_chat_history', 'bot_request_secret', 'bot_has_secret',
  ]) {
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

  // Persistent chat + /remember shortcut
  const chatRes = makeRes();
  await routes.get('/api/memory/chat').handler(
    makeReq('POST', '/api/memory/chat', { text: '/remember Likes dark mode' }),
    chatRes,
  );
  assert.equal(chatRes.statusCode, 200);
  assert.equal(JSON.parse(chatRes.body).messages.length, 2);

  // Agent requests a secret card in chat
  const reqSecret = JSON.parse(await tools.get('bot_request_secret').execute({
    key: 'OPENAI_API_KEY',
    label: 'OpenAI Key',
    reason: 'Needed for search plugin',
  }));
  assert.equal(reqSecret.request.status, 'pending');

  // User submits the secret securely through the card
  const saveSecretRes = makeRes();
  await routes.get('/api/memory/secrets').handler(
    makeReq('POST', '/api/memory/secrets', {
      action: 'save',
      key: 'OPENAI_API_KEY',
      label: 'OpenAI Key',
      value: 'sk-super-secret-value',
    }),
    saveSecretRes,
  );
  assert.equal(saveSecretRes.statusCode, 200);
  assert.ok(!saveSecretRes.body.includes('sk-super-secret-value'));
  assert.equal(JSON.parse(saveSecretRes.body).pending.length, 0);

  // Verify bot_has_secret reports existence without revealing plaintext
  const hasSecretRaw = await tools.get('bot_has_secret').execute({ key: 'OPENAI_API_KEY' });
  assert.ok(!hasSecretRaw.includes('sk-super-secret-value'));
  assert.equal(JSON.parse(hasSecretRaw).exists, true);

  // Verify chat history never contains plaintext secret
  const historyRaw = await tools.get('bot_chat_history').execute({});
  assert.ok(!historyRaw.includes('sk-super-secret-value'));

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
