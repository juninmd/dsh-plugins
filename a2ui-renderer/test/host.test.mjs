import test from 'node:test';
import assert from 'node:assert/strict';
import { apply } from '../index.js';
import { createHost, makeReq, makeRes } from '../../test/support/host.mjs';

test('a2ui-renderer host routes and agent tools round-trip surfaces and actions', async () => {
  const { ctx, routes, tools } = createHost();
  apply(ctx);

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
