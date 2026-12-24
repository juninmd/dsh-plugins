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
