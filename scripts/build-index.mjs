/**
 * Adds each plugin's current version to `index.json`, the plugin index that
 * DeepSeek Harness reads from this repository (Plugins > Discover).
 *
 *   node scripts/build-index.mjs   # after committing the plugin with its new version
 *
 * A listed version is never rewritten: it stays pinned to the commit people installed.
 */

import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PLUGINS } from './sync-shared.mjs';

const ROOT = new URL('../', import.meta.url);
const REPOSITORY = 'https://github.com/juninmd/dsh-plugins';

const read = (path) => readFileSync(new URL(path, ROOT), 'utf8');
const readJson = (path) => JSON.parse(read(path));
const git = (...args) => execFileSync('git', args, { cwd: fileURLToPath(ROOT), encoding: 'utf8' }).trim();

/** Card shown in Discover, from the files the plugin already ships. */
export function describePlugin(plugin) {
  const locales = { en: readJson(`${plugin}/locale/en.json`).meta, pt: readJson(`${plugin}/locale/pt.json`).meta };
  const localized = (field) => ({ en: locales.en[field], pt: locales.pt[field] });
  return {
    name: readJson(`${plugin}/package.json`).name,
    title: localized('title'),
    description: localized('description'),
    icon: `data:image/svg+xml;base64,${Buffer.from(read(`${plugin}/icon.svg`)).toString('base64')}`,
    author: 'juninmd',
    homepage: `${REPOSITORY}/tree/main/${plugin}#readme`,
    repository: { url: REPOSITORY, directory: plugin },
  };
}

/** The current version, pinned to the last commit that changed the plugin. */
function currentRelease(plugin) {
  if (git('status', '--porcelain', '--', plugin) !== '') throw new Error(`${plugin} has uncommitted changes; commit them first.`);
  const { version, engines } = readJson(`${plugin}/package.json`);
  const [commit, timestamp] = git('log', '-1', '--format=%H %ct', '--', plugin).split(' ');
  return {
    version,
    publishTimestamp: Number(timestamp),
    source: { type: 'git', url: REPOSITORY, commit, path: plugin },
    engines: { dsh: engines.dsh },
  };
}

function buildIndex(previous) {
  return {
    format: 1,
    title: { en: 'dsh-plugins', pt: 'dsh-plugins' },
    description: {
      en: 'Grok-style agents, Google Chat digests, pull requests, A2UI surfaces, MCP servers, and Agent Plugins for DeepSeek Harness.',
      pt: 'Agentes no estilo Grok, resumos do Google Chat, pull requests, superfícies A2UI, servidores MCP e Agent Plugins para o DeepSeek Harness.',
    },
    plugins: PLUGINS.map((plugin) => {
      const card = describePlugin(plugin);
      const listed = previous.plugins.find(({ name }) => name === card.name)?.versions ?? [];
      const { version } = readJson(`${plugin}/package.json`);
      const known = listed.some((entry) => entry.version === version);
      return { ...card, versions: known ? listed : [currentRelease(plugin), ...listed] };
    }),
  };
}

function readPrevious() {
  try {
    return readJson('index.json');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return { plugins: [] };
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const index = buildIndex(readPrevious());
  writeFileSync(new URL('index.json', ROOT), `${JSON.stringify(index, null, 2)}\n`);
  for (const { name, versions } of index.plugins) console.log(`${name} ${versions[0].version} -> ${versions[0].source.commit.slice(0, 7)}`);
}
