// The order of the office-hours queue (D-021), as a pure function: it reads
// only the entries, never the clock, so the same entries always give the same
// order.
//
// The base order is arrival. A priority entry (a short question, or one in the
// folder staff marked as priority) passes the long ones ahead of it, but not
// another priority one, and not anyone already passed maxPasses times, nor
// those before them. Every entry of the session counts, also those called, done,
// gone or removed: so being called or leaving never moves anyone back.

// The values (Q-003: proposed by the assistant, accepted by the user), in one
// place so they can change.
export const RULE = Object.freeze({ maxPasses: 2, noShowMinutes: 5 });

// 'short', 'folder' or null.
function priorityOf(entry, priorityFolderId) {
  if (entry.kind === 'short') return 'short';
  return priorityFolderId !== null && entry.folderId === priorityFolderId ? 'folder' : null;
}

// entries: [{ id, kind, folderId, status, joinedAt }], all of one session.
// Gives the waiting ones in order: [{ id, position, passedBy, priority }];
// passedBy says how many later arrivals have passed this one.
export function orderQueue(entries, { priorityFolderId = null, maxPasses = RULE.maxPasses } = {}) {
  const arrived = [...entries].sort((a, b) => new Date(a.joinedAt) - new Date(b.joinedAt) || a.id - b.id);
  const line = []; // { entry, priority, passedBy }
  for (const entry of arrived) {
    const priority = priorityOf(entry, priorityFolderId);
    let place = line.length;
    while (priority && place > 0 && !line[place - 1].priority && line[place - 1].passedBy < maxPasses) place -= 1;
    for (const passed of line.slice(place)) passed.passedBy += 1;
    line.splice(place, 0, { entry, priority, passedBy: 0 });
  }
  return line
    .filter(({ entry }) => entry.status === 'waiting')
    .map(({ entry, priority, passedBy }, i) => ({ id: entry.id, position: i + 1, passedBy, priority }));
}
