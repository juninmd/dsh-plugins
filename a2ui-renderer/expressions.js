/**
 * Values that a surface computes: data bindings, functions such as
 * `formatDate`, and the `${...}` text of `formatString`.
 *
 * Inlined into `client.js` by `scripts/sync-shared.mjs`. Keep it free of imports.
 * Both spellings of the specification work: `path` and `call` of v0.9, `@path` and `@call` of v1.0.
 */

/** Expressions nest at most this deep, so a faulty message cannot exhaust the stack. */
const MAX_EXPRESSION_DEPTH = 20;
const MAX_TEMPLATE_CHARS = 20_000;
/** Patterns come from the agent and run on every key the user types. */
const MAX_PATTERN_CHARS = 256;
/** By how many parts of the pattern repeat. */
const SAFE_LENGTHS = [4096, 1500, 200, 60, 24];
const MAX_WAYS = 256;
const MAX_EMAIL_CHARS = 320;
/** What one text may grow to: its parts can each bring a long value. */
const MAX_FILLED_CHARS = 100_000;
const CONDITIONS = new Set(['and', 'or', 'not']);
const DATE_PART = /'([^']*)'|y{1,4}|M{1,4}|d{1,2}|E{1,4}|H{1,2}|h{1,2}|m{1,2}|s{1,2}|a/g;

const isGiven = (value) => value !== null && value !== undefined && value !== '';
const toNumber = (value) => (isGiven(value) ? Number(value) : NaN);
const twoDigits = (value, isPadded) => (isPadded ? String(value).padStart(2, '0') : String(value));
/** A check answers a boolean, or `{ valid }` from v1.0 on. */
const isTrue = (value) => (value && typeof value === 'object' && 'valid' in value ? value.valid === true : Boolean(value));

/** A date without a time is that day here, not midnight in Greenwich, which may be the day before. */
export function toDate(value) {
  if (!isGiven(value)) return null;
  const day = typeof value === 'string' && /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  const date = day ? new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3])) : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** `date` as a Unicode TR35 pattern such as `EEE, d MMM` says, with the names of `locale`. */
export function formatDatePattern(date, pattern, locale) {
  const name = (options) => new Intl.DateTimeFormat(locale, options).format(date);
  const hour = date.getHours();
  return pattern.replace(DATE_PART, (part, quoted) => {
    if (quoted !== undefined) return quoted || "'";
    const isPadded = part.length > 1;
    switch (part[0]) {
      case 'y': return part.length === 2 ? twoDigits(date.getFullYear() % 100, true) : String(date.getFullYear());
      case 'M': return part.length > 2 ? name({ month: part.length === 3 ? 'short' : 'long' }) : twoDigits(date.getMonth() + 1, isPadded);
      case 'd': return twoDigits(date.getDate(), isPadded);
      case 'E': return name({ weekday: part.length === 4 ? 'long' : 'short' });
      case 'H': return twoDigits(hour, isPadded);
      case 'h': return twoDigits(hour % 12 || 12, isPadded);
      case 'm': return twoDigits(date.getMinutes(), isPadded);
      case 's': return twoDigits(date.getSeconds(), isPadded);
      default: return hour < 12 ? 'AM' : 'PM';
    }
  });
}

/**
 * How long a text `pattern` may read without stalling the page; 0 when it is never safe.
 *
 * The time grows with the length to the power of the repetitions, and with every way that the
 * optional parts can combine, so each repetition shortens what is allowed.
 */
export function safeLength(pattern) {
  if (pattern.length > MAX_PATTERN_CHARS || /\\[1-9k]|\(\?</.test(pattern)) return 0;
  // Escapes and classes stand for one character each, and neither the kind of a group nor laziness changes the cost.
  const plain = pattern.replace(/\\./g, 'x').replace(/\[[^\]]*\]/g, 'x').replace(/\(\?[:=!]/g, '(').replace(/([*+?}])\?/g, '$1');
  const groups = [];
  let repeats = 0;
  let ways = 1;
  let closed = false; // whether what comes before this character is a group that repeats or branches
  for (let i = 0; i < plain.length; i += 1) {
    const [text, from, comma, to] = /^\{(\d+)(,?)(\d*)\}/.exec(plain.slice(i)) ?? (/[*+?]/.test(plain[i]) ? [plain[i]] : []);
    if (text) {
      const isOptional = text === '?';
      const least = text === '*' || isOptional ? 0 : Number(from ?? 1);
      const most = isOptional ? 1 : from === undefined || (comma && to === '') ? Infinity : Number(comma ? to : from);
      if (closed && most > 1) return 0;
      if (most - least > 9) repeats += 1;
      else ways *= most - least + 1;
      if (groups.length > 0) groups[groups.length - 1] = true;
      i += text.length - 1;
      continue;
    }
    closed = false;
    if (plain[i] === '(') groups.push(false);
    else if (plain[i] === ')') {
      closed = groups.pop() ?? false;
      if (closed && groups.length > 0) groups[groups.length - 1] = true;
    } else if (plain[i] === '|' && groups.length > 0) groups[groups.length - 1] = true;
  }
  return ways > MAX_WAYS ? 0 : SAFE_LENGTHS[repeats] ?? 0;
}

/**
 * @param options.getPointer - reads a JSON Pointer from the data model.
 * @param options.localeOf - the language of the page.
 */
export function createExpressions({ getPointer, localeOf }) {
  const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

  const formatAmount = ({ value, decimals, grouping }, options) => {
    const number = toNumber(value);
    if (!Number.isFinite(number)) return '';
    const digits = isGiven(decimals) ? { minimumFractionDigits: Number(decimals), maximumFractionDigits: Number(decimals) } : {};
    return new Intl.NumberFormat(localeOf(), { ...options, ...digits, useGrouping: grouping !== false }).format(number);
  };
  const knownOf = (values) => {
    const known = (Array.isArray(values) ? values : []).filter((value) => value !== undefined);
    return known.length > 0 ? known : undefined;
  };
  const isBetween = (size, { min, max }) => Number.isFinite(size) && !(isGiven(min) && size < Number(min)) && !(isGiven(max) && size > Number(max));

  const functions = {
    required: ({ value }) => isGiven(value) && !(Array.isArray(value) && value.length === 0),
    length: ({ value, ...limits }) => isBetween(Array.isArray(value) ? value.length : [...String(value ?? '')].length, limits),
    numeric: ({ value, ...limits }) => isBetween(toNumber(value), limits),
    email: ({ value }) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value ?? '').slice(0, MAX_EMAIL_CHARS + 1)) && value.length <= MAX_EMAIL_CHARS,
    /** Undefined, so nothing is claimed, when the pattern is not one to run. */
    regex({ value, pattern }) {
      const text = String(value ?? '');
      if (typeof pattern !== 'string' || text.length > safeLength(pattern)) return undefined;
      return new RegExp(pattern, 'u').test(text);
    },
    // A part nobody can evaluate says nothing, so the others decide.
    and: ({ values }) => knownOf(values)?.every(isTrue),
    or: ({ values }) => knownOf(values)?.some(isTrue),
    not: ({ value }) => (value === undefined ? undefined : !isTrue(value)),
    formatNumber: (args) => formatAmount(args, {}),
    formatCurrency: (args) => formatAmount(args, { style: 'currency', currency: String(args.currency ?? 'USD') }),
    formatDate({ value, format }) {
      const date = toDate(value);
      if (!date) return '';
      return typeof format === 'string' && format !== '' ? formatDatePattern(date, format, localeOf()) : date.toLocaleString(localeOf());
    },
    pluralize({ value, ...forms }) {
      const count = toNumber(value);
      const exact = { 0: forms.zero, 1: forms.one, 2: forms.two }[count];
      return exact ?? forms[new Intl.PluralRules(localeOf()).select(count)] ?? forms.other;
    },
  };

  const isBinding = (value) => isObject(value) && typeof (value['@path'] ?? value.path) === 'string';

  /** The pointer `path` means: inside a template it starts at the item, unless it is absolute. */
  function pointerOf(path, { base = '' }) {
    if (path.startsWith('/')) return path;
    return path === '' || path === '.' ? base : `${base}/${path}`;
  }

  /** @param args - already evaluated. */
  function run(name, args, scope, depth) {
    if (name === '@index') return scope.index === undefined ? undefined : scope.index + (Number(args.offset) || 0);
    if (name === 'formatString') return interpolate(String(args.value ?? ''), scope, depth + 1);
    if (!Object.hasOwn(functions, name)) return undefined;
    try {
      return functions[name](args);
    } catch (error) {
      // A currency that does not exist or a broken pattern: the surface goes on without that value.
      if (error instanceof RangeError || error instanceof SyntaxError || error instanceof TypeError) return undefined;
      throw error;
    }
  }

  /**
   * The value a component property stands for; undefined when there is none.
   *
   * @param scope.model - the data model.
   * @param scope.base - the pointer of the item a template is drawing, with its `index`.
   */
  function evaluate(value, scope, depth = 0) {
    if (value === null || value === undefined) return undefined;
    if (!isObject(value) || depth > MAX_EXPRESSION_DEPTH) return value;
    const path = value['@path'] ?? value.path;
    if (typeof path === 'string') return getPointer(scope.model, pointerOf(path, scope));
    const name = value['@call'] ?? value.call;
    if (typeof name === 'string') {
      // For a condition, nothing at that path is a no and not an unknown.
      const one = (arg) => evaluate(arg, scope, depth + 1) ?? (CONDITIONS.has(name) && isBinding(arg) ? false : undefined);
      const each = (arg) => (Array.isArray(arg) ? arg.map(one) : one(arg));
      return run(name, Object.fromEntries(Object.entries(isObject(value.args) ? value.args : {}).map(([key, arg]) => [key, each(arg)])), scope, depth);
    }
    for (const literal of ['literalString', 'literalNumber', 'literalBoolean']) if (Object.hasOwn(value, literal)) return value[literal];
    return value;
  }

  /** Text with its `${...}` parts filled in; one that does not parse is shown as it came. */
  function interpolate(template, scope, depth) {
    if (template.length > MAX_TEMPLATE_CHARS || depth > MAX_EXPRESSION_DEPTH) return template;
    let at = 0;
    const isNext = (text) => template.startsWith(text, at);
    function take(pattern) {
      const sticky = new RegExp(pattern, 'y');
      sticky.lastIndex = at;
      const found = sticky.exec(template);
      if (found) at = sticky.lastIndex;
      return found;
    }
    function expect(text) {
      take('\\s*');
      if (!isNext(text)) throw new SyntaxError(`"${text}" expected`);
      at += text.length;
    }
    function expression(level) {
      if (level > MAX_EXPRESSION_DEPTH) throw new SyntaxError('too deep');
      take('\\s*');
      if (isNext('${')) {
        at += 2;
        const value = expression(level + 1);
        expect('}');
        return value;
      }
      const quoted = take('"((?:[^"\\\\]|\\\\.)*)"|\'((?:[^\'\\\\]|\\\\.)*)\'');
      if (quoted) return (quoted[1] ?? quoted[2]).replace(/\\(.)/g, '$1');
      const word = take('[^\\s,(){}"\']+')?.[0];
      if (word === undefined) throw new SyntaxError('a value expected');
      if (!isNext('(')) {
        if (/^-?\d+(?:\.\d+)?$/.test(word)) return Number(word);
        if (['true', 'false', 'null'].includes(word)) return JSON.parse(word);
        return getPointer(scope.model, pointerOf(word, scope));
      }
      at += 1;
      const args = {};
      take('\\s*');
      while (!isNext(')')) {
        const name = take('\\s*([\\w@]+)\\s*:')?.[1];
        if (name === undefined) throw new SyntaxError('an argument expected');
        args[name] = expression(level + 1);
        if (!take('\\s*,')) take('\\s*');
      }
      at += 1;
      // Text inside text would fill in what a value of the model says, which can double at every step.
      return word === 'formatString' ? undefined : run(word, args, scope, depth + level);
    }
    try {
      let text = '';
      for (;;) {
        if (text.length > MAX_FILLED_CHARS) return text.slice(0, MAX_FILLED_CHARS);
        const next = template.indexOf('${', at);
        if (next === -1) return text + template.slice(at);
        if (template[next - 1] === '\\') {
          text += `${template.slice(at, next - 1)}\${`;
          at = next + 2;
        } else {
          text += template.slice(at, next);
          at = next;
          const value = expression(0);
          text += value !== null && typeof value === 'object' ? JSON.stringify(value) : String(value ?? '');
        }
      }
    } catch (error) {
      if (error instanceof SyntaxError) return template;
      throw error;
    }
  }

  /** The first rule of `checks` that does not hold, or null. A rule nobody can evaluate holds. */
  function failingCheck(checks, scope) {
    for (const check of Array.isArray(checks) ? checks.filter(isObject) : []) {
      const condition = check.condition ?? check;
      const result = evaluate(condition, scope) ?? (isBinding(condition) ? false : undefined);
      if (result !== undefined && !isTrue(result)) {
        const message = evaluate(check.message, scope) ?? result?.message;
        return { message: typeof message === 'string' ? message : '' };
      }
    }
    return null;
  }

  return { evaluate, pointerOf, failingCheck };
}
