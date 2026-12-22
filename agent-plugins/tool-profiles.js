/**
 * The portable view of a harness tool call that hooks receive as `tool_profile`.
 *
 * A name alone proves nothing, because any plugin can register a tool called
 * `bash`. Each profile also requires the output contract of the harness's own
 * tool, and a call that does not match gets no profile.
 */

import { isAbsolute, resolve } from 'node:path';

const text = (value) => [{ type: 'text', text: value }];

/** Whether some shape of the tool's declared output has every one of these fields. */
function returns(definition, ...fields) {
  const schema = definition?.output?.schema;
  return (schema?.oneOf ?? [schema]).some((shape) => fields.every((field) => Object.hasOwn(shape?.properties ?? {}, field)));
}

const absolute = (cwd, path) => (isAbsolute(path) ? path : resolve(cwd, path));
const ofFile = (args) => typeof args?.file_path === 'string' && args.file_path !== '';
const fileFailure = (result) => (result.error?.info?.code?.startsWith('FS_') ? { error: result.error.message } : undefined);
const modified = (result) => (result.isError ? fileFailure(result) : {});

function shellResult({ isError, value }) {
  if (isError || value?.kind !== 'foreground' || !Number.isInteger(value.exitCode)) return undefined;
  return { output: `${value.stdout?.text ?? ''}${value.stderr?.text ?? ''}`, exit_code: value.exitCode };
}

const shell = {
  profile: 'shell',
  matches: (definition, args) => returns(definition, 'exitCode', 'stdout', 'stderr') && typeof args?.command === 'string',
  input: (args) => ({ command: args.command }),
  result: shellResult,
};

/** The file operations a patch asks for, or undefined when a line cannot be placed. */
function patchOperations(patch, cwd) {
  const operations = [];
  let updating;
  for (const line of patch.split(/\r?\n/)) {
    const [, action, path] = /^\*\*\* (Add File|Update File|Delete File|Move to): (.+?)\s*$/.exec(line) ?? [];
    if (action === 'Move to') {
      if (!updating) return undefined;
      operations.push({ kind: 'move', from: updating, to: absolute(cwd, path) });
    } else if (action) {
      const target = absolute(cwd, path);
      updating = action === 'Update File' ? target : undefined;
      if (!updating) operations.push({ kind: action === 'Add File' ? 'write' : 'delete', path: target });
    } else if (updating && /^[-+]/.test(line)) {
      if (!operations.some(({ kind, path: edited }) => kind === 'edit' && edited === updating)) operations.push({ kind: 'edit', path: updating });
    }
  }
  return operations.length > 0 ? operations : undefined;
}

const TOOLS = {
  bash: shell,
  pwsh: shell,
  read: {
    profile: 'file.read',
    matches: (definition, args) => returns(definition, 'path', 'lines', 'totalLines') && ofFile(args),
    input: (args, cwd) => ({ path: absolute(cwd, args.file_path) }),
    result: (result) => (result.isError ? fileFailure(result) : { content: result.content.filter(({ type }) => type === 'text').map((block) => ({ type: 'text', text: block.text })) }),
  },
  write: {
    profile: 'file.modify',
    matches: (definition, args) => returns(definition, 'path', 'operation', 'after') && ofFile(args),
    input: (args, cwd) => ({ operations: [{ kind: 'write', path: absolute(cwd, args.file_path) }] }),
    result: modified,
  },
  edit: {
    profile: 'file.modify',
    matches: (definition, args) => returns(definition, 'path', 'before', 'after') && ofFile(args),
    input: (args, cwd) => ({ operations: [{ kind: 'edit', path: absolute(cwd, args.file_path) }] }),
    result: modified,
  },
  apply_patch: {
    profile: 'file.modify',
    matches: (definition, args) => returns(definition, 'phase', 'operations') && typeof args?.input === 'string' && args.input.trimStart().startsWith('*** Begin Patch'),
    input: (args, cwd) => {
      const operations = patchOperations(args.input, cwd);
      return operations && { operations };
    },
    // A patch can stop halfway and still return a value that says so.
    result: (result) => (result.value?.operations?.some(({ status }) => status !== 'completed')
      ? { error: result.content.map((block) => block.text ?? '').join('\n') } : modified(result)),
  },
  web_fetch: {
    profile: 'web.fetch',
    matches: (definition, args) => returns(definition, 'url', 'statusCode', 'body') && /^https?:\/\//i.test(args?.url) && URL.canParse(args.url),
    input: (args) => ({ url: args.url }),
    result: ({ isError, value, content }) => (isError || !Number.isInteger(value?.statusCode) ? undefined
      : { status_code: value.statusCode, content: text(content.filter(({ type }) => type === 'text').map((block) => block.text).join('\n')) }),
  },
  web_search: {
    profile: 'web.search',
    matches: (definition, args) => returns(definition, 'sources') && Array.isArray(args?.queries) && args.queries.length > 0 && args.queries.every((query) => typeof query === 'string'),
    input: (args) => ({ queries: [...args.queries] }),
    result: ({ isError, value }) => {
      if (isError || !Array.isArray(value?.sources) || value.sources.some(({ url, title }) => !url || typeof title !== 'string')) return undefined;
      return { items: value.sources.map(({ url, title, snippet }) => ({ url, title, ...(snippet === undefined ? {} : { snippet }) })) };
    },
  },
};

/** The server's own name for a tool, or undefined when the public name had to be changed and cannot be undone. */
function mcpToolName(name, servers) {
  const server = servers.filter((candidate) => name.startsWith(`mcp__${candidate}__`)).sort((a, b) => b.length - a.length)[0];
  if (server === undefined) return undefined;
  const raw = name.slice(`mcp__${server}__`.length);
  // The harness ends every changed name with a hash of the original.
  return /_[0-9a-f]{12}$/.test(raw) ? undefined : raw;
}

const mcp = {
  profile: 'mcp',
  result: ({ isError, value, error }) => {
    if (!isError) return value;
    return error?.info?.code === 'MCP_TOOL_ERROR' ? { content: text(error.message), isError: true } : undefined;
  },
};

/**
 * @param call.definition - the tool the harness resolved for this call.
 * @param call.servers - names of the connected MCP servers.
 * @param result - the completed result, for the event after the call.
 * @returns `{ name, input }`, plus `result` when one was given, or undefined.
 */
export function describeCall({ name, args, definition, cwd, servers }, result) {
  let kind;
  let input;
  if (name.startsWith('mcp__')) {
    const tool = returns(definition, 'content', 'structuredContent') ? mcpToolName(name, servers) : undefined;
    if (tool === undefined) return undefined;
    kind = mcp;
    input = { name: tool, arguments: args !== null && typeof args === 'object' ? args : {} };
  } else {
    kind = Object.hasOwn(TOOLS, name) ? TOOLS[name] : undefined;
    if (!kind?.matches(definition, args)) return undefined;
    input = kind.input(args, cwd);
    if (!input) return undefined;
  }
  if (result === undefined) return { name: kind.profile, input };
  const described = kind.result(result);
  return described && { name: kind.profile, input, result: described };
}
