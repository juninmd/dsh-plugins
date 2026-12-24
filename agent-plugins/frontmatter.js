/**
 * The YAML that `SKILL.md` frontmatter uses: scalars, block text, lists, and
 * nested maps. Anything else (anchors, tags, flow maps) is an error in a field
 * the plugin reads, so a skill is reported instead of loaded with a wrong name.
 */

const KEY = /^("[^"]*"|'[^']*'|[^\s#:'"[\]{},&*!|>%@`][^:#]*?)\s*:(?:\s+(.*))?$/;
/** Limits that keep a hostile file from holding the harness while its lines are matched. */
const MAX_LENGTH = 32 * 1024;
const MAX_LINE = 4 * 1024;
const READ_FIELDS = ['name', 'description', 'compatibility', 'disable-model-invocation', 'user-invocable'];
const indentOf = (line) => line.length - line.trimStart().length;
const isBlank = (line) => line.trim() === '' || line.trimStart().startsWith('#');

/**
 * `{ data, body }` of a Markdown file that starts with a frontmatter block.
 * @param options.isLoose - also accept text with ": " and no quotes, which YAML refuses and the apps read.
 */
export function parseFrontmatter(text, { isLoose = false } = {}) {
  const match = /^\uFEFF?---[ \t]*\r?\n([\s\S]*?)(?:\r?\n)?^---[ \t]*(?:\r?\n|$)/m.exec(text);
  if (!match || match.index !== 0) throw new Error('the file does not start with a frontmatter block');
  const lines = match[1].split(/\r?\n/);
  if (match[1].length > MAX_LENGTH || lines.some((line) => line.length > MAX_LINE)) throw new Error('the frontmatter is too long');
  const reader = { lines, at: 0, isLoose };
  const data = readMap(reader, 0);
  if (reader.at < lines.length) throw new Error(`cannot read line ${reader.at + 2}`);
  return { data, body: text.slice(match[0].length) };
}

function skipBlank(reader) {
  while (reader.at < reader.lines.length && isBlank(reader.lines[reader.at])) reader.at += 1;
}

function readMap(reader, indent) {
  const map = {};
  for (skipBlank(reader); reader.at < reader.lines.length; skipBlank(reader)) {
    const line = reader.lines[reader.at];
    if (indentOf(line) < indent) break;
    const match = indentOf(line) === indent ? KEY.exec(line.trim()) : null;
    if (!match) throw new Error(`cannot read line ${reader.at + 2}`);
    const key = /^["']/.test(match[1]) ? match[1].slice(1, -1) : match[1];
    if (Object.hasOwn(map, key)) throw new Error(`"${key}" is repeated`);
    reader.at += 1;
    const start = reader.at;
    try {
      Object.defineProperty(map, key, { value: readValue(reader, indent, match[2] ?? ''), enumerable: true });
    } catch (error) {
      if (indent > 0 || READ_FIELDS.includes(key)) throw error;
      reader.at = start;
      skipValue(reader);
    }
  }
  return map;
}

/** Pass over a top-level value in YAML this reader does not know. */
function skipValue(reader) {
  while (reader.at < reader.lines.length && (isBlank(reader.lines[reader.at]) || /^[\s\-\]}]/.test(reader.lines[reader.at]))) reader.at += 1;
}

function readValue(reader, indent, first) {
  const rest = first.trim();
  if (/^[|>][+-]?\d?[+-]?(\s+#.*)?$/.test(rest)) return readBlock(reader, indent, rest);
  if (rest === '' || rest.startsWith('#')) {
    skipBlank(reader);
    const next = reader.lines[reader.at];
    if (next === undefined) return null;
    if (/^\s*-(\s|$)/.test(next) && indentOf(next) >= indent) return readList(reader, indentOf(next));
    if (indentOf(next) <= indent) return null;
    if (KEY.test(next.trim())) return readMap(reader, indentOf(next));
    reader.at += 1;
    return readValue(reader, indent, next);
  }
  if (rest.startsWith('"') || rest.startsWith("'")) return readQuoted(reader, rest);
  if (rest.startsWith('[')) return readFlowList(rest);
  if (/^[&*!{%@`]/.test(rest)) throw new Error(`unsupported value: ${rest.slice(0, 40)}`);
  // A plain value continues on deeper lines, folded into one.
  const parts = [rest.replace(/\s+#.*$/, '')];
  while (reader.at < reader.lines.length && reader.lines[reader.at].trim() !== '' && indentOf(reader.lines[reader.at]) > indent) {
    parts.push(reader.lines[reader.at].trim().replace(/\s+#.*$/, ''));
    reader.at += 1;
  }
  if (!reader.isLoose && parts.some((part) => /:(\s|$)/.test(part))) throw new Error(`a value with ": " needs quotes: ${rest.slice(0, 40)}`);
  return plain(parts.join(' '));
}

function plain(text) {
  if (/^(true|false)$/i.test(text)) return text.toLowerCase() === 'true';
  if (/^(null|~)$/i.test(text)) return null;
  if (/^[-+]?(\d+(\.\d+)?|\.\d+)$/.test(text)) return Number(text);
  return text;
}

function readList(reader, indent) {
  const items = [];
  for (skipBlank(reader); reader.at < reader.lines.length; skipBlank(reader)) {
    const line = reader.lines[reader.at];
    if (indentOf(line) !== indent || !/^-(\s|$)/.test(line.trim())) break;
    reader.at += 1;
    items.push(readValue(reader, indent, line.trim().slice(1)));
  }
  return items;
}

function readFlowList(text) {
  const inner = /^\[(.*)\]\s*(?:#.*)?$/.exec(text)?.[1];
  if (inner === undefined) throw new Error('a list in brackets must fit on one line');
  const items = inner.match(/"(?:[^"\\]|\\.)*"|'(?:[^']|'')*'|[^,]+/g) ?? [];
  return items.map((item) => item.trim()).filter(Boolean)
    .map((item) => (/^["']/.test(item) ? readQuoted({ lines: [], at: 0 }, item) : plain(item)));
}

const ESCAPES = { n: '\n', t: '\t', r: '\r', 0: '\0', '"': '"', '\\': '\\', '/': '/', ' ': ' ' };

function readQuoted(reader, first) {
  const isDouble = first.startsWith('"');
  const whole = isDouble ? /^"((?:[^"\\]|\\.)*)"\s*(?:#.*)?$/s : /^'((?:[^']|'')*)'\s*(?:#.*)?$/s;
  let text = first;
  while (!whole.test(text)) {
    if (reader.at >= reader.lines.length) throw new Error('a quoted value is not closed');
    const next = reader.lines[reader.at].trim();
    reader.at += 1;
    text = next === '' ? `${text}\n` : `${text}${text.endsWith('\n') ? '' : ' '}${next}`;
  }
  const inner = whole.exec(text)[1];
  if (!isDouble) return inner.replaceAll("''", "'");
  return inner.replace(/\\(?:x([0-9a-f]{2})|u([0-9a-f]{4})|(.))/gis, (_match, x, u, char) => {
    if (x ?? u) return String.fromCharCode(Number.parseInt(x ?? u, 16));
    if (!Object.hasOwn(ESCAPES, char)) throw new Error(`unknown escape \\${char}`);
    return ESCAPES[char];
  });
}

function readBlock(reader, indent, header) {
  const lines = [];
  while (reader.at < reader.lines.length) {
    const line = reader.lines[reader.at];
    if (line.trim() !== '' && indentOf(line) <= indent) break;
    lines.push(line);
    reader.at += 1;
  }
  const depth = Math.min(...lines.filter((line) => line.trim() !== '').map(indentOf));
  const text = lines.map((line) => line.slice(depth)).join('\n').trimEnd();
  const body = header.startsWith('|') ? text : text.replace(/([^\n])\n(?=[^\n\s])/g, '$1 ').replace(/\n\n/g, '\n');
  return header.includes('-') || body === '' ? body : `${body}\n`;
}
