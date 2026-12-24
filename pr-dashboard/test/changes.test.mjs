import test from 'node:test';
import assert from 'node:assert/strict';
import { createChanges } from '../changes.js';

const item = (id, fields) => ({ id: `github:host:${id}`, title: id, checks: null, reviewDecision: null, ...fields });
const read = (changes, authored, reviewRequested = [], identity = 'me') => changes.read('host', identity, { authored, reviewRequested });
const kinds = (changes) => changes.recent().map(({ kind, title }) => `${kind} ${title}`);

test('the first reading is where news starts, and each change is told once', () => {
  const changes = createChanges(() => 0);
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
  const changes = createChanges();
  for (const checks of ['running', 'failing', null, 'failing', 'running', 'failing']) read(changes, [item('a', { checks })]);
  assert.deepEqual(kinds(changes), ['checks_failed a', 'checks_failed a']);
});

test('another account starts over, and a removed server takes its news along', () => {
  const changes = createChanges();
  read(changes, [item('a')]);
  read(changes, [item('a', { checks: 'failing' })], [item('x')], 'someone else');
  assert.deepEqual(kinds(changes), []);
  read(changes, [item('a', { checks: 'failing' })], [item('x'), item('y')], 'someone else');
  assert.equal(changes.recent().length, 1);
  changes.forget('host');
  assert.deepEqual(changes.recent(), []);
});
