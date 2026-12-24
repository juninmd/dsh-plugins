import test from 'node:test';
import assert from 'node:assert/strict';
import { createExpressions, formatDatePattern, safeLength, toDate } from '../expressions.js';
import { getPointer } from '../pointer.js';

const { evaluate, failingCheck } = createExpressions({ getPointer, localeOf: () => 'en-US' });
const model = { user: { name: 'Ana' }, count: 1284.5, one: 1, none: 0, when: '2026-12-24T18:05:00', items: [{ name: 'Tea', tags: ['hot'] }], empty: null };
const value = (binding, scope) => evaluate(binding, { model, ...scope });
const format = (text, scope) => value({ '@call': 'formatString', args: { value: text } }, scope);

test('both spellings of a binding work, and an item of a template reads its own fields', () => {
  assert.deepEqual([value({ path: '/user/name' }), value({ '@path': '/user/name' }), value({ path: 'user/name' })], ['Ana', 'Ana', 'Ana']);
  const item = { base: '/items/0', index: 0 };
  assert.deepEqual([value({ '@path': 'name' }, item), value({ path: 'tags/0' }, item), value({ path: '/one' }, item), value({ path: '' }, { base: '/items/0/tags/0' })], ['Tea', 'hot', 1, 'hot']);
  assert.equal(value({ '@call': '@index', args: { offset: 1 } }, item), 1);
  assert.deepEqual([value('plain'), value({ literalNumber: 3 }), value({ path: '/gone' }), value(null)], ['plain', 3, undefined, undefined]);
});

test('text with expressions is filled in, and one that does not parse is shown as it came', () => {
  assert.equal(format('Hi ${/user/name}, \\${kept} ${/gone}!'), 'Hi Ana, ${kept} !');
  assert.equal(format("${formatNumber(value: ${/count}, decimals: 0)} ${pluralize(value: ${/one}, one: 'item', other: \"items\")}"), '1,285 item');
  assert.equal(format("${formatDate(value: ${/when}, format: 'E, MMM d')} · ${formatDate(value:${/when},format:'h:mm a')}"), 'Thu, Dec 24 · 6:05 PM');
  assert.equal(format('${name} ${@index(offset: 1)}', { base: '/items/0', index: 0 }), 'Tea 1');
  for (const broken of ['${', '${formatDate(', '${f(x)}', '${a b}', '${"open}', '${'.repeat(5000)]) assert.equal(format(broken), broken);
  assert.equal(format('${nothing(value: 1)}|${constructor(value: 1)}'), '|');
});

test('numbers, money, and plurals follow the page, and a wrong argument leaves the value out', () => {
  const call = (name, args) => value({ call: name, args });
  assert.equal(call('formatCurrency', { value: { path: '/count' }, currency: 'EUR' }), '€1,284.50');
  assert.equal(call('formatNumber', { value: 1234, grouping: false }), '1234');
  assert.deepEqual([call('formatNumber', { value: null }), call('formatNumber', { value: 'x' })], ['', '']);
  assert.equal(call('formatCurrency', { value: 1, currency: 'nope' }), undefined);
  assert.deepEqual([0, 1, 5].map((n) => call('pluralize', { value: n, zero: '', one: 'one', other: 'many' })), ['', 'one', 'many']);
});

test('a date with no time is that day in any time zone', () => {
  assert.equal(formatDatePattern(toDate('2026-01-05'), "yyyy-MM-dd 'at' H'h'", 'en-US'), '2026-01-05 at 0h');
  assert.equal(formatDatePattern(toDate('2026-01-05'), 'EEEE, d MMMM yy', 'pt-BR'), 'segunda-feira, 5 janeiro 26');
  assert.equal(toDate('soon'), null);
});

test('checks say what fails, in both spellings', () => {
  const fail = (checks) => failingCheck(checks, { model })?.message ?? null;
  assert.equal(fail([{ condition: { '@call': 'required', args: { value: { '@path': '/user/name' } } }, message: 'a' }, { call: 'required', args: { value: { path: '/empty' } }, message: 'b' }]), 'b');
  assert.equal(fail([{ condition: { '@call': 'and', args: { values: [{ '@call': 'email', args: { value: 'a@b.dev' } }, { '@call': 'length', args: { value: 'abc', min: 4 } }] } }, message: 'short' }]), 'short');
  assert.equal(fail([{ condition: { call: 'numeric', args: { value: '7', min: 1, max: 5 } }, message: 'range' }]), 'range');
  assert.equal(fail([{ condition: { call: 'regex', args: { value: '12a', pattern: '^\\d{3}$' } }, message: 'digits' }]), 'digits');
  assert.equal(fail([{ condition: { call: 'unknown' }, message: 'x' }, { condition: { call: 'regex', args: { value: 'x', pattern: '(' } }, message: 'x' }]), null);
});

test('a condition with nothing at its path does not hold, and an unknown part decides nothing', () => {
  const fails = (condition) => failingCheck([{ condition, message: 'no' }], { model }) !== null;
  const slow = { call: 'regex', args: { value: 'a', pattern: '(a+)+' } };
  const yes = { call: 'required', args: { value: 'x' } };
  assert.equal(fails({ path: '/agree' }), true);
  assert.equal(fails({ call: 'and', args: { values: [yes, { path: '/agree' }] } }), true);
  assert.equal(fails({ call: 'not', args: { value: { path: '/agree' } } }), false);
  assert.deepEqual([fails(slow), fails({ call: 'and', args: { values: [yes, slow] } }), fails({ call: 'or', args: { values: [slow] } })], [false, false, false]);
  const message = failingCheck([{ condition: { path: '/none' }, message: { path: '/user/name' } }], { model }).message;
  assert.equal(message, 'Ana');
  assert.equal(failingCheck([{ condition: { path: '/none' }, message: { a: 1 } }], { model }).message, '');
});

test('text that brings itself back, or a huge value many times, stays small', () => {
  const huge = { a: `${'${formatString(value: ${/a})}'.repeat(5)}x`, long: 'y'.repeat(50_000) };
  const fill = (text) => evaluate({ call: 'formatString', args: { value: text } }, { model: huge });
  const from = performance.now();
  assert.equal(fill({ path: '/a' }), 'x');
  assert.equal(fill('${/long}'.repeat(2000)).length, 100_000);
  assert.ok(performance.now() - from < 1000);
});

test('a pattern that could freeze the page is not run', () => {
  for (const pattern of ['(a+)+$', '([a-z]*)*', '(a|aa)+', '((a+)b)*', '(a{2,}){3}', 'a+a+a+a+a+$', '(a)\\1', 'x'.repeat(300), 'a?'.repeat(30), '(a?){25}']) assert.equal(safeLength(pattern), 0, pattern);
  for (const pattern of ['^\\d{5}-?\\d{3}$', '^[\\w.+-]+@[\\w-]+\\.[a-z]{2,}$', '^(?:\\+55)?\\d+$', '^(a|b)$', '[(*+]{1,3}']) assert.ok(safeLength(pattern) > 20, pattern);
  // The worst each kind allows, on the text that makes it try everything.
  for (const pattern of ['a*b', 'a*a*b', 'a*a*a*b', 'a*a*a*a*b', 'a{0,400}a{0,400}a{0,400}a{0,400}b', `${'a?'.repeat(8)}a*a*a*a*b`]) {
    const from = performance.now();
    new RegExp(pattern, 'u').test('a'.repeat(safeLength(pattern)));
    assert.ok(performance.now() - from < 1000, pattern);
  }
});
