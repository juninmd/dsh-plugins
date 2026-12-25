/** Tells what changed between two readings of the lists, so the panel and the agent can say what is new. */

import { readFileSync } from 'node:fs';
import { writeJsonAtomic } from './host-kit.js';

const MAX_EVENTS = 50;

/** What is worth interrupting for, from one reading of a pull request the user created to the next. */
function authoredChange(before, now) {
  if (now.checks === 'failing' && before.checks !== 'failing') return 'checks_failed';
  if (now.reviewDecision === before.reviewDecision) return undefined;
  return ['changes_requested', 'approved'].find((decision) => decision === now.reviewDecision);
}

/** What a restart needs; a missing or damaged file only means that news starts again from the next reading. */
function load(file, logger) {
  try {
    const { readings, events } = JSON.parse(readFileSync(file, 'utf8'));
    return {
      readings: new Map(readings.map(({ hostId, identity, authored, reviews }) => [hostId, { identity, authored: new Map(authored.map((item) => [item.id, item])), reviews: new Set(reviews) }])),
      events: events.filter(({ at, itemId }) => typeof itemId === 'string' && !Number.isNaN(Date.parse(at))).slice(0, MAX_EVENTS),
    };
  } catch (error) {
    if (error.code !== 'ENOENT') logger?.warn?.('pr-dashboard: cannot read %s, news starts over: %s', file, error.message);
    return { readings: new Map(), events: [] };
  }
}

/** @param options.file - keeps the last reading, so what happens while the harness is closed is still news. */
export function createChanges({ file, logger, clock = Date.now } = {}) {
  /** hostId -> the last good reading; a host that is failing keeps its own, so its return is not news. */
  const { readings, events: kept } = load(file, logger);
  let events = kept;
  let last = Math.max(0, ...events.map(({ at }) => Date.parse(at)));
  let saved = '';

  function save() {
    const state = {
      readings: [...readings].map(([hostId, { identity, authored, reviews }]) => ({
        hostId, identity, reviews: [...reviews], authored: [...authored.values()].map(({ id, checks, reviewDecision }) => ({ id, checks, reviewDecision })),
      })),
      events,
    };
    const text = JSON.stringify(state);
    if (text === saved) return;
    try {
      writeJsonAtomic(file, state);
      saved = text;
    } catch (error) {
      logger?.warn?.('pr-dashboard: cannot save %s: %s', file, error.message);
    }
  }

  function add(kind, { id, title, url, repo, number, provider, author }) {
    // Never the same time twice, because the panel asks for what came after the last one it saw.
    last = Math.max(clock(), last + 1);
    events = [{ kind, at: new Date(last).toISOString(), itemId: id, title, url, repo, number, provider, author }, ...events].slice(0, MAX_EVENTS);
  }

  const dropEvents = (hostId) => { events = events.filter(({ itemId }) => itemId.split(':')[1] !== hostId); };

  return {
    recent: () => events,
    forget: (hostId) => {
      readings.delete(hostId);
      dropEvents(hostId);
      save();
    },
    /** @param identity - what the reading belongs to; another account or address starts over. */
    read(hostId, identity, { authored, reviewRequested }) {
      const before = readings.get(hostId);
      readings.set(hostId, {
        identity,
        // A reading without the result of CI does not make the next failure news again.
        authored: new Map(authored.map((item) => [item.id, { ...item, checks: item.checks ?? before?.authored.get(item.id)?.checks ?? null }])),
        reviews: new Set(reviewRequested.map(({ id }) => id)),
      });
      if (before?.identity === identity) {
        for (const item of reviewRequested) if (!before.reviews.has(item.id)) add('review_requested', item);
        for (const item of authored) {
          const known = before.authored.get(item.id);
          const kind = known && authoredChange(known, item);
          if (kind) add(kind, item);
        }
      } else if (before) {
        dropEvents(hostId); // the titles belong to the other account
      }
      save();
    },
  };
}
