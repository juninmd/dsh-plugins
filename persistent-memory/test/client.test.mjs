import test from 'node:test';
import assert from 'node:assert/strict';

test('persistent-memory client registers main panel, sidebar entry, and matching dictionaries', async () => {
  let loaded;
  globalThis.window = {
    __ModuleLoader__: {
      load(def) { loaded = def; },
    },
  };
  await import('../client.js');
  assert.ok(loaded);
  assert.equal(loaded.id, '@local/persistent-memory');

  const react = { createElement() {}, useEffect() {}, useState() {} };
  const plugin = loaded.factory((name) => {
    if (name === 'react') return react;
    throw new Error('unexpected module ' + name);
  });

  const registrations = [];
  const dictionaries = {};
  const ctx = {
    effect(cb) { cb(); },
    locale: {
      register(ns, loc, dict) {
        assert.equal(ns, 'persistentMemory');
        dictionaries[loc] = dict;
        return () => {};
      },
      bind(ns) {
        assert.equal(ns, 'persistentMemory');
        return (k) => k;
      },
    },
    slots: {
      inject(slot, cb) { registrations.push({ slot, registration: cb() }); },
      register(options, component) { return { options, component }; },
    },
  };
  plugin.apply(ctx);

  const main = registrations.find((e) => e.slot === 'main');
  assert.ok(main);
  assert.equal(main.registration.options.key, 'persistent-memory');
  const sidebar = registrations.find((e) => e.slot === 'sidebar.panellist');
  assert.ok(sidebar);
  assert.equal(sidebar.registration.options.id, 'persistent-memory');
  assert.equal(sidebar.registration.options.order, 5);
  assert.equal(sidebar.registration.options.label(), 'panel');
  assert.equal(typeof sidebar.registration.component, 'function');
  assert.deepEqual(Object.keys(dictionaries).sort(), ['en', 'pt']);
  assert.deepEqual(Object.keys(dictionaries.en).sort(), Object.keys(dictionaries.pt).sort());
  assert.equal(dictionaries.en.panel, 'Bot');
  assert.equal(dictionaries.pt.panel, 'Bot');
});
