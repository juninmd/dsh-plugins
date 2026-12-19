import test from 'node:test';
import assert from 'node:assert/strict';

test('a2ui-renderer client registers main panel, sidebar entry, and matching dictionaries', async () => {
  let loaded;
  globalThis.window = {
    __ModuleLoader__: {
      load(def) { loaded = def; },
    },
  };
  await import('../client.js');
  assert.ok(loaded);
  assert.equal(loaded.id, '@local/a2ui-renderer');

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
        assert.equal(ns, 'a2uiRenderer');
        dictionaries[loc] = dict;
        return () => {};
      },
      bind(ns) {
        assert.equal(ns, 'a2uiRenderer');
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
  assert.equal(main.registration.options.key, 'a2ui-renderer');
  const sidebar = registrations.find((e) => e.slot === 'sidebar.panellist');
  assert.ok(sidebar);
  assert.equal(sidebar.registration.options.id, 'a2ui-renderer');
  assert.deepEqual(Object.keys(dictionaries).sort(), ['en', 'pt']);
  assert.deepEqual(Object.keys(dictionaries.en).sort(), Object.keys(dictionaries.pt).sort());
});
