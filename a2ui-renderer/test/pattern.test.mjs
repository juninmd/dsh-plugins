import test from 'node:test';
import assert from 'node:assert/strict';
import { matchesPattern } from '../pattern.js';

/** Written as literals, so the engine of the language is the reference. */
const PATTERNS = [
  /^\d{5}-?\d{3}$/u, /^[\w.+-]+@([\w-]+\.)+[\w-]{2,}$/u, /^(?:\+55)?\s?\(?\d{2}\)?\s?9?\d{4}-?\d{4}$/u, /^(?=.*\d)(?=.*[A-Z])(?!.*\s).{8,}$/u,
  /colou?r/u, /^(a|ab)(c|bcd)(d*)$/u, /\bcat\b/u, /\Bat/u, /^[^\s@]*$/u, /^$/u, /a|^b|c$/u, /(?:)/u, /[\]\\^-]/u, /[a\-z]/u, /[^a-c]/u, /x{2}/u, /x{2,}/u, /^x{1,2}?$/u,
  /^(x*)*$/u, /(a*)+b/u, /^(?:a|b|)+$/u, /\u00e7\x41\.\//u, /^.$/u, /[\b]/u, /\S\W\D/u, /^(\d{1,3}\.){3}\d{1,3}$/u, /[\dx-]/u, /^[\p{L} '-]{2,}$/u, /\P{Lu}/u,
];
const TEXTS = [
  '', 'a', 'b', 'ab', 'abcd', 'abcdd', 'aaab', 'xx', 'x', 'xxx', '14400-000', '14400000', '1440-000', 'ana.b+c@mail.example.com', 'ana@x', 'a b@c.de', '+55 (16) 99999-1234', '16999991234',
  'Senha123', 'senha123', 'Senha 123', 'color', 'colour', 'a cat sat', 'concatenate', 'ça', 'çA./', '😀', '\n', '\b', '^', ']', '-', 'd', '192.168.0.1', '192.168.0', 'a-1', ' ', 'é!z', 'José', 'É',
];

test('answers what the engine of the language answers', () => {
  for (const pattern of PATTERNS) for (const text of TEXTS) assert.equal(matchesPattern(pattern.source, text), pattern.test(text), `${pattern} on ${JSON.stringify(text)}`);
});

test('a broken or unsupported pattern says nothing', () => {
  for (const pattern of ['(', ')', '[a', 'a{2,1}', '*a', 'a**', '\\', '(a)\\1', '(?<=a)b', '(?<n>a)', '\\p{Script=Latin}', '\\p', '[z-a]', '\\u12', '^*', 'x'.repeat(300)]) {
    assert.equal(matchesPattern(pattern, 'a'), undefined, pattern);
  }
  assert.equal(matchesPattern('a', 'a'.repeat(5000)), undefined);
});

test('patterns that freeze a page answer in time', () => {
  const text = `${'a'.repeat(4000)}!`;
  for (const pattern of ['^(a+)+$', '^(a|aa)+$', '(a*a*a*a*a*)*b', '^(a?){200}b', '((a{1,60}){1,60}){60}b', '(?=(a*)*b)c', '((|){9999}){9999}b', '(((a*)*)*)*b']) {
    const from = performance.now();
    assert.notEqual(matchesPattern(pattern, text), true, pattern);
    assert.ok(performance.now() - from < 1500, `${pattern}: ${Math.round(performance.now() - from)} ms`);
  }
  assert.equal(matchesPattern('^(a+)+$', text), false);
});
