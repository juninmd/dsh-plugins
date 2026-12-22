import test from 'node:test';
import assert from 'node:assert/strict';
import { describeCall } from '../tool-profiles.js';

const tool = (...fields) => ({ output: { schema: { properties: Object.fromEntries(fields.map((field) => [field, {}])) } } });
const call = (name, args, definition, result) => describeCall({ name, args, definition, cwd: '/work', servers: ['gh', 'gh__x'] }, result);

test('a tool of another plugin with a known name gets no profile', () => {
  assert.equal(call('bash', { command: 'ls' }, tool('answer')), undefined);
  assert.equal(call('bash', { command: 'ls' }, undefined), undefined);
  assert.equal(call('constructor', {}, tool('x')), undefined);
});

test('file tools give absolute paths', () => {
  assert.deepEqual(call('read', { file_path: 'a.txt' }, tool('path', 'lines', 'totalLines')), { name: 'file.read', input: { path: '/work/a.txt' } });
  assert.deepEqual(call('edit', { file_path: '/b' }, tool('path', 'before', 'after')).input, { operations: [{ kind: 'edit', path: '/b' }] });
});

test('a patch lists every file it touches', () => {
  const input = '*** Begin Patch\n*** Add File: new\n+x\n*** Update File: old\n*** Move to: moved\n-a\n+b\n*** Delete File: gone\n*** End Patch';
  assert.deepEqual(call('apply_patch', { input }, tool('phase', 'operations')).input.operations, [
    { kind: 'write', path: '/work/new' }, { kind: 'move', from: '/work/old', to: '/work/moved' }, { kind: 'edit', path: '/work/old' }, { kind: 'delete', path: '/work/gone' },
  ]);
});

test('an MCP tool keeps the name its server gave it', () => {
  const definition = tool('content', 'structuredContent');
  assert.deepEqual(call('mcp__gh__search', { q: 1 }, definition).input, { name: 'search', arguments: { q: 1 } });
  assert.equal(call('mcp__gh__x__y', {}, definition).input.name, 'y');
  assert.equal(call('mcp__gh__long_0123456789ab', {}, definition), undefined, 'a shortened name cannot be undone');
  assert.equal(call('mcp__other__x', {}, definition), undefined);
});
