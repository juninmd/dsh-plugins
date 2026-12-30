/** Contracts every plugin must keep, checked once for all of them. */

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PLUGINS, staleFiles } from '../scripts/sync-shared.mjs';
import { createHost } from './support/host.mjs';
import { connect, findAll, loadClient, textOf } from './support/client.mjs';

const readPlugin = (plugin, file) => readFileSync(new URL(`../${plugin}/${file}`, import.meta.url), 'utf8');

async function startHost(plugin) {
  const host = createHost();
  const { apply } = await import(`../${plugin}/index.js`);
  apply(host.ctx, { stateFile: join(mkdtempSync(join(tmpdir(), 'plugins-')), 'state.json') });
  return host;
}

test('generated copies match shared/', () => {
  assert.deepEqual(staleFiles(), [], 'run: npm run sync');
});

for (const plugin of PLUGINS) {
  test(`${plugin}: the package ships every module it imports`, () => {
    const { files } = JSON.parse(readPlugin(plugin, 'package.json'));
    for (const file of files.filter((name) => name.endsWith('.js'))) {
      for (const [, imported] of readPlugin(plugin, file).matchAll(/from '\.\/([\w-]+\.js)'/g)) {
        assert.ok(files.includes(imported), `${file} imports ${imported}, which "files" leaves out`);
      }
    }
  });

  // DeepSeek Harness 0.2.2+ dropped `connection.requestRejection` and admits routes by their `auth` policy.
  test(`${plugin}: routes and tools work on a current harness and require authentication`, async () => {
    const host = await startHost(plugin);
    assert.ok(host.routes.size > 0);
    for (const route of host.routes.values()) assert.equal(route.auth, 'required', route.path);
    for (const tool of host.tools.values()) {
      assert.equal(tool.parameters.additionalProperties, false, tool.name);
      assert.ok(tool.description.length > 20, tool.name);
    }
  });

  test(`${plugin}: the client registers its panel and speaks English and Portuguese`, async () => {
    const client = await loadClient(plugin);
    assert.equal(client.id, `@local/${plugin}`);
    const main = client.slots.find((slot) => slot.name === 'main');
    const row = client.slots.find((slot) => slot.name === 'sidebar.panellist');
    assert.equal(main.key, plugin);
    assert.equal(row.id, plugin);
    assert.equal(row.label(), 'panel');
    const { en, pt } = client.dictionaries;
    assert.equal(main.locale, en.ns);
    assert.deepEqual(Object.keys(en.texts).sort(), Object.keys(pt.texts).sort());
    for (const key of Object.keys(en.texts)) {
      const vars = (text) => [...text.matchAll(/\{\w+\}/g)].map(String).sort();
      assert.deepEqual(vars(en.texts[key]), vars(pt.texts[key]), `placeholders of ${key}`);
    }
    for (const [, key] of readPlugin(plugin, 'client.js').matchAll(/\bt\('(\w+)'/g)) {
      assert.equal(typeof en.texts[key], 'string', `missing text ${key}`);
    }
    client.dispose();
  });

  test(`${plugin}: the panel renders in the user's language`, async () => {
    connect(await startHost(plugin));
    const client = await loadClient(plugin);
    const tree = await client.renderPanel('pt');
    assert.ok(textOf(tree).includes(client.dictionaries.pt.texts.title));
    assert.equal(findAll(tree, (node) => node.props.role === 'alert').length, 0, textOf(tree));
    client.dispose();
  });
}

test('panel placeholders and accessible labels go through the dictionaries', () => {
  for (const plugin of PLUGINS) {
    const literals = [...readPlugin(plugin, 'client.js').matchAll(/\b(placeholder|'aria-label'): '([^']*[A-Za-z]{2,} [A-Za-z][^']*)'/g)];
    assert.deepEqual(literals.map((match) => match[0]), [], `${plugin}: use t('…') for user-facing text`);
  }
});

test('shared kit styles provide container-query responsiveness and reduced-motion-safe micro-animations', async () => {
  const { kitStyles } = await import('../shared/client-kit.js');
  const css = kitStyles('tst');
  assert.match(css, /container-type:\s*inline-size/);
  assert.match(css, /@container\s*\(max-width:\s*520px\)/);
  assert.match(css, /@media\s*\(prefers-reduced-motion:\s*no-preference\)/);
  assert.match(css, /transition:/);
  assert.match(css, /overscroll-behavior-x:\s*contain/);
});
