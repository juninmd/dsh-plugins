import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { MAX_MEMORIES, createStore, defaultStateFile, tokens } from '../store.js';
import { personalityText } from '../personas.js';

function tempFile() {
  return join(mkdtempSync(join(tmpdir(), 'grok-mode-')), 'nested', 'state.json');
}

test('defaultStateFile honours DSH_HOME and falls back to ~/.dsh', () => {
  assert.equal(defaultStateFile({ DSH_HOME: '/srv/dsh' }), join('/srv/dsh', 'data', 'grok-mode', 'state.json'));
  assert.match(defaultStateFile({ DSH_HOME: '  ' }), /\.dsh[\\/]data[\\/]grok-mode[\\/]state\.json$/);
});

test('tokens fold accents and case', () => {
  assert.deepEqual(tokens('Português, CÓDIGO e TypeScript!'), ['portugues', 'codigo', 'typescript']);
});

test('store persists mode, follow-ups, and memories with owner-only permissions', async () => {
  const file = tempFile();
  const store = createStore({ file });
  assert.equal(store.mode, 'grok');
  assert.equal(store.followUps, true);
  await store.setMode('fun');
  await store.setFollowUps(false);
  const first = await store.remember('  Prefere respostas   em português ', ['Idioma', 'idioma']);
  assert.equal(first.created, true);
  assert.equal(first.memory.text, 'Prefere respostas em português');
  assert.deepEqual(first.memory.tags, ['idioma']);
  const again = await store.remember('prefere respostas em PORTUGUÊS');
  assert.equal(again.created, false);
  assert.equal(again.memory.id, first.memory.id);

  const reopened = createStore({ file });
  assert.equal(reopened.mode, 'fun');
  assert.equal(reopened.followUps, false);
  assert.equal(reopened.memories.length, 1);
  if (process.platform !== 'win32') assert.equal(statSync(file).mode & 0o777, 0o600);
});

test('search ranks by token overlap and forget removes by id', async () => {
  const store = createStore({ file: tempFile() });
  const a = await store.remember('Works with TypeScript and Node.js', ['stack']);
  await store.remember('Has a dog named Pipoca');
  await store.remember('Lives in São Paulo');
  const hits = store.search('typescript node');
  assert.equal(hits[0].id, a.memory.id);
  assert.equal(hits[0].score, 1);
  assert.equal(store.search('sao paulo')[0].text, 'Lives in São Paulo');
  assert.equal(store.search('', 2).length, 2);
  // cached tokens follow edits: the old words stop matching, the new ones match
  const pipoca = store.search('pipoca')[0];
  await store.update(pipoca.id, { text: 'Has a cat named Byte' });
  assert.equal(store.search('pipoca').length, 0);
  assert.equal(store.search('byte')[0].id, pipoca.id);
  await store.forget(a.memory.id);
  assert.equal(store.memories.length, 2);
  await assert.rejects(store.forget(a.memory.id), { code: 'not_found' });
  assert.equal(await store.clear(), 2);
});

test('store validates input and caps memory count', async () => {
  const store = createStore({ file: tempFile() });
  await assert.rejects(store.remember('   '), { code: 'bad_request' });
  await assert.rejects(store.remember('x'.repeat(501)), { code: 'bad_request' });
  assert.throws(() => store.setMode('unhinged'), { code: 'invalid_mode' });
  let clock = 0;
  const capped = createStore({ file: tempFile(), now: () => new Date(Date.UTC(2026, 0, 1, 0, 0, clock++)) });
  for (let i = 0; i <= MAX_MEMORIES; i += 1) await capped.remember(`fact number ${i}`);
  assert.equal(capped.memories.length, MAX_MEMORIES);
  assert.equal(capped.memories.some((m) => m.text === 'fact number 0'), false);
});

test('corrupt state files load empty and report the error', () => {
  const file = tempFile();
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, '{not json');
  const store = createStore({ file });
  assert.ok(store.loadError);
  assert.equal(store.memories.length, 0);
  assert.equal(readFileSync(file, 'utf8'), '{not json');
});

test('personality text depends on mode and follow-ups', () => {
  assert.equal(personalityText('off'), '');
  const grok = personalityText('grok');
  assert.match(grok, /witty, direct/);
  assert.match(grok, /language the user writes in/);
  assert.match(grok, /↳/);
  assert.doesNotMatch(personalityText('grok', { followUps: false }), /↳/);
  assert.match(personalityText('deepsearch'), /3 to 6 targeted searches/);
  assert.match(personalityText('fun'), /fun mode is on/);
  assert.match(personalityText('deepersearch'), /8 to 15 searches/);
  assert.match(personalityText('off', { style: 'formal' }), /Response preferences[\s\S]*formal/);
  assert.equal(personalityText('off', { style: 'default' }), '');
  assert.match(personalityText('grok', { privateMode: true }), /Private mode is on/);
  assert.doesNotMatch(personalityText('grok', { privateMode: true }), /call memory_remember\./);
});

test('store keeps style, private mode, and instructions across reloads', async () => {
  const file = tempFile();
  const store = createStore({ file });
  await store.setStyle('socratic');
  await store.setPrivateMode(true);
  await store.setInstructions({ about: '  Dev  ', respond: 'Short' });
  await assert.rejects(store.remember('x'), { code: 'private_mode' });
  const again = createStore({ file });
  assert.equal(again.style, 'socratic');
  assert.equal(again.privateMode, true);
  assert.deepEqual(again.instructions, { about: 'Dev', respond: 'Short' });
  assert.throws(() => again.setStyle('loud'), { code: 'invalid_style' });
});

test('an unreadable state file is moved aside before anything is saved over it', async () => {
  for (const broken of ['{"v":1,"memories":[{"text":"Mora em Franca"}],}', '[]', '']) {
    const file = tempFile();
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, broken);
    const store = createStore({ file });
    assert.ok(store.loadError);
    await store.setMode('fun');
    assert.equal(readFileSync(store.keptAs, 'utf8'), broken);
    assert.equal(readdirSync(dirname(file)).length, 2);
    const again = createStore({ file });
    assert.equal(again.loadError, null, 'the next start reads the new file');
    assert.equal(again.keptAs, store.keptAs, 'and still says where the old one is');
    rmSync(store.keptAs);
    assert.equal(createStore({ file }).keptAs, null);
  }
});

test('the unreadable file goes back to its place when the new one cannot be written', async () => {
  const file = tempFile();
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, '{');
  const store = createStore({ file });
  await assert.rejects(store.mutateCrew((crew) => { crew.notJson = 1n; }), { code: 'io_error' });
  assert.deepEqual([readFileSync(file, 'utf8'), store.keptAs, readdirSync(dirname(file)).length], ['{', null, 1]);
});

test('nothing is saved when the unreadable file cannot be moved aside', { skip: process.platform === 'win32' }, async () => {
  // Nothing named like this can be read as a file, or replaced by one.
  const file = join('/dev/null', 'state.json');
  const store = createStore({ file });
  assert.equal(store.keptAs, null);
  await assert.rejects(store.setMode('fun'), { code: 'io_error' });
  assert.equal(store.mode, 'grok');
});
