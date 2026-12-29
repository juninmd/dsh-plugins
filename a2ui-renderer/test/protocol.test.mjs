import test from 'node:test';
import assert from 'node:assert/strict';
import {
  A2UIProtocolError,
  MAX_SURFACES,
  createA2UIStore,
  deletePointer,
  getPointer,
  parseMessages,
  sanitizeUrl,
  setPointer,
} from '../protocol.js';

test('RFC 6901 JSON Pointer get/set/delete and prototype-pollution guard', () => {
  let model = setPointer({}, '/user/name', 'Ana');
  model = setPointer(model, '/items/0', 'first');
  model = setPointer(model, '/a~1b', 'escaped');
  assert.equal(getPointer(model, '/user/name'), 'Ana');
  assert.equal(getPointer(model, '/items/0'), 'first');
  assert.equal(getPointer(model, '/a~1b'), 'escaped');
  model = deletePointer(model, '/user/name');
  assert.equal(getPointer(model, '/user/name'), undefined);
  assert.throws(() => setPointer({}, '/__proto__/polluted', true), A2UIProtocolError);
  assert.throws(() => getPointer({}, '/constructor/prototype'), A2UIProtocolError);
});

test('sanitizeUrl allows http/https/mailto and blocks javascript/data', () => {
  assert.equal(sanitizeUrl('https://example.com/a'), 'https://example.com/a');
  assert.equal(sanitizeUrl('http://localhost:3000'), 'http://localhost:3000/');
  assert.equal(sanitizeUrl('mailto:dev@example.com'), 'mailto:dev@example.com');
  assert.equal(sanitizeUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeUrl('data:text/html,<script>alert(1)</script>'), null);
});

test('parseMessages supports <a2ui-json> tags and JSONL streams', () => {
  const tagged = 'Intro\n<a2ui-json>{"version":"v1.0","deleteSurface":{"surfaceId":"s1"}}</a2ui-json>';
  assert.deepEqual(parseMessages(tagged), [{ version: 'v1.0', deleteSurface: { surfaceId: 's1' } }]);

  const jsonl = [
    '{"version":"v0.9.1","createSurface":{"surfaceId":"s2"}}',
    '{"version":"v0.9.1","deleteSurface":{"surfaceId":"s2"}}',
  ].join('\n');
  assert.equal(parseMessages(jsonl).length, 2);
});

test('A2UI store supports v0.9.1/v1.0 lifecycle, renderer functions, and actions', () => {
  const store = createA2UIStore({ now: () => '2026-12-19T00:00:00.000Z' });
  store.applyBatch([
    {
      version: 'v1.0',
      createSurface: { surfaceId: 'card-1', title: 'Approval', dataModel: { note: 'init' } },
    },
    {
      version: 'v1.0',
      updateComponents: {
        surfaceId: 'card-1',
        rootId: 'root',
        components: [
          { id: 'root', component: 'Card', children: ['btn'] },
          { id: 'btn', component: 'Button', label: 'OK', action: { name: 'confirm' } },
        ],
      },
    },
    {
      version: 'v0.9.1',
      updateDataModel: { surfaceId: 'card-1', path: '/note', value: 'updated' },
    },
  ]);

  const surfaces = store.listSurfaces();
  assert.equal(surfaces.length, 1);
  assert.equal(surfaces[0].dataModel.note, 'updated');
  assert.equal(surfaces[0].components.length, 2);

  const fnRes = store.applyMessage({
    version: 'v1.0',
    callRendererFunction: { callId: 'c1', functionName: 'validateRequired', args: { value: '' } },
  });
  assert.equal(fnRes.response.rendererFunctionResponse.result.valid, false);

  const unknownFn = store.applyMessage({
    version: 'v1.0',
    callRendererFunction: { callId: 'c2', functionName: 'doesNotExist' },
  });
  assert.equal(unknownFn.response.rendererFunctionResponse.error.code, 'unknown_function');

  assert.throws(() => store.applyMessage({
    version: 'v1.0',
    updateComponents: {
      surfaceId: 'card-1',
      components: [{ id: 'bad', component: 'ScriptTag' }],
    },
  }), A2UIProtocolError);

  const action = store.recordAction({
    surfaceId: 'card-1',
    name: 'confirm',
    sourceComponentId: 'btn',
    context: { note: 'edited' },
    dataModel: { note: 'edited' },
  });
  assert.equal(action.name, 'confirm');
  assert.equal(store.listSurfaces()[0].dataModel.note, 'edited');
  assert.equal(store.getActions({ drain: true }).length, 1);
  assert.equal(store.getActions().length, 0);

  store.applyMessage({ version: 'v1.0', deleteSurface: { surfaceId: 'card-1' } });
  assert.equal(store.listSurfaces().length, 0);
});

test('pointer updates copy only the touched path and never mutate the input', () => {
  const model = { rows: [{ id: 1 }, { id: 2 }], form: { name: 'a', tags: ['x'] } };
  const before = structuredClone(model);
  const next = setPointer(model, '/form/name', 'b');
  assert.deepEqual(model, before);
  assert.equal(next.form.name, 'b');
  assert.equal(next.rows, model.rows);
  assert.notEqual(next.form, model.form);
  const nested = setPointer(model, '/rows/0/id', 9);
  assert.equal(nested.rows[0].id, 9);
  assert.equal(model.rows[0].id, 1);
  assert.equal(nested.rows[1], model.rows[1]);
  const appended = setPointer(model, '/rows/-', { id: 3 });
  assert.equal(appended.rows.length, 3);
  assert.equal(model.rows.length, 2);
  const removed = deletePointer(model, '/rows/0');
  assert.deepEqual(removed.rows, [{ id: 2 }]);
  assert.deepEqual(model, before);
  assert.equal(deletePointer(model, '/missing/path'), model);
  assert.throws(() => deletePointer(model, '/constructor'), A2UIProtocolError);
});

test('component limit counts only new ids and summaries skip the data model', () => {
  const store = createA2UIStore();
  const comps = (from, to) => Array.from({ length: to - from }, (_, i) => ({ id: `c${from + i}`, component: 'Text', text: 'x' }));
  store.applyMessage({ createSurface: { surfaceId: 's', dataModel: { big: [1, 2, 3] } } });
  store.applyMessage({ updateComponents: { surfaceId: 's', components: comps(0, 500) } });
  store.applyMessage({ updateComponents: { surfaceId: 's', components: comps(0, 10) } });
  assert.throws(
    () => store.applyMessage({ updateComponents: { surfaceId: 's', components: comps(500, 501) } }),
    (error) => error.code === 'component_limit',
  );
  assert.deepEqual(store.summarize(['s', 's', 'gone']), [{ surfaceId: 's', version: 'v1.0', title: 's', componentCount: 500 }]);
});

test('updateComponents is all-or-nothing: one bad component leaves the surface untouched', () => {
  const store = createA2UIStore();
  store.applyMessage({ createSurface: { surfaceId: 's' } });
  store.applyMessage({ updateComponents: { surfaceId: 's', components: [{ id: 'root', component: 'Text', text: 'v1' }] } });
  assert.throws(() => store.applyMessage({ updateComponents: { surfaceId: 's', components: [
    { id: 'root', component: 'Text', text: 'v2' },
    { id: 'evil', component: 'Script' },
  ] } }), A2UIProtocolError);
  const [surface] = store.listSurfaces();
  assert.equal(surface.components.length, 1);
  assert.equal(surface.components[0].text, 'v1');
  assert.throws(() => store.applyMessage({ updateComponents: { surfaceId: 'ghost', components: 'nope' } }), A2UIProtocolError);
  assert.equal(store.listSurfaces().length, 1, 'a rejected update does not create a surface');
});

test('a data model write cannot grow an array to a huge sparse length', () => {
  assert.throws(() => setPointer({ items: [] }, '/items/100000000', 1), A2UIProtocolError);
  assert.throws(() => setPointer({}, '/items/5000000/name', 'x'), A2UIProtocolError);
  assert.deepEqual(setPointer({ items: ['a'] }, '/items/1', 'b'), { items: ['a', 'b'] });
  assert.deepEqual(setPointer({ items: ['a'] }, '/items/-', 'b'), { items: ['a', 'b'] });
});

test('actions get unique ids and carry the form values the user typed', () => {
  const store = createA2UIStore({ now: () => '2026-12-21T00:00:00.000Z' });
  store.applyMessage({ createSurface: { surfaceId: 's', dataModel: { notes: '' } } });
  const first = store.recordAction({ surfaceId: 's', name: 'approve', dataModel: { notes: 'after 10pm' } });
  store.getActions({ drain: true });
  const second = store.recordAction({ surfaceId: 's', name: 'reject' });
  assert.notEqual(first.id, second.id);
  assert.deepEqual(first.dataModel, { notes: 'after 10pm' });
  assert.deepEqual(second.dataModel, { notes: 'after 10pm' });
});

test('one surface more than the limit replaces the one untouched for longest', () => {
  let clock = 0;
  const store = createA2UIStore({ now: () => String((clock += 1)).padStart(6, '0') });
  for (let i = 0; i < MAX_SURFACES; i += 1) store.applyMessage({ createSurface: { surfaceId: `s${i}` } });
  store.applyMessage({ updateDataModel: { surfaceId: 's0', path: '/a', value: 1 } });
  store.applyMessage({ createSurface: { surfaceId: 'new' } });
  const ids = store.listSurfaces().map(({ surfaceId }) => surfaceId);
  assert.equal(ids.length, MAX_SURFACES);
  assert.ok(ids.includes('s0') && ids.includes('new') && !ids.includes('s1'));
});

test('a batch that fails halfway changes nothing', () => {
  const store = createA2UIStore();
  store.applyBatch([{ createSurface: { surfaceId: 's' } }, { updateComponents: { surfaceId: 's', components: [{ id: 'root', component: 'Text', text: 'kept' }] } }]);
  const before = store.listSurfaces();
  assert.throws(() => store.applyBatch([
    { createSurface: { surfaceId: 'other' } }, { createSurface: { surfaceId: 's' } }, { updateComponents: { surfaceId: 's', components: 'bad' } },
  ]));
  assert.deepEqual(store.listSurfaces(), before);
});

test('one object may hold several messages, a list may hold JSON text, and nothing at all is an error', () => {
  const store = createA2UIStore();
  const both = { createSurface: { surfaceId: 's' }, updateComponents: { surfaceId: 's', components: [{ id: 'root', component: 'Text', text: 'Hi' }] } };
  assert.equal(store.applyBatch(both).length, 2);
  assert.equal(store.applyBatch([JSON.stringify(both)]).length, 2);
  assert.equal(store.listSurfaces()[0].components.length, 1);
  for (const nothing of [[], '', '[]']) assert.throws(() => store.applyBatch(nothing), { code: 'invalid_payload' });
});

test('a root that arrives after its children takes over from the first component', () => {
  const store = createA2UIStore();
  store.applyMessage({ updateComponents: { surfaceId: 's', components: [{ id: 'title', component: 'Text', text: 'Report' }] } });
  assert.equal(store.listSurfaces()[0].rootId, 'title');
  store.applyMessage({ updateComponents: { surfaceId: 's', components: [{ id: 'root', component: 'Column', children: ['title'] }] } });
  assert.equal(store.listSurfaces()[0].rootId, 'root');
});

test('the version may be written as in the specification', () => {
  const store = createA2UIStore();
  store.applyMessage({ version: '1.0', createSurface: { surfaceId: 's' } });
  assert.equal(store.listSurfaces()[0].version, 'v1.0');
  assert.throws(() => store.applyMessage({ version: '2.0', createSurface: { surfaceId: 's' } }), { code: 'unsupported_version' });
});

test('prose, empty items, and empty messages in a list do not cost the ones that are right', () => {
  const create = { createSurface: { surfaceId: 's' } };
  const update = { updateComponents: { surfaceId: 's', components: [{ id: 'root', component: 'Text', text: 'Hi' }] } };
  const drawn = (input) => {
    const store = createA2UIStore();
    store.applyBatch(input);
    return store.listSurfaces()[0].components.length;
  };
  assert.equal(drawn(['Here is the UI', create, null, update]), 1);
  assert.equal(drawn({ ...create, ...update, deleteSurface: {}, updateDataModel: {} }), 1);
  assert.throws(() => drawn([create, '{"updateComponents": {']), { code: 'invalid_json' }, 'a broken message is still an error');
  assert.throws(() => drawn(['only words']), { code: 'invalid_payload' });
});

test('an object that deletes and draws the same surface leaves it drawn', () => {
  const store = createA2UIStore();
  store.applyMessage({ createSurface: { surfaceId: 's', dataModel: { old: 1 } } });
  store.applyBatch({ createSurface: { surfaceId: 's' }, updateComponents: { surfaceId: 's', components: [{ id: 'root', component: 'Text' }] }, deleteSurface: { surfaceId: 's' } });
  assert.deepEqual(store.listSurfaces().map(({ components, dataModel }) => [components.length, dataModel]), [[1, {}]]);
});

test('a chat keeps its renamed surface, and its title, after the other chat deletes the original', () => {
  const store = createA2UIStore();
  const draw = (sessionId, title) => {
    const ids = store.applyBatch([{ createSurface: { surfaceId: 'dashboard', ...(title ? { title } : {}) } }], { sessionId }).map(({ surfaceId }) => surfaceId);
    store.markDrawn(ids, { sessionId, at: 1 });
  };
  const send = (sessionId, message) => store.applyBatch(message, { sessionId });
  draw('A', 'Sales');
  draw('B', 'Servers');
  draw('B');
  assert.deepEqual(store.listSurfaces().map(({ surfaceId, title }) => [surfaceId, title]), [['dashboard', 'Sales'], ['dashboard-2', 'Servers']]);
  send('A', { deleteSurface: { surfaceId: 'dashboard' } });
  send('B', { updateDataModel: { surfaceId: 'dashboard', path: '/up', value: 3 } });
  assert.deepEqual(store.listSurfaces().map(({ surfaceId, dataModel }) => [surfaceId, dataModel]), [['dashboard-2', { up: 3 }]]);
  send('B', { deleteSurface: { surfaceId: 'dashboard' } });
  assert.deepEqual(store.listSurfaces(), []);
});

test('a root that arrives after a restart still takes over', () => {
  const before = createA2UIStore();
  before.applyMessage({ updateComponents: { surfaceId: 's', components: [{ id: 'title', component: 'Text' }] } });
  const after = createA2UIStore();
  after.restore(JSON.parse(JSON.stringify(before.listSurfaces())));
  assert.equal(after.listSurfaces()[0].rootId, 'title');
  after.applyMessage({ updateComponents: { surfaceId: 's', components: [{ id: 'root', component: 'Column', children: ['title'] }] } });
  assert.equal(after.listSurfaces()[0].rootId, 'root');
});

test('updates in the same millisecond still have their own time', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1000 });
  const store = createA2UIStore();
  store.applyMessage({ createSurface: { surfaceId: 's' } });
  const times = [1, 2, 3].map((value) => store.applyMessage({ updateDataModel: { surfaceId: 's', path: '/n', value } }).surface.updatedAt);
  assert.equal(new Set(times).size, 3);
  assert.deepEqual([...times].sort(), times);
});

test('dataModel snapshots stay isolated via copy-on-write without cloning unchanged subtrees', () => {
  const input = { rows: [{ id: 1 }, { id: 2 }], form: { name: 'a' } };
  const store = createA2UIStore();
  const created = store.applyMessage({ createSurface: { surfaceId: 's', dataModel: input } });
  input.form.name = 'mutated-input';
  assert.equal(created.surface.dataModel.form.name, 'a');

  const updated = store.applyMessage({ updateDataModel: { surfaceId: 's', path: '/form/name', value: 'b' } });
  assert.equal(created.surface.dataModel.form.name, 'a');
  assert.equal(updated.surface.dataModel.form.name, 'b');
  assert.equal(created.surface.dataModel.rows, updated.surface.dataModel.rows);
});
