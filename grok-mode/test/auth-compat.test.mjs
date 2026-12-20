import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { apply } from '../index.js';

// DeepSeek Harness 0.2.2+ removed connection.requestRejection and admits routes
// through the WebServer's `auth` policy. Calling the removed method made every
// panel request fail with HTTP 400 inside a real harness.
test('routes require authentication through the WebServer and work without requestRejection', async () => {
  const routes = new Map();
  const ctx = {
    connection: {},
    credentials: {
      async listRecords() { return []; },
      async readRecord() { return undefined; },
      async modifyRecord() { return undefined; },
      async deleteRecord() {},
    },
    webServer: { register(route) { routes.set(route.path, route); return () => routes.delete(route.path); } },
    tools: { register() { return () => {}; } },
    systemPrompt: { section() { return () => {}; }, context() { return () => {}; } },
    effect(cb) { cb(); },
    plugin() {},
    on() { return () => {}; },
  };
  apply(ctx, { stateFile: join(mkdtempSync(join(tmpdir(), 'auth-compat-')), 'state.json') });
  assert.ok(routes.size > 0);
  for (const route of routes.values()) assert.equal(route.auth, 'required', route.path);

  const req = { method: 'GET', url: '/api/grok-mode/state', headers: {} };
  req[Symbol.asyncIterator] = async function* () {};
  const res = {
    statusCode: 200, headers: {}, body: '',
    setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
    end(b) { this.body = b === undefined ? '' : String(b); },
  };
  await routes.get('/api/grok-mode/state').handler(req, res);
  assert.equal(res.statusCode, 200, res.body);
});
