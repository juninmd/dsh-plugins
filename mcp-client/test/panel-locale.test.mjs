import test from 'node:test';
import assert from 'node:assert/strict';

test('the panel speaks the user\'s language through the t prop the harness injects', async () => {
  let loaded;
  globalThis.window = { __ModuleLoader__: { load(def) { loaded = def; } } };
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ ok: true }) });
  await import('../client.js?panel-locale');
  const h = (type, props, ...children) => ({ type, props, children });
  const react = { createElement: h, useEffect() {}, useState: (v) => [typeof v === 'function' ? v() : v, () => {}], useRef: (v) => ({ current: v }), useMemo: (f) => f(), useCallback: (f) => f, useId: () => 'id' };
  const plugin = loaded.factory((name) => (name === 'react' ? react : {}));
  let Panel;
  plugin.apply({
    effect(cb) { cb(); },
    locale: { register: () => () => {}, bind: () => (k) => k },
    slots: {
      inject(slot, cb) { const r = cb(); if (slot === 'main') Panel = r.component; },
      register(options, component) { return { options, component }; },
    },
  });
  const texts = [];
  const walk = (node) => {
    if (Array.isArray(node)) return node.forEach(walk);
    if (typeof node === 'string') return texts.push(node);
    if (node && typeof node === 'object') { walk(node.children); walk(node.props && node.props.children); }
  };
  walk(Panel({ t: (key) => `pt:${key}` }));
  assert.ok(texts.includes('pt:title'), `expected translated title, got ${texts.slice(0, 5).join(' | ')}`);
});
