import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createChanges } from '../changes.js';

const temp = () => join(mkdtempSync(join(tmpdir(), 'pr-dashboard-')), 'readings.json');

const item = (id, fields) => ({ id: `github:host:${id}`, title: id, checks: null, reviewDecision: null, ...fields });
const read = (changes, authored, reviewRequested = [], identity = 'me') => changes.read('host', identity, { authored, reviewRequested });
const kinds = (changes) => changes.recent().map(({ kind, title }) => `${kind} ${title}`);

test('the first reading is where news starts, and each change is told once', () => {
  const changes = createChanges({ file: temp(), clock: () => 0 });
  read(changes, [item('a', { checks: 'failing' })], [item('r')]);
  assert.deepEqual(kinds(changes), []);
  const next = [item('a', { checks: 'passing', reviewDecision: 'approved' })];
  read(changes, next, [item('r'), item('s')]);
  read(changes, next, [item('r'), item('s')]);
  assert.deepEqual(kinds(changes), ['approved a', 'review_requested s']);
  const [last, first] = changes.recent();
  assert.ok(last.at > first.at, 'two events of one reading keep their order');
});

test('CI: a new failure is news, and losing the result for a moment is not', () => {
  const changes = createChanges({ file: temp() });
  for (const checks of ['running', 'failing', null, 'failing', 'running', 'failing']) read(changes, [item('a', { checks })]);
  assert.deepEqual(kinds(changes), ['checks_failed a', 'checks_failed a']);
});

test('another account starts over, and a removed server takes its news along', () => {
  const changes = createChanges({ file: temp() });
  read(changes, [item('a')]);
  read(changes, [item('a', { checks: 'failing' })], [item('x')], 'someone else');
  assert.deepEqual(kinds(changes), []);
  read(changes, [item('a', { checks: 'failing' })], [item('x'), item('y')], 'someone else');
  assert.equal(changes.recent().length, 1);
  read(changes, [], [], 'me');
  assert.deepEqual(changes.recent(), [], 'the news of an account leaves with it');
  read(changes, [], [item('z')], 'me');
  assert.equal(changes.recent().length, 1);
  changes.forget('host');
  assert.deepEqual(changes.recent(), []);
});

test('a restart keeps the news, and what happened while it was closed is news', () => {
  const file = temp();
  const before = createChanges({ file, clock: () => 5000 });
  read(before, [item('a', { checks: 'passing' }), item('b', { checks: 'failing' })], [item('r')]);
  read(before, [item('a', { checks: 'passing' }), item('b', { checks: 'failing', reviewDecision: 'approved' })], [item('r')]);
  assert.deepEqual(kinds(before), ['approved b']);

  const after = createChanges({ file, clock: () => 0 });
  assert.deepEqual(kinds(after), ['approved b']);
  read(after, [item('a', { checks: 'failing' }), item('b', { checks: null, reviewDecision: 'approved' })], [item('r'), item('s')]);
  assert.deepEqual(kinds(after), ['checks_failed a', 'review_requested s', 'approved b']);
  assert.ok(after.recent()[1].at > after.recent()[2].at, 'a clock set back does not hide what is new');
  read(createChanges({ file }), [item('b', { checks: 'failing', reviewDecision: 'approved' })]);
  assert.equal(createChanges({ file }).recent().length, 3, 'a failure known before the restart is not news again');

  after.forget('host');
  assert.deepEqual(createChanges({ file }).recent(), []);
});

test('a reading with nothing new is not written, and a damaged file starts over', () => {
  const file = temp();
  const logged = [];
  const logger = { warn: (...parts) => logged.push(parts.join(' ')) };
  const changes = createChanges({ file, logger });
  assert.equal(existsSync(file), false);
  read(changes, [item('a', { title: 'secret plan' })]);
  assert.doesNotMatch(readFileSync(file, 'utf8'), /secret plan/, 'only news keeps a title');
  const { ino } = statSync(file);
  read(changes, [item('a')]);
  assert.equal(statSync(file).ino, ino);

  for (const text of ['{', '{}', '{"readings":[{}],"events":[]}']) {
    writeFileSync(file, text);
    assert.deepEqual(createChanges({ file, logger }).recent(), []);
  }
  assert.equal(logged.length, 3);
  assert.match(logged[0], /cannot read/);
  read(createChanges({ file: '/dev/null/x/readings.json', logger }), [item('a')]);
  assert.match(logged.at(-1), /cannot save/);
});
