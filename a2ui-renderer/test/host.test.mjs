import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { apply } from '../index.js';
import { createHost, makeReq, makeRes } from '../../test/support/host.mjs';

test('a2ui-renderer host routes and agent tools round-trip surfaces and actions', async () => {
  const { ctx, routes, tools } = createHost();
  apply(ctx, { stateFile: join(mkdtempSync(join(tmpdir(), 'a2ui-')), 'surfaces.json') });

  assert.ok(tools.has('a2ui_render'));
  assert.ok(tools.has('a2ui_actions'));

  const renderRes = JSON.parse(await tools.get('a2ui_render').execute({
    messages: [
      { version: 'v1.0', createSurface: { surfaceId: 's1', title: 'Test' } },
      { version: 'v1.0', updateComponents: { surfaceId: 's1', components: [{ id: 'root', component: 'Text', text: 'Hello' }] } },
    ],
  }));
  assert.equal(renderRes.ok, true);
  assert.equal(renderRes.applied, 2);
  assert.deepEqual(renderRes.surfaces, [{ surfaceId: 's1', version: 'v1.0', title: 'Test', componentCount: 1 }]);
  assert.deepEqual(renderRes.drawn, ['s1']);

  const getRes = makeRes();
  await routes.get('/api/a2ui/surfaces').handler(makeReq('GET'), getRes);
  assert.equal(getRes.statusCode, 200);
  const parsed = JSON.parse(getRes.body);
  assert.equal(parsed.surfaces.length, 1);
  assert.equal(parsed.surfaces[0].surfaceId, 's1');

  const actRes = makeRes();
  await routes.get('/api/a2ui/actions').handler(
    makeReq('POST', { surfaceId: 's1', name: 'approve', context: { ok: true } }),
    actRes,
  );
  assert.equal(actRes.statusCode, 200);

  const drained = JSON.parse(await tools.get('a2ui_actions').execute({ drain: true }));
  assert.equal(drained.count, 1);
  assert.equal(drained.actions[0].name, 'approve');

  const empty = JSON.parse(await tools.get('a2ui_actions').execute({}));
  assert.equal(empty.count, 0);

  const delRes = makeRes();
  await routes.get('/api/a2ui/surfaces').handler(makeReq('DELETE'), delRes);
  assert.equal(JSON.parse(delRes.body).surfaces.length, 0);
});

test('surfaces come back after a restart, and a broken file only starts empty', async () => {
  const stateFile = join(mkdtempSync(join(tmpdir(), 'a2ui-')), 'surfaces.json');
  const start = () => {
    const host = createHost();
    let stop;
    host.ctx.effect = (callback, label) => { const dispose = callback(); if (label?.endsWith('save surfaces')) stop = dispose; };
    apply(host.ctx, { stateFile });
    return { host, stop: () => stop() };
  };
  const first = start();
  await first.host.call('POST', '/api/a2ui/messages', [
    { createSurface: { surfaceId: 'kept', title: 'Kept', dataModel: { n: 1 } } },
    { updateComponents: { surfaceId: 'kept', rootId: 'top', components: [{ id: 'top', component: 'Text', text: { path: '/n' } }] } },
  ]);
  const before = (await first.host.call('GET', '/api/a2ui/surfaces')).json().surfaces;
  first.stop();
  assert.deepEqual((await start().host.call('GET', '/api/a2ui/surfaces')).json().surfaces, before);
  writeFileSync(stateFile, '{"surfaces":[{"surfaceId":"x","components":[{"id":"a","component":"Script"}]},null');
  const broken = start();
  assert.deepEqual((await broken.host.call('GET', '/api/a2ui/surfaces')).json().surfaces, []);
  assert.equal(broken.host.warnings.length, 1);
});

test('two chats can use the same surface name, also after a restart', async () => {
  const stateFile = join(mkdtempSync(join(tmpdir(), 'a2ui-chats-')), 'surfaces.json');
  const start = () => {
    const env = createHost();
    const stops = [];
    env.ctx.effect = (callback) => { stops.push(callback()); };
    apply(env.ctx, { stateFile });
    const draw = async (chat, messages) => JSON.parse(await env.tools.get('a2ui_render').execute({ messages }, { agent: { session: { id: chat } } }));
    const texts = async () => Object.fromEntries((await env.call('GET', '/api/a2ui/surfaces')).json().surfaces.map(({ surfaceId, title, components }) => [surfaceId, `${title}: ${components[0]?.text}`]));
    return { draw, texts, stop: () => stops.forEach((stop) => stop?.()) };
  };
  const board = (text) => [{ createSurface: { surfaceId: 'dashboard' } }, { updateComponents: { surfaceId: 'dashboard', components: [{ id: 'root', component: 'Text', text }] } }];
  const first = start();
  assert.deepEqual((await first.draw('A', board('sales'))).drawn, ['dashboard']);
  assert.deepEqual((await first.draw('B', board('servers'))).drawn, ['dashboard-2']);
  assert.deepEqual(await first.texts(), { dashboard: 'dashboard: sales', 'dashboard-2': 'dashboard: servers' });
  first.stop();

  const second = start();
  assert.deepEqual((await second.draw('B', board('servers, again'))).drawn, ['dashboard-2'], 'chat B keeps its own');
  assert.deepEqual((await second.draw('A', board('sales, again'))).drawn, ['dashboard']);
  await second.draw('C', [{ deleteSurface: { surfaceId: 'dashboard' } }]);
  assert.deepEqual(await second.texts(), { dashboard: 'dashboard: sales, again', 'dashboard-2': 'dashboard: servers, again' });
  second.stop();
});
