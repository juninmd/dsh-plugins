/** `index.json` is what people install from: the harness rejects all of it when one rule is broken. */

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describePlugin } from '../scripts/build-index.mjs';
import { PLUGINS } from '../scripts/sync-shared.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const readJson = (path) => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'));
const index = readJson('index.json');
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });

test('the index lists every plugin with its current card', () => {
  assert.equal(index.format, 1);
  assert.deepEqual(index.plugins.map(({ versions, ...card }) => card), PLUGINS.map(describePlugin), 'run: npm run release-index');
});

for (const [i, plugin] of PLUGINS.entries()) {
  test(`${plugin}: the current version is listed, and every version pins a full commit of this repository`, () => {
    const { version } = readJson(`${plugin}/package.json`);
    const { versions } = index.plugins[i];
    assert.ok(versions.some((entry) => entry.version === version), `${version} is not listed; commit, then run: npm run release-index`);
    assert.equal(new Set(versions.map((entry) => entry.version)).size, versions.length);
    for (const { source, publishTimestamp, engines } of versions) {
      assert.match(source.commit, /^[0-9a-f]{40}$/);
      assert.equal(source.url, 'https://github.com/juninmd/dsh-plugins');
      assert.equal(source.path, plugin);
      assert.ok(Number.isSafeInteger(publishTimestamp));
      assert.equal(typeof engines.dsh, 'string');
    }
  });

  test(`${plugin}: each pinned commit holds the version it is listed as`, (t) => {
    for (const { version, source } of index.plugins[i].versions) {
      let manifest;
      try {
        manifest = git('show', `${source.commit}:${plugin}/package.json`);
      } catch {
        t.skip('needs the full git history');
        return;
      }
      assert.equal(JSON.parse(manifest).version, version);
    }
  });
}
