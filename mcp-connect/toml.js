/**
 * Minimal TOML reader for the Codex CLI configuration file.
 *
 * It reads values only: strings, numbers, booleans, arrays, inline tables, and
 * `[table]` headers. Nothing is evaluated, and objects have no prototype, so a
 * key named `__proto__` stays an ordinary key.
 */

const MAX_DEPTH = 64;
const hasOwn = (target, key) => Object.prototype.hasOwnProperty.call(target, key);
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const makeTable = () => Object.create(null);

export function parseToml(text) {
  const source = String(text).replace(/\r\n?/g, '\n');
  const length = source.length;
  let at = 0;

  function fail(message) {
    const line = source.slice(0, at).split('\n').length;
    throw new Error(`Invalid TOML at line ${line}: ${message}`);
  }

  function put(target, key, value) {
    if (hasOwn(target, key)) fail(`Duplicate key "${key}".`);
    Object.defineProperty(target, key, { value, enumerable: true, writable: true, configurable: true });
  }

  const skipSpaces = () => { while (at < length && (source[at] === ' ' || source[at] === '\t')) at += 1; };
  const skipComment = () => { if (source[at] === '#') while (at < length && source[at] !== '\n') at += 1; };
  function skipBlank() {
    for (;;) {
      while (at < length && ' \t\n'.includes(source[at])) at += 1;
      if (source[at] !== '#') return;
      skipComment();
    }
  }

  function readHex(digits) {
    const raw = source.slice(at, at + digits);
    if (raw.length !== digits || !/^[0-9a-f]+$/i.test(raw)) fail('A \\u escape needs hexadecimal digits.');
    at += digits;
    const code = Number.parseInt(raw, 16);
    if (code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) fail('A \\u escape is not a valid character.');
    return String.fromCodePoint(code);
  }

  function readEscape() {
    const char = source[at];
    at += 1;
    switch (char) {
      case 'b': return '\b';
      case 't': return '\t';
      case 'n': return '\n';
      case 'f': return '\f';
      case 'r': return '\r';
      case '"': return '"';
      case '\\': return '\\';
      case 'u': return readHex(4);
      case 'U': return readHex(8);
      default: fail(`Unknown escape "\\${char ?? ''}".`);
    }
  }

  function readBasic() {
    at += 1;
    let out = '';
    while (at < length) {
      const char = source[at];
      at += 1;
      if (char === '"') return out;
      if (char === '\n') fail('A basic string cannot span lines.');
      if (char === '\\') out += readEscape();
      else out += char;
    }
    fail('A string is not closed.');
  }

  function readLiteral() {
    at += 1;
    const start = at;
    while (at < length && source[at] !== "'" && source[at] !== '\n') at += 1;
    if (source[at] !== "'") fail('A literal string cannot span lines or stay open.');
    const out = source.slice(start, at);
    at += 1;
    return out;
  }

  function readMultilineQuoted(quote, basic) {
    at += 3;
    if (source[at] === '\n') at += 1;
    let out = '';
    while (at < length) {
      const char = source[at];
      if (char === quote) {
        let count = 0;
        while (source[at + count] === quote) count += 1;
        if (count < 3) {
          out += quote.repeat(count);
          at += count;
          continue;
        }
        out += quote.repeat(count - 3);
        at += count;
        return out;
      }
      at += 1;
      if (!basic) {
        out += char;
      } else if (char === '\\') {
        let probe = at;
        while (source[probe] === ' ' || source[probe] === '\t') probe += 1;
        if (source[probe] === '\n') {
          at = probe + 1;
          while (at < length && ' \t\n'.includes(source[at])) at += 1;
        } else {
          out += readEscape();
        }
      } else {
        out += char;
      }
    }
    fail('A multiline string is not closed.');
  }

  function readString() {
    if (source.startsWith('"""', at)) return readMultilineQuoted('"', true);
    if (source.startsWith("'''", at)) return readMultilineQuoted("'", false);
    if (source[at] === '"') return readBasic();
    if (source[at] === "'") return readLiteral();
    fail('Expected a string.');
  }

  function readKeySegment() {
    skipSpaces();
    if (source[at] === '"') return readBasic();
    if (source[at] === "'") return readLiteral();
    const start = at;
    while (at < length && /[A-Za-z0-9_-]/.test(source[at])) at += 1;
    if (at === start) fail('Expected a key.');
    return source.slice(start, at);
  }

  function readKeyPath() {
    const path = [readKeySegment()];
    for (;;) {
      skipSpaces();
      if (source[at] !== '.') return path;
      at += 1;
      path.push(readKeySegment());
    }
  }

  function readBareValue() {
    const start = at;
    while (at < length && !' \t\n,]}#'.includes(source[at])) at += 1;
    const raw = source.slice(start, at);
    if (raw === '') fail('Expected a value.');
    if (raw === 'true') return true;
    if (raw === 'false') return false;
    if (/^[+-]?(?:inf|nan)$/i.test(raw)) return raw;
    if (/^[+-]?\d[\d_]*(?:\.\d[\d_]*)?(?:[eE][+-]?\d[\d_]*)?$/.test(raw)) {
      const number = Number(raw.replaceAll('_', ''));
      if (Number.isFinite(number)) return number;
    }
    if (/^\d{4}-\d{2}-\d{2}(?:[Tt ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:[Zz]|[+-]\d{2}:\d{2})?)?$/.test(raw)) return raw;
    if (/^\d{2}:\d{2}:\d{2}(?:\.\d+)?$/.test(raw)) return raw;
    fail(`Unsupported value "${raw.slice(0, 40)}".`);
  }

  function assertDepth(depth) {
    if (depth > MAX_DEPTH) fail('The configuration is nested too deeply.');
  }

  function readArray(depth) {
    assertDepth(depth);
    at += 1;
    const out = [];
    for (;;) {
      skipBlank();
      if (source[at] === ']') { at += 1; return out; }
      if (at >= length) fail('An array is not closed.');
      out.push(readValue(depth + 1));
      skipBlank();
      if (source[at] === ',') { at += 1; continue; }
      if (source[at] === ']') { at += 1; return out; }
      fail('Array items need commas.');
    }
  }

  function assign(target, path, value) {
    let node = target;
    for (const key of path.slice(0, -1)) {
      if (!hasOwn(node, key)) put(node, key, makeTable());
      node = Reflect.get(node, key);
      if (!isObject(node)) fail(`"${key}" is not a table.`);
    }
    put(node, path.at(-1), value);
  }

  function readInlineTable(depth) {
    assertDepth(depth);
    at += 1;
    const out = makeTable();
    skipSpaces();
    if (source[at] === '}') { at += 1; return out; }
    for (;;) {
      skipSpaces();
      const path = readKeyPath();
      skipSpaces();
      if (source[at] !== '=') fail('Expected "=" in an inline table.');
      at += 1;
      skipSpaces();
      assign(out, path, readValue(depth + 1));
      skipSpaces();
      if (source[at] === ',') {
        at += 1;
        skipSpaces();
        if (source[at] === '}') fail('An inline table cannot end with a comma.');
        continue;
      }
      if (source[at] === '}') { at += 1; return out; }
      fail('Inline table items need commas.');
    }
  }

  function readValue(depth) {
    skipSpaces();
    const char = source[at];
    if (char === '"' || char === "'") return readString();
    if (char === '[') return readArray(depth);
    if (char === '{') return readInlineTable(depth);
    return readBareValue();
  }

  function tableAt(path) {
    let node = root;
    for (const key of path) {
      if (!hasOwn(node, key)) put(node, key, makeTable());
      node = Reflect.get(node, key);
      if (!isObject(node)) fail(`"${key}" is not a table.`);
    }
    return node;
  }

  function endLine() {
    skipSpaces();
    skipComment();
    if (at < length && source[at] !== '\n') fail('Unexpected text after the value.');
    if (source[at] === '\n') at += 1;
  }

  const root = makeTable();
  let table = root;
  for (;;) {
    skipBlank();
    if (at >= length) return root;
    if (source[at] === '[') {
      at += 1;
      if (source[at] === '[') fail('Arrays of tables are not supported.');
      const path = readKeyPath();
      skipSpaces();
      if (source[at] !== ']') fail('A table header needs "]".');
      at += 1;
      table = tableAt(path);
      endLine();
      continue;
    }
    const path = readKeyPath();
    skipSpaces();
    if (source[at] !== '=') fail('Expected "=" after a key.');
    at += 1;
    assign(table, path, readValue(0));
    endLine();
  }
}
