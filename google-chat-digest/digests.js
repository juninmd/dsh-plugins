/** The saved digests and the routine that makes them, three times a day by default. */

import { randomUUID } from 'node:crypto';
import { DigestError } from './errors.js';
import { describeError, openStateFile } from './host-kit.js';

export const DEFAULT_TIMES = ['09:00', '13:00', '18:00'];
const TIME_PATTERN = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const TICK_MS = 30_000;
const DAY_MS = 24 * 60 * 60 * 1000;
/** The first digest looks back one day; a computer that was off catches up on at most a week. */
const MAX_WINDOW_MS = 7 * DAY_MS;
const MAX_DIGESTS = 30;
/** Marked ones stay in sight for a while, to undo a wrong click. */
const MAX_DONE = 20;
/** The panel asks for the state every minute, so it carries the ones to work on, not every one there is. */
const MAX_PENDING = 100;
const RETRY_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 3;
/** Trying again cannot help until the user does something. */
const NEEDS_USER = new Set(['signed_out', 'signin_expired', 'client_refused', 'chat_forbidden', 'chat_unauthorized']);

const at = (date, time, days = 0) => {
  const [hours, minutes] = time.split(':').map(Number);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days, hours, minutes).getTime();
};
/** The latest scheduled moment up to `now`, in the computer's time zone. */
export const lastSlot = (times, now) => Math.max(...[-1, 0].flatMap((day) => times.map((time) => at(new Date(now), time, day))).filter((slot) => slot <= now));
export const nextSlot = (times, now) => Math.min(...[0, 1].flatMap((day) => times.map((time) => at(new Date(now), time, day))).filter((slot) => slot > now));

export function parseTimes(value) {
  const times = Array.isArray(value) ? [...new Set(value)].sort() : [];
  if (times.length !== 3 || !times.every((time) => TIME_PATTERN.test(time))) throw new DigestError('invalid_times', 'Choose three different times, as HH:MM.');
  return times;
}

/** Every pending item of the saved digests, newest first; its id lasts as long as the digest. */
const actionsOf = (digests) => digests.flatMap(({ id, to, topics }) => topics.flatMap((topic, at) => topic.actions.map((text, index) => ({
  id: `${id}:${at}:${index}`, text, to, topic: topic.title, emoji: topic.emoji, priority: topic.priority, sources: topic.sources,
}))));

const emptyState = () => ({ version: 1, times: DEFAULT_TIMES, locale: 'en', coveredUntil: null, seenId: null, digests: [] });

function parseState(saved) {
  const isDigest = (item) => typeof item?.id === 'string' && typeof item.to === 'string' && Array.isArray(item.topics) && item.topics.every((topic) => Array.isArray(topic?.actions));
  if (saved?.version !== 1 || !Array.isArray(saved.digests) || !saved.digests.every(isDigest)) throw new Error('unknown format');
  return { ...emptyState(), ...saved, times: parseTimes(saved.times) };
}

export function createDigests({ file, chat, summarize, isConnected, logger, now = Date.now }) {
  const stored = openStateFile(file, { plugin: 'google-chat-digest', parse: parseState, logger });
  let state = stored.value ?? emptyState();
  let running = null;
  let failure = null; // { slot, attempts, at, error } of the latest run
  let current = new AbortController(); // cancels the run in progress

  function save(change) {
    const next = { ...state, ...change };
    stored.write(next);
    state = next;
  }

  function pendingItems() {
    const done = state.done ?? {};
    const all = actionsOf(state.digests);
    const isDone = ({ id }) => Object.hasOwn(done, id);
    const open = all.filter((item) => !isDone(item));
    const closed = all.filter(isDone);
    return {
      // Sorting keeps the order of equals, so each group stays newest first.
      pending: open.sort((left, right) => (right.priority === 'high') - (left.priority === 'high')).slice(0, MAX_PENDING),
      pendingCount: open.length,
      done: closed.sort((left, right) => done[right.id].localeCompare(done[left.id])).slice(0, MAX_DONE),
      doneIds: closed.map(({ id }) => id),
    };
  }

  async function make(signal) {
    const to = now();
    const since = state.coveredUntil ?? to - DAY_MS;
    const period = { from: new Date(Math.max(since, to - MAX_WINDOW_MS)).toISOString(), to: new Date(to).toISOString() };
    const { messages, truncated } = await chat.collect({ ...period, signal });
    signal.throwIfAborted();
    if (messages.length === 0) {
      save({ coveredUntil: to });
      return;
    }
    const { headline, topics, cut } = await summarize(messages, { locale: state.locale, signal });
    signal.throwIfAborted();
    if (topics.length === 0) {
      save({ coveredUntil: to });
      return;
    }
    const digest = { id: randomUUID(), ...period, messageCount: messages.length, incomplete: truncated || cut, headline, topics };
    const digests = [digest, ...state.digests].slice(0, MAX_DIGESTS);
    const kept = new Set(actionsOf(digests).map((item) => item.id));
    save({ coveredUntil: to, digests, done: Object.fromEntries(Object.entries(state.done ?? {}).filter(([key]) => kept.has(key))) });
  }

  /** One digest at a time: a second request joins the one in progress. */
  function run() {
    if (running) return running;
    const { signal } = current;
    running = make(signal).then(() => { failure = null; }, (error) => {
      if (signal.aborted) return;
      const slot = lastSlot(state.times, now());
      failure = { slot, attempts: failure?.slot === slot ? failure.attempts + 1 : 1, at: now(), error: describeError(error, [DigestError]) };
      logger?.warn?.('google-chat-digest: %s', error instanceof DigestError ? `${error.code}: ${error.message}` : error?.stack ?? error);
    }).finally(() => { running = null; });
    return running;
  }

  async function cancel() {
    current.abort();
    current = new AbortController();
    await running;
  }

  /** Forget how far the account was read: the next one may be another, and must not miss messages. */
  async function reset() {
    await cancel();
    failure = null;
    save({ coveredUntil: null });
  }

  async function tick() {
    const slot = lastSlot(state.times, now());
    if (running || (state.coveredUntil ?? 0) >= slot) return;
    if (failure?.slot === slot && (failure.attempts >= MAX_ATTEMPTS || NEEDS_USER.has(failure.error.code) || now() - failure.at < RETRY_MS)) return;
    if (await isConnected()) await run();
  }

  function start() {
    const beat = () => { tick().catch((error) => logger?.warn?.('google-chat-digest: routine: %s', error?.stack ?? error)); };
    const timer = setInterval(beat, TICK_MS);
    timer.unref?.();
    beat();
    return () => {
      clearInterval(timer);
      void cancel();
    };
  }

  return {
    run, tick, start, reset,
    view: () => ({
      unreadable: stored.unreadable,
      times: state.times,
      nextRunAt: new Date(nextSlot(state.times, now())).toISOString(),
      coveredUntil: state.coveredUntil ? new Date(state.coveredUntil).toISOString() : null,
      running: running !== null,
      error: failure?.error ?? null,
      unread: state.digests.length > 0 && state.digests[0].id !== state.seenId,
      digests: state.digests.map(({ id, to, topics }) => ({ id, to, topicCount: topics.length })),
      ...pendingItems(),
    }),
    get(id) {
      const digest = state.digests.find((item) => item.id === id);
      if (!digest) throw new DigestError('not_found', 'This digest no longer exists.');
      return digest;
    },
    setTimes(value) {
      save({ times: parseTimes(value) });
    },
    markDone(id, isDone) {
      if (typeof id !== 'string' || !actionsOf(state.digests).some((item) => item.id === id)) throw new DigestError('item_gone', 'This item left the list with its digest.');
      const { [id]: _removed, ...others } = state.done ?? {};
      save({ done: isDone ? { ...others, [id]: new Date(now()).toISOString() } : others });
    },
    markSeen: (id) => { if (state.seenId !== id) save({ seenId: id }); },
    setLocale: (locale) => { if (state.locale !== locale) save({ locale }); },
    clearError: () => { failure = null; },
    locale: () => state.locale,
  };
}
