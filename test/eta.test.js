// The estimated wait (M-06, README: "Timpul estimat se învață din duratele reale"):
// per kind, the average of the latest real durations, with the start value only
// while there is none, and a forgotten "Am terminat" capped (Q-003).
import { test } from 'node:test';
import assert from 'node:assert/strict';

const RULE = { startMinutes: { short: 5, long: 15 }, etaWindow: 10, etaCapMinutes: 60 };

test('the provisional values of Q-003 are the ones in use', async () => {
  const { ETA } = await import('../src/eta.js');
  assert.deepEqual(JSON.parse(JSON.stringify(ETA)), RULE);
});
const done = (kind, minutes) => ({ kind, minutes });

test('with no finished consultation, the start values', async () => {
  const { perKind } = await import('../src/eta.js');
  assert.deepEqual(perKind([], RULE), { short: { minutes: 5, basedOn: 0 }, long: { minutes: 15, basedOn: 0 } });
});

test('one real duration of a kind already replaces its start value; the other kind keeps its own', async () => {
  const { perKind } = await import('../src/eta.js');
  assert.deepEqual(perKind([done('short', 3)], RULE), { short: { minutes: 3, basedOn: 1 }, long: { minutes: 15, basedOn: 0 } });
});

test('the average of the latest 10 of each kind, newest first; older ones do not count', async () => {
  const { perKind } = await import('../src/eta.js');
  const durations = [...Array(10).fill(done('long', 20)), ...Array(5).fill(done('long', 100 / 2)), done('short', 4), done('short', 8)];
  assert.deepEqual(perKind(durations, RULE), { short: { minutes: 6, basedOn: 2 }, long: { minutes: 20, basedOn: 10 } });
});

test('a duration over 60 minutes counts as 60', async () => {
  const { perKind } = await import('../src/eta.js');
  assert.equal(perKind([done('long', 300), done('long', 20)], RULE).long.minutes, 40);
});

test('the wait is the sum of the estimates of those ahead, rounded to whole minutes', async () => {
  const { perKind, waitFor } = await import('../src/eta.js');
  const kinds = perKind([done('short', 4.4), done('long', 12.2)], RULE);
  assert.deepEqual(waitFor(['short', 'long', 'long'], kinds), { minutes: 29, basedOn: 2 });
  assert.deepEqual(waitFor([], kinds), { minutes: 0, basedOn: 0 });
  // basedOn counts only the kinds that are ahead: here no long question waits ahead
  assert.deepEqual(waitFor(['short'], perKind([done('short', 4)], RULE)), { minutes: 4, basedOn: 1 });
  assert.deepEqual(waitFor(['long'], perKind([done('short', 4)], RULE)), { minutes: 15, basedOn: 0 });
});
