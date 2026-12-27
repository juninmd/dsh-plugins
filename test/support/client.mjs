/** Loads a plugin's `client.js` the way the harness does and renders its panel without a DOM. */

/** Just enough React to run function components: keyed state per instance, effects after each pass. */
function createRenderer() {
  const instances = new Map();
  let current = null;
  let effects = [];

  function hook(create) {
    const { slots } = current;
    const index = current.cursor;
    current.cursor += 1;
    if (index === slots.length) slots.push(create());
    return slots[index];
  }
  function useEffect(callback, deps) {
    const slot = hook(() => ({}));
    if (slot.deps && deps && deps.every((dep, i) => Object.is(dep, slot.deps[i]))) return;
    slot.deps = deps;
    effects.push(() => {
      slot.cleanup?.();
      slot.cleanup = callback();
    });
  }
  const React = {
    createElement: (type, props, ...children) => ({ type, props: props ?? {}, children }),
    useState(initial) {
      const slot = hook(() => ({ value: typeof initial === 'function' ? initial() : initial }));
      return [slot.value, (next) => { slot.value = typeof next === 'function' ? next(slot.value) : next; }];
    },
    useEffect,
    useRef: (value) => hook(() => ({ current: value })),
    useCallback: (callback) => callback,
    useMemo: (create) => create(),
    useId: () => 'id',
  };

  function expand(node, path) {
    if (Array.isArray(node)) return node.flatMap((child, index) => expand(child, `${path}/${child?.props?.key ?? index}`));
    if (node === null || node === undefined || typeof node === 'boolean') return [];
    if (typeof node !== 'object') return [String(node)];
    if (typeof node.type === 'function') {
      const id = `${path}:${node.type.name}#${node.props.key ?? ''}`; // another key is another instance
      if (!instances.has(id)) instances.set(id, { slots: [] });
      current = instances.get(id);
      current.cursor = 0;
      return expand(node.type(node.children.length > 0 ? { ...node.props, children: node.children } : node.props), id);
    }
    return [{ type: node.type, props: node.props, children: expand(node.children, path) }];
  }

  /** Render, run effects, and let their requests settle until nothing changes. */
  async function render(element) {
    let tree;
    for (let pass = 0; pass < 6; pass += 1) {
      effects = [];
      tree = expand(element, 'root');
      for (const effect of effects) effect();
      await new Promise((resolve) => setImmediate(resolve));
    }
    return tree;
  }
  /** Run every effect cleanup, as an unmount does; a panel that leaves a timer behind keeps the test process alive. */
  function unmount() {
    for (const { slots } of instances.values()) for (const slot of slots) slot.cleanup?.();
    instances.clear();
  }
  return { React, render, unmount };
}

/** The harness's main panel selection. */
function createLayout() {
  let info = { activePanelId: null };
  const listeners = new Set();
  return {
    panelInfo: {
      getSnapshot: () => info,
      subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    },
    selectPanel(activePanelId) {
      info = { activePanelId };
      for (const listener of listeners) listener();
    },
  };
}

/** `navigation` is the harness's `uiWorkspace`, for panels that open chats. */
export async function loadClient(plugin, { navigation } = {}) {
  let definition;
  globalThis.window = { __ModuleLoader__: { load(value) { definition = value; } } };
  await import(`../../${plugin}/client.js?load=${Math.random()}`);
  const { React, render, unmount } = createRenderer();
  const dictionaries = {};
  const slots = [];
  const bundle = definition.factory((name) => {
    if (name === 'react') return React;
    if (name === '@deepseek-ai/dsh-client-ui-primitives/client') return { MarkdownText: ({ text }) => text };
    throw new Error(`unexpected module ${name}`);
  });
  const disposers = [];
  const layout = createLayout();
  bundle.apply({
    layout,
    plugin({ inject, apply }) {
      if (navigation && inject.every((service) => service === 'uiWorkspace')) apply({ uiWorkspace: navigation, effect() {} });
    },
    effect(callback) { disposers.push(callback()); },
    locale: {
      register(ns, locale, dictionary) {
        dictionaries[locale] = { ns, texts: dictionary };
        return () => {};
      },
      bind: () => (key) => key,
    },
    slots: {
      inject(_slot, callback) { callback(); },
      register(options, component) {
        slots.push({ ...options, component });
        return () => {};
      },
    },
  });
  const translate = (locale) => (key, vars = {}) => {
    const text = dictionaries[locale].texts[key];
    if (text === undefined) throw new Error(`missing ${locale} text: ${key}`);
    return text.replace(/\{(\w+)\}/g, (_match, name) => String(vars[name] ?? ''));
  };
  const Panel = slots.find((slot) => slot.name === 'main').component;
  return {
    id: definition.id,
    dictionaries,
    slots,
    layout,
    /** Render what a plugin put in another slot, with the props its owner would pass. */
    renderSlot: (slot, props = {}, locale = 'en') => render(React.createElement(slots.find(({ name }) => name === slot).component, { ...props, t: translate(locale) })),
    unmount,
    renderPanel: (locale = 'en') => render(React.createElement(Panel, { t: translate(locale) })),
    dispose() {
      unmount();
      for (const dispose of disposers) dispose?.();
    },
  };
}

/** Every element of a rendered tree that matches. */
export function findAll(tree, match) {
  return tree.flatMap((node) => (typeof node === 'string' ? [] : [...(match(node) ? [node] : []), ...findAll(node.children, match)]));
}

export function textOf(tree) {
  return tree.map((node) => (typeof node === 'string' ? node : (node.type === 'style' ? '' : textOf(node.children)))).join(' ');
}

export function button(tree, label) {
  const found = findAll(tree, (node) => node.type === 'button' && textOf(node.children) === label)[0];
  if (!found) throw new Error(`no button "${label}" in: ${textOf(tree)}`);
  return found;
}

/** Replace `fetch` with Host routes: each request goes through the plugin's registered handler. */
export function connect(host) {
  globalThis.fetch = async (url, init = {}) => {
    const res = await host.call(init.method ?? 'GET', url, init.body, init.headers);
    return new Response(res.statusCode === 304 ? null : res.body, { status: res.statusCode, headers: res.headers });
  };
}
