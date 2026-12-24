/** Tells what changed between two readings of the lists, so the panel and the agent can say what is new. */

const MAX_EVENTS = 50;

/** What is worth interrupting for, from one reading of a pull request the user created to the next. */
function authoredChange(before, now) {
  if (now.checks === 'failing' && before.checks !== 'failing') return 'checks_failed';
  if (now.reviewDecision === before.reviewDecision) return undefined;
  return ['changes_requested', 'approved'].find((decision) => decision === now.reviewDecision);
}

export function createChanges(clock = Date.now) {
  /** hostId -> the last good reading; a host that is failing keeps its own, so its return is not news. */
  const readings = new Map();
  let events = [];
  let last = 0;

  function add(kind, { id, title, url, repo, number, provider, author }) {
    // Never the same time twice, because the panel asks for what came after the last one it saw.
    last = Math.max(clock(), last + 1);
    events = [{ kind, at: new Date(last).toISOString(), itemId: id, title, url, repo, number, provider, author }, ...events].slice(0, MAX_EVENTS);
  }

  return {
    recent: () => events,
    forget: (hostId) => {
      readings.delete(hostId);
      events = events.filter(({ itemId }) => itemId.split(':')[1] !== hostId);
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
      if (before?.identity !== identity) return;
      for (const item of reviewRequested) if (!before.reviews.has(item.id)) add('review_requested', item);
      for (const item of authored) {
        const known = before.authored.get(item.id);
        const kind = known && authoredChange(known, item);
        if (kind) add(kind, item);
      }
    },
  };
}
