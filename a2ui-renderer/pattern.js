/**
 * Regular expressions that an agent wrote, matched in bounded time.
 *
 * The browser's own engine tries one way after another, so a short pattern can freeze the page.
 * This one follows every way at once, as a set of positions, and gives up at a fixed amount of work.
 *
 * Inlined into `client.js` by `scripts/sync-shared.mjs`. Keep it free of imports.
 */

const MAX_PATTERN_CHARS = 256;
const MAX_MATCHED_CHARS = 4096;
const MAX_PATTERN_WORK = 2_000_000;
const CONTROL_CHARS = { n: '\n', r: '\r', t: '\t', f: '\f', v: '\v', 0: '\0' };
const CHAR_KINDS = {
  d: (char) => /\d/.test(char),
  w: (char) => /\w/.test(char),
  s: (char) => /\s/.test(char),
};
const isInLine = (char) => !/[\n\r\u2028\u2029]/.test(char);
/** What `\p{...}` can name here. */
const CHAR_PROPERTIES = {
  L: /\p{L}/u, Letter: /\p{L}/u, Alphabetic: /\p{Alphabetic}/u, Lu: /\p{Lu}/u, Ll: /\p{Ll}/u, M: /\p{M}/u,
  N: /\p{N}/u, Nd: /\p{Nd}/u, P: /\p{P}/u, S: /\p{S}/u, Z: /\p{Z}/u, Emoji: /\p{Emoji}/u,
};

class PatternError extends Error {}

/** The pattern as a tree; what this does not know (backreferences, lookbehind, names) is a PatternError. */
function parsePattern(source) {
  const chars = [...source];
  let at = 0;
  const fail = () => { throw new PatternError(`Unknown pattern: ${source}`); };
  const take = (char) => {
    if (chars[at] !== char) return false;
    at += 1;
    return true;
  };

  /** What follows a backslash: a kind of character as a test, or one character. */
  function escaped() {
    const char = chars[at];
    at += 1;
    if (char === undefined) fail();
    const lower = char.toLowerCase();
    if (Object.hasOwn(CHAR_KINDS, lower)) return char === lower ? CHAR_KINDS[lower] : (other) => !CHAR_KINDS[lower](other);
    if (Object.hasOwn(CONTROL_CHARS, char)) return CONTROL_CHARS[char];
    if (lower === 'p') {
      const name = /^\{(\w+)\}/.exec(chars.slice(at, at + 20).join(''))?.[1];
      if (name === undefined || !Object.hasOwn(CHAR_PROPERTIES, name)) fail();
      at += name.length + 2;
      return (other) => CHAR_PROPERTIES[name].test(other) === (char === 'p');
    }
    if (char === 'u' || char === 'x') {
      const length = char === 'u' ? 4 : 2;
      const code = chars.slice(at, at + length).join('');
      if (code.length < length || !/^[\da-f]+$/i.test(code)) fail();
      at += length;
      return String.fromCodePoint(Number.parseInt(code, 16));
    }
    return /[\da-z]/i.test(char) ? fail() : char;
  }

  function charClass() {
    const isInverted = take('^');
    const tests = [];
    while (!take(']')) {
      if (at >= chars.length) fail();
      const next = () => {
        const char = chars[at];
        at += 1;
        if (char !== '\\') return char;
        if (chars[at] === 'b') {
          at += 1;
          return '\b';
        }
        return escaped();
      };
      const from = next();
      if (typeof from === 'function') tests.push(from);
      else if (chars[at] === '-' && chars[at + 1] !== undefined && chars[at + 1] !== ']') {
        at += 1;
        const to = next();
        if (typeof to === 'function') tests.push(to, (char) => char === from || char === '-');
        else {
          if (to.codePointAt(0) < from.codePointAt(0)) fail();
          tests.push((char) => char.codePointAt(0) >= from.codePointAt(0) && char.codePointAt(0) <= to.codePointAt(0));
        }
      } else tests.push((char) => char === from);
    }
    return { type: 'char', test: (char) => tests.some((test) => test(char)) !== isInverted };
  }

  function atom() {
    const char = chars[at];
    at += 1;
    if (char === '^' || char === '$') return { type: char === '^' ? 'start' : 'end' };
    if (char === '(') {
      let type = 'group';
      if (take('?')) type = take(':') ? 'group' : take('=') ? 'ahead' : take('!') ? 'notAhead' : fail();
      const item = branches();
      if (!take(')')) fail();
      return type === 'group' ? item : { type, item };
    }
    if (char === '[') return charClass();
    if (char === '.') return { type: 'char', test: isInLine };
    if (char === '\\') {
      if (chars[at] === 'b' || chars[at] === 'B') {
        at += 1;
        return { type: 'edge', isEdge: chars[at - 1] === 'b' };
      }
      const found = escaped();
      return { type: 'char', test: typeof found === 'function' ? found : (other) => other === found };
    }
    if (/[*+?{}\]]/.test(char)) fail();
    return { type: 'char', test: (other) => other === char };
  }

  function repeated(item) {
    let min;
    let max;
    if (take('*')) [min, max] = [0, Infinity];
    else if (take('+')) [min, max] = [1, Infinity];
    else if (take('?')) [min, max] = [0, 1];
    else {
      const [text, from, comma, to] = /^\{(\d+)(,?)(\d*)\}/.exec(chars.slice(at, at + 20).join('')) ?? [];
      if (text === undefined) return item;
      at += text.length;
      min = Number(from);
      max = comma === '' ? min : to === '' ? Infinity : Number(to);
      if (max < min) fail();
    }
    take('?'); // Lazy or not, the same texts match.
    if (['start', 'end', 'edge', 'ahead', 'notAhead'].includes(item.type) || /[*+?{]/.test(chars[at] ?? '')) fail();
    return { type: 'repeat', item, min, max };
  }

  function branches() {
    const options = [];
    do {
      const items = [];
      while (at < chars.length && chars[at] !== '|' && chars[at] !== ')') items.push(repeated(atom()));
      options.push({ type: 'sequence', items });
    } while (take('|'));
    return options.length === 1 ? options[0] : { type: 'either', options };
  }

  const tree = branches();
  return at < chars.length ? fail() : tree;
}

/**
 * Whether `pattern` is found in `text`, or undefined when it cannot be told: the pattern is broken or
 * uses what is not supported, or the text is too long for it.
 */
export function matchesPattern(pattern, text) {
  if (pattern.length > MAX_PATTERN_CHARS || text.length > MAX_MATCHED_CHARS) return undefined;
  const chars = [...text];
  let work = 0;
  const spend = (amount) => {
    work += amount;
    if (work > MAX_PATTERN_WORK) throw new PatternError('Too much work');
  };
  const isWord = (at) => at >= 0 && at < chars.length && CHAR_KINDS.w(chars[at]);
  const keep = (starts, test) => new Set([...starts].filter(test));

  /** Every position where `node` can end when it begins at one of `starts`. */
  function ends(node, starts) {
    spend(starts.size + 1);
    switch (node.type) {
      case 'char': {
        const found = new Set();
        for (const at of starts) if (at < chars.length && node.test(chars[at])) found.add(at + 1);
        return found;
      }
      case 'start': return keep(starts, (at) => at === 0);
      case 'end': return keep(starts, (at) => at === chars.length);
      case 'edge': return keep(starts, (at) => (isWord(at - 1) !== isWord(at)) === node.isEdge);
      case 'ahead': return keep(starts, (at) => ends(node.item, new Set([at])).size > 0);
      case 'notAhead': return keep(starts, (at) => ends(node.item, new Set([at])).size === 0);
      case 'either': return new Set(node.options.flatMap((option) => [...ends(option, starts)]));
      case 'sequence': return node.items.reduce((found, item) => (found.size === 0 ? found : ends(item, found)), starts);
      default: {
        let latest = starts;
        for (let n = 0; n < node.min && latest.size > 0; n += 1) latest = ends(node.item, latest);
        const all = new Set(latest);
        for (let n = node.min; n < node.max && latest.size > 0; n += 1) {
          latest = keep(ends(node.item, latest), (at) => !all.has(at));
          for (const at of latest) all.add(at);
        }
        return all;
      }
    }
  }

  try {
    return ends(parsePattern(pattern), new Set(Array.from({ length: chars.length + 1 }, (_item, at) => at))).size > 0;
  } catch (error) {
    if (error instanceof PatternError) return undefined;
    throw error;
  }
}
