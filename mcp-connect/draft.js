/**
 * Separates what a pasted entry says from the values only the user has.
 *
 * Every secret and every blank becomes a field, and the entry keeps a
 * `${credential:KEY}` token in its place. A token already in the pasted text is
 * a blank too: honoring it would let a copied snippet read another plugin's key.
 *
 * An entry with `isPublic` was written by a stranger and holds none of the user's
 * secrets, so what it says stays readable: dots there would hide what really runs.
 */

import { headerPair } from './command.js';
import { McpConnectError } from './errors.js';

const SECRET_NAME = /key|token|secret|passw|credential|cookie|auth|dsn|private|(^|[_-])(pat|pwd)($|[_-])/i;
const SECRET_VALUE = /^((sk|rk|pk)[-_]|gh[pousr]_|github_pat_|glpat-|xox[abeprs]-|ntn_|secret_|lin_(api|oauth)_|hf_|AIza|AKIA|eyJ[\w-]+\.|tvly-|ctx7sk|napi_|sbp_)[\w.+/=:~-]*$/;
const URL_PASSWORD = /^[a-z][a-z0-9+.-]*:\/\/[^/\s:@]*:[^@\s]+@/i;
const TOKEN = /\$\{(?:(input|env|credential):)?([^}:]+)(?::-([^}]*))?\}/g;
const BLANK = /^(<[^<>]+>|\[[\w .-]+\]|(your|my|insert|replace|enter)[-_ ].*|.*[-_](here|goes-here)|.*x{4,}|.*\.\.\.)$/i;
/** What only a program would contain. */
const CODE = /[\s;|&`$(){}<>]/;
const BLANK_PATH = /^(\/path\/to\b|\/(Users|home)\/(username|you|yourname|user)\b|[A-Z]:\\(path\\to|Users\\username)\b)/i;

export const token = (key) => `\${credential:${key}}`;

export function createDraft(entry) {
  const fields = new Map();
  const shared = new Map(); // `${NAME}` -> its field: the same name is the same value

  /** `value` undefined is a blank the user must fill; an empty string is one they may. */
  function field(label, { secret, value }) {
    const base = label.toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'VALUE';
    let key = base;
    for (let n = 2; fields.has(key); n += 1) key = `${base}_${n}`;
    fields.set(key, { key, label: label.trim(), secret, required: value === undefined, value: value ?? '' });
    return key;
  }

  function sharedField(kind, name, preset, secret) {
    const hidden = secret || SECRET_NAME.test(name) || (kind === 'input' && !entry.plainInputs?.includes(name));
    if (!shared.has(name)) shared.set(name, field(name, { secret: hidden, value: hidden && preset ? undefined : preset }));
    const known = fields.get(shared.get(name));
    if (hidden && !known.secret) Object.assign(known, { secret: true, value: '' });
    return token(known.key);
  }

  /** Text with its `${…}` tokens turned into fields; undefined when it has none. */
  function tokens(text, secret) {
    const out = text.replace(TOKEN, (_match, kind, name, preset) => sharedField(kind, name, preset, secret));
    if (/\$\{/.test(out.replace(/\$\{credential:\w+\}/g, ''))) throw new McpConnectError('invalid_template', 'The configuration has an unfinished ${…} expression.');
    return out === text && !/\$\{/.test(text) ? undefined : out;
  }

  /** One value whose name says whether it is secret. */
  function named(name, text) {
    const secret = SECRET_NAME.test(name) || SECRET_VALUE.test(text) || URL_PASSWORD.test(text);
    const scheme = /^(Bearer|Basic|Token)\s+/i.exec(text)?.[0] ?? '';
    const value = text.slice(scheme.length);
    const replaced = tokens(text, secret);
    if (replaced !== undefined) return replaced;
    if (BLANK.test(value) || BLANK_PATH.test(value)) return scheme + token(field(name, { secret }));
    return secret && !entry.isPublic ? scheme + token(field(name, { secret, value })) : text;
  }

  const pair = (match, separator) => (match ? `${match[1]}${separator}${named(match[1], match[2])}` : undefined);
  const assignment = (text) => pair(/^([A-Za-z_]\w*)=([\s\S]*)$/.exec(text), '=');

  /** The value after `--flag ` or `--flag=`. */
  function flagValue(flag, value) {
    if (/^(--header|-H)$/.test(flag)) return pair(headerPair(value) && [null, ...headerPair(value)], ': ');
    if (/^(--env|-e)$/.test(flag)) return assignment(value);
    return SECRET_NAME.test(flag) ? named(flag.replace(/^-+/, ''), value) : undefined;
  }

  function argument(arg, previous = '') {
    const inline = /^(--?[\w-]+)=([\s\S]*)$/.exec(arg);
    if (inline) return `${inline[1]}=${flagValue(inline[1], inline[2]) ?? argument(inline[2])}`;
    const flagged = /^--?[\w-]+$/.test(previous) && !arg.startsWith('-') ? flagValue(previous, arg) : undefined;
    if (flagged !== undefined) return flagged;
    if (SECRET_VALUE.test(arg)) return named('secret', arg);
    if (URL_PASSWORD.test(arg)) return named('connection string', arg);
    if (/^https?:\/\//.test(arg)) return address(arg);
    if (/^[A-Z][A-Z0-9_]*=/.test(arg)) return assignment(arg);
    if (/^\s*\{/.test(arg)) {
      return tokens(arg, false) ?? arg.replace(/"([^"\\]+)"(\s*:\s*)"([^"\\]*)"/g, (match, name, colon, value) => (
        SECRET_NAME.test(name) ? `"${name}"${colon}"${named(name, value)}"` : match));
    }
    const filled = tokens(arg, false);
    if (filled !== undefined) return filled;
    if (BLANK_PATH.test(arg)) return token(field('path', { secret: false }));
    return /^<[^<>]+>$/.test(arg) ? named(arg.slice(1, -1), arg) : arg;
  }

  function address(text) {
    const base = tokens(text, false) ?? text;
    if (URL_PASSWORD.test(base)) throw new McpConnectError('url_password', 'The address carries a password; send it as a token instead.');
    const [, start, path, query] = /^([^:]*:\/\/[^/?#]*)([^?#]*)([\s\S]*)$/.exec(base) ?? [null, base, '', ''];
    const blanks = (part) => part.replace(/<([^<>]+)>/g, (_match, label) => token(field(label, { secret: SECRET_NAME.test(label) })));
    // Some services put the key in the path instead of asking for a sign-in.
    const keys = entry.isPublic ? path : path.replace(/(\/s\/|\/)([\w=-]+)(?=\/|$)/g, (match, before, segment) => (
      before === '/s/' || (segment.length >= 24 && /\d/.test(segment) && /[A-Za-z]/.test(segment))
        ? `${before}${token(field('url key', { secret: true, value: segment }))}` : match));
    const params = query.replace(/([?&])([^=&#]+)=([^&#]*)/g, (match, separator, name, raw) => {
      if (raw.startsWith('${credential:') || !(SECRET_NAME.test(name) || BLANK.test(raw))) return match;
      return `${separator}${name}=${named(name, decodeURIComponent(raw.replace(/%(?![0-9a-f]{2})/gi, '%25')))}`;
    });
    return blanks(start) + blanks(keys) + blanks(params);
  }

  const mapNamed = (values) => Object.fromEntries(Object.entries(values).map(([name, value]) => [name, named(name, value)]));
  const template = entry.url
    ? { transport: 'streamable-http', url: address(entry.url), headers: mapNamed(entry.headers) }
    : {
      transport: 'stdio',
      command: tokens(entry.command, false) ?? entry.command,
      args: entry.args.map((arg, i) => argument(arg, entry.args[i - 1])),
      env: mapNamed(entry.env),
      cwd: entry.cwd ? argument(entry.cwd) : '',
    };
  return { template, fields: [...fields.values()] };
}

/** Rewrite every string of a template. */
export function mapTemplate(template, rewrite) {
  const mapValues = (values) => Object.fromEntries(Object.entries(values).map(([key, value]) => [key, rewrite(value)]));
  return template.transport === 'stdio'
    ? { ...template, command: rewrite(template.command), args: template.args.map(rewrite), env: mapValues(template.env), cwd: rewrite(template.cwd) }
    : { ...template, url: rewrite(template.url), headers: mapValues(template.headers) };
}

/** Replace `${credential:KEY}` tokens; `replace` returns undefined to keep one. */
export const fillTokens = (text, replace) => text.replace(/\$\{credential:(\w+)\}/g, (match, key) => replace(key) ?? match);

/** A template without the headers and variables that are only a value `isEmpty(key)` says was left blank. */
export function omitEmpty(template, isEmpty) {
  const field = template.transport === 'stdio' ? 'env' : 'headers';
  const isKept = ([, value]) => {
    const [, key] = /^(?:(?:Bearer|Basic|Token) )?\$\{credential:(\w+)\}$/i.exec(value) ?? [];
    return key === undefined || !isEmpty(key);
  };
  return { ...template, [field]: Object.fromEntries(Object.entries(template[field]).filter(isKept)) };
}

/** The exact command or address, with every hidden value shown as dots. */
export function describeTarget(template) {
  const hide = (text) => fillTokens(text, () => '••••');
  if (template.transport !== 'stdio') return hide(template.url);
  const quote = (text) => (/^[\w@%+=:,./•\\-]+$/.test(text) ? text : `'${text.replaceAll("'", "'\\''")}'`);
  const env = Object.entries(template.env).map(([name, value]) => `${name}=${quote(hide(value))}`);
  const folder = template.cwd ? ['cd', quote(hide(template.cwd)), '&&'] : [];
  return [...folder, ...env, ...[template.command, ...template.args].map((part) => quote(hide(part)))].join(' ');
}

/**
 * A pasted "secret" of a local command that could be code. It must be readable
 * before the user confirms, or a masked value could hide what really runs.
 */
export const revealed = (template, field) => (
  template.transport === 'stdio' && field.secret && CODE.test(field.value) ? field.value : undefined);

/** People paste `Bearer <token>` where the header already adds `Bearer`. */
export function withoutScheme(template, marker, value) {
  const scheme = Object.values(template.headers ?? {}).find((text) => text.endsWith(` ${marker}`))?.slice(0, -marker.length - 1);
  return scheme && value.toLowerCase().startsWith(`${scheme.toLowerCase()} `) ? value.slice(scheme.length).trim() : value;
}
