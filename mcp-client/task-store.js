/**
 * Tracked MCP Tasks, kept in memory and mirrored to one JSON file so a task
 * started before a harness restart can still be polled or cancelled after it.
 */

import { readFileSync } from 'node:fs';
import { pluginDataFile, writeJsonAtomic } from './host-kit.js';
import { normalizeTaskRecord } from './protocol.js';

export const MAX_TRACKED_TASKS = 100;

/** `$DSH_HOME/data/mcp-client/tasks.json`, else `~/.dsh/data/mcp-client/tasks.json`. */
export function defaultTasksFile(env = process.env) {
  return pluginDataFile('mcp-client', 'tasks.json', env);
}

function restore(entry) {
  if (!entry || typeof entry !== 'object') return null;
  if (typeof entry.serverId !== 'string' || entry.serverId === '') return null;
  const task = normalizeTaskRecord(entry, entry.serverId);
  if (task.taskId === '') return null;
  if (typeof entry.updatedAt === 'string') task.updatedAt = entry.updatedAt;
  return task;
}

export function createTaskStore({ file = defaultTasksFile(), max = MAX_TRACKED_TASKS } = {}) {
  const tasks = new Map();
  let loadError = null;
  try {
    const saved = JSON.parse(readFileSync(file, 'utf8'));
    for (const entry of Array.isArray(saved?.tasks) ? saved.tasks.slice(-max) : []) {
      const task = restore(entry);
      if (task) tasks.set(`${task.serverId}:${task.taskId}`, task);
    }
  } catch (error) {
    if (error?.code !== 'ENOENT') loadError = error;
  }

  /** A failed write keeps the in-memory copy; the caller decides how to report it. */
  function persist() {
    writeJsonAtomic(file, { version: 1, tasks: [...tasks.values()] });
  }

  return {
    file,
    loadError,
    list: () => [...tasks.values()],
    track(task) {
      const key = `${task.serverId}:${task.taskId}`;
      tasks.delete(key);
      if (tasks.size >= max) tasks.delete(tasks.keys().next().value);
      tasks.set(key, task);
      persist();
    },
    forgetServer(serverId) {
      let changed = false;
      for (const [key, task] of tasks) {
        if (task.serverId === serverId) changed = tasks.delete(key);
      }
      if (changed) persist();
    },
  };
}
