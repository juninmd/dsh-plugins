/** Reads command lines people copy from a server's docs. Nothing here runs a shell. */

import { McpConnectError } from './errors.js';

/** Split like a POSIX shell, refusing what only a shell could run. */
export function splitCommand(text) {
  const words = [];
  let word = null;
  let quote = '';
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    const variable = char === '$' && quote !== "'" ? /^[A-Za-z_]\w*/.exec(text.slice(i + 1))?.[0] : undefined;
    if (variable) {
      // A shell variable; the braces make it a blank to fill in.
      word = `${word ?? ''}\${${variable}}`;
      i += variable.length;
    } else if (quote) {
      if (char === quote) quote = '';
      else if (char === '\\' && quote === '"' && '"\\$`'.includes(text[i + 1])) { i += 1; word += text[i]; }
      else word += char;
    } else if (char === '"' || char === "'") {
      quote = char;
      word ??= '';
    } else if (/\s/.test(char)) {
      if (word !== null) words.push(word);
      word = null;
    } else if (char === '\\' && /[\s"'\\$&|;<>()]/.test(text[i + 1] ?? '')) {
      i += 1;
      word = (word ?? '') + text[i];
    } else if ('|&;`'.includes(char) || (char === '$' && text[i + 1] === '(') || (char === '>' && !/<[\w .-]*$/.test(word ?? ''))) {
      throw new McpConnectError('shell_syntax', `The command uses "${char}", which needs a shell.`);
    } else {
      word = (word ?? '') + char;
    }
  }
  if (quote) throw new McpConnectError('invalid_command', 'A quote in the command is never closed.');
  if (word !== null) words.push(word);
  return words;
}

/** `Name: value` as a pair, or null. */
export function headerPair(text) {
  const match = /^([\w-]+)\s*:\s*([\s\S]*)$/.exec(text);
  return match ? [match[1], match[2]] : null;
}

const envPair = (text) => {
  const at = text.indexOf('=');
  return at > 0 ? [text.slice(0, at), text.slice(at + 1)] : null;
};

const VALUE_FLAGS = new Set([
  '--transport', '-t', '--scope', '-s', '--env', '-e', '--header', '-H', '--url', '--bearer-token-env-var',
  '--client-id', '--callback-port', '--timeout', '--description', '--include-tools', '--exclude-tools',
]);
const SWITCHES = new Set(['--trust', '--client-secret']);

/** `claude|codex|gemini mcp add …`, whose flags may stand before or after the name. */
function parseMcpAdd(words) {
  const env = [];
  const headers = [];
  const rest = [];
  let url;
  let i = 0;
  for (; i < words.length; i += 1) {
    const word = words[i];
    if (word === '--') {
      rest.push(...words.slice(i + 1));
      break;
    }
    // After the name and the command, flags belong to the server.
    if (rest.length >= 2 && !/^https?:/.test(rest[1])) {
      rest.push(word);
      continue;
    }
    const [flag, inline] = word.startsWith('--') && word.includes('=') ? [word.slice(0, word.indexOf('=')), word.slice(word.indexOf('=') + 1)] : [word];
    if (!VALUE_FLAGS.has(flag)) {
      // Guessing whether an unknown option takes a value could turn that value into the command.
      if (word.startsWith('-') && !SWITCHES.has(word)) throw new McpConnectError('invalid_command', `Unknown option ${flag}.`);
      if (!word.startsWith('-')) rest.push(word);
      continue;
    }
    const value = inline ?? words[i += 1] ?? '';
    if (flag === '--env' || flag === '-e') {
      env.push(envPair(value));
      while (/^[A-Za-z_]\w*=/.test(words[i + 1] ?? '')) env.push(envPair(words[i += 1]));
    } else if (flag === '--header' || flag === '-H') headers.push(headerPair(value));
    else if (flag === '--url') url = value;
    else if (flag === '--bearer-token-env-var') headers.push(['Authorization', `Bearer \${${value}}`]);
  }
  const [name, target, ...args] = rest;
  url ??= /^https?:/.test(target ?? '') ? target : undefined;
  if (!name || (!url && !target)) throw new McpConnectError('invalid_command', 'The command names no server.');
  return url
    ? { name, url, headers: Object.fromEntries(headers.filter(Boolean)) }
    : { name, command: target, args, env: Object.fromEntries(env.filter(Boolean)) };
}

/** One command line as an entry; `addJson` handles `mcp add-json <name> <json>`. */
export function parseCommand(text, addJson) {
  const words = splitCommand(text);
  const env = [];
  while (/^[A-Za-z_]\w*=/.test(words[0] ?? '')) env.push(envPair(words.shift()));
  if (words.length === 0) throw new McpConnectError('invalid_command', 'There is no command to run.');
  if (/^(claude|codex|gemini)$/.test(words[0]) && words[1] === 'mcp') {
    const values = words.slice(3);
    if (words[2] === 'add') return parseMcpAdd(values);
    if (words[2] === 'add-json') {
      const [name, json] = values.filter((word, i) => !/^(-s|--scope)$/.test(word) && !/^(-s|--scope)$/.test(values[i - 1] ?? ''));
      return addJson(name, json);
    }
    throw new McpConnectError('invalid_command', 'Only "mcp add" and "mcp add-json" can be read.');
  }
  if (words[0] === 'code' && words[1] === '--add-mcp') return addJson(undefined, words[2]);
  return { command: words[0], args: words.slice(1), env: Object.fromEntries(env) };
}
