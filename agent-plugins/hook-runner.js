/** Runs one hook handler as a process: JSON in, at most one JSON object out. */

import { processContext } from './package.js';

const TIMEOUT_MS = 60_000;
const MAX_OUTPUT_BYTES = 1024 * 1024;

const isText = (value) => typeof value === 'string' && value !== '';
const hasOnly = (value, ...keys) => Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));
const isContext = (value) => hasOnly(value, 'additional_context') && isText(value.additional_context);
const isDecision = (value, decision) => hasOnly(value, 'decision', 'reason') && value.decision === decision && isText(value.reason);

/** The only results each event accepts. */
const ACCEPTS = {
  SessionStart: isContext,
  UserPromptSubmit: (value) => isContext(value) || isDecision(value, 'deny'),
  PreToolUse: (value) => (hasOnly(value, 'decision') && value.decision === 'allow') || isDecision(value, 'deny'),
  PostToolUse: isContext,
  Stop: (value) => isDecision(value, 'continue'),
};

function parseResult(event, text) {
  if (text.trim() === '') return undefined;
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error('its output is not one JSON object');
  }
  if (value === null || typeof value !== 'object' || Array.isArray(value) || !ACCEPTS[event](value)) {
    throw new Error(`its output is not a valid ${event} result`);
  }
  return value;
}

/**
 * @param subprocess - the harness's process service; it owns the process tree and cleans the environment.
 * @param hook - a handler of a loaded package, with `plugin` holding that package.
 * @returns the result, or undefined when the handler has no opinion.
 * @throws when the handler fails in any way; `signal` ends it early.
 */
export async function runHook(subprocess, hook, input, { signal, timeoutMs = TIMEOUT_MS } = {}) {
  const deadline = AbortSignal.timeout(timeoutMs);
  const combined = signal ? AbortSignal.any([signal, deadline]) : deadline;
  const env = processContext(hook.plugin);
  const program = hook.program === hook.command ? await subprocess.resolveExecutable(hook.command, undefined, combined) : hook.program;
  const child = subprocess.spawn({
    argv: [program, ...hook.args],
    cwd: hook.plugin.root,
    stdio: { stdin: { data: JSON.stringify(input) }, stdout: { maxBytes: MAX_OUTPUT_BYTES }, stderr: { maxBytes: 4096 } },
    graceMs: 2000,
    signal: combined,
    env,
  });
  const { exitCode, signal: killedBy } = await child.done;
  if (deadline.aborted) throw new Error(`it did not finish within ${timeoutMs / 1000} s`);
  signal?.throwIfAborted();
  if (exitCode !== 0) {
    const stderr = child.collected.stderr.readFrom(0).text.trim();
    throw new Error(`it ended with ${killedBy ?? `code ${exitCode}`}${stderr ? `: ${stderr.slice(-300)}` : ''}`);
  }
  const output = child.collected.stdout.readFrom(0);
  if (output.lossy) throw new Error('its output is larger than 1 MB');
  return parseResult(hook.event, output.text);
}
