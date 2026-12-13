// The queue's priority rule (D-021), as a pure function: no database, no clock.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RULE, orderQueue } from '../src/queue-rule.js';

// An entry that joined `minute` minutes after 9:00.
const entry = (id, kind, { minute = id, folderId = 1, status = 'waiting' } = {}) => (
  { id, kind, folderId, status, joinedAt: new Date(Date.UTC(2027, 0, 6, 9, minute)) }
);
const L = (id, options) => entry(id, 'long', options);
const S = (id, options) => entry(id, 'short', options);
const order = (entries, options) => orderQueue(entries, options).map(({ id }) => id);
const byId = (entries, options) => new Map(orderQueue(entries, options).map((row) => [row.id, row]));

test('the provisional values are in one place (Q-003)', () => {
  assert.deepEqual(RULE, { maxPasses: 2, noShowMinutes: 5 });
  assert.ok(Object.isFrozen(RULE));
});

test('long questions only: who came first goes first', () => {
  assert.deepEqual(order([L(3), L(1), L(2)]), [1, 2, 3]);
  assert.deepEqual(order([]), []);
});

test('the same arrival time: the smaller id first, whatever the input order', () => {
  const same = [L(2, { minute: 0 }), L(1, { minute: 0 }), S(3, { minute: 0 })];
  assert.deepEqual(order(same), [3, 1, 2]);
  assert.deepEqual(order(same.reverse()), [3, 1, 2]);
});

test('a short question passes the long ones before it, but not another short one', () => {
  assert.deepEqual(order([L(1), S(2)]), [2, 1]);
  assert.deepEqual(order([S(1), S(2)]), [1, 2]);
  assert.deepEqual(order([L(1), S(2), L(3), S(4)]), [2, 4, 1, 3]);
});

test('nobody is passed more than twice', () => {
  const entries = [L(1), S(2), S(3), S(4)];
  assert.deepEqual(order(entries), [2, 3, 1, 4]);
  const one = byId(entries).get(1);
  assert.deepEqual([one.position, one.passedBy, one.priority], [3, 2, null]);
  assert.deepEqual([byId(entries).get(4).position, byId(entries).get(4).priority], [4, 'short']);
});

test('a student passed twice also shields those before them', () => {
  // S6 may pass L3 (passed once), but not L1, who has been passed twice.
  assert.deepEqual(order([L(1), S(2), L(3), S(5), S(6)]), [2, 5, 1, 6, 3]);
  const rows = byId([L(1), S(2), L(3), S(5), S(6)]);
  assert.deepEqual([rows.get(1).passedBy, rows.get(3).passedBy], [2, 2]);
});

test('the priority folder passes like a short question', () => {
  const entries = [L(1, { folderId: 1 }), L(2, { folderId: 7 }), S(3, { folderId: 7 })];
  assert.deepEqual(order(entries), [3, 1, 2]);
  assert.deepEqual(order(entries, { priorityFolderId: 7 }), [2, 3, 1]);
  const rows = byId(entries, { priorityFolderId: 7 });
  assert.deepEqual([rows.get(2).priority, rows.get(3).priority, rows.get(1).priority], ['folder', 'short', null]);
});

test('those called, done, gone or removed are not listed, but their passes still count', () => {
  for (const status of ['called', 'done', 'left', 'no_show']) {
    const rows = orderQueue([L(1), S(2, { status }), S(3), S(4)]);
    assert.deepEqual(rows.map(({ id, position, passedBy }) => [id, position, passedBy]), [[3, 1, 0], [1, 2, 2], [4, 3, 0]], status);
  }
});

test('the supporting question: a second visit today, a long question, waiting for 20 minutes', () => {
  // The student's first visit (id 1) is done; they joined again at 9:40 (id 5), and it is 10:00.
  // A second visit is a new arrival (Q-003): the two long questions from before stay ahead,
  // and the short one from 9:45 passes them all; so the student is fourth, passed once.
  const entries = [L(1, { minute: 5, status: 'done' }), L(2, { minute: 30 }), L(3, { minute: 35 }), L(5, { minute: 40 }), S(6, { minute: 45 })];
  const student = byId(entries).get(5);
  assert.deepEqual(order(entries), [6, 2, 3, 5]);
  assert.deepEqual([student.position, student.passedBy], [4, 1]);
});

test('with no passes allowed, the queue is first come, first served', () => {
  assert.deepEqual(order([L(1), S(2), S(3)], { maxPasses: 0 }), [1, 2, 3]);
});

// Random sessions, to check the promises of D-021 on more than a few examples.
function randomSession(seed) {
  let x = seed;
  const next = () => {
    x = (x * 1103515245 + 12345) % 2 ** 31;
    return x / 2 ** 31;
  };
  const statuses = ['waiting', 'waiting', 'waiting', 'called', 'done', 'left', 'no_show'];
  return Array.from({ length: 2 + Math.floor(next() * 14) }, (_, i) => entry(i + 1, next() < 0.5 ? 'short' : 'long', {
    minute: i, folderId: 1 + Math.floor(next() * 3), status: statuses[Math.floor(next() * statuses.length)],
  }));
}
const positions = (entries, options) => new Map(orderQueue(entries, options).map(({ id, position }) => [id, position]));

test('nobody has more than two later arrivals ahead of them, and the explanation says how many', () => {
  for (let seed = 1; seed <= 300; seed += 1) {
    const entries = randomSession(seed);
    const rows = orderQueue(entries, { priorityFolderId: 2 });
    assert.deepEqual(rows.map(({ position }) => position), rows.map((_, i) => i + 1), `seed ${seed}`);
    for (const [i, row] of rows.entries()) {
      const later = rows.slice(0, i).filter((other) => other.id > row.id).length;
      assert.ok(later <= row.passedBy && row.passedBy <= RULE.maxPasses, `seed ${seed}, entry ${row.id}`);
    }
    assert.deepEqual(orderQueue([...entries].reverse(), { priorityFolderId: 2 }), rows, `seed ${seed}: input order`);
  }
});

test('a new arrival moves each student back one place at most; leaving or being called moves nobody back', () => {
  for (let seed = 1; seed <= 300; seed += 1) {
    const entries = randomSession(seed);
    const before = positions(entries);
    const after = positions([...entries, entry(99, seed % 2 ? 'short' : 'long', { minute: 99 })]);
    for (const [id, position] of before) {
      assert.ok(after.get(id) - position >= 0 && after.get(id) - position <= 1, `seed ${seed}, entry ${id}`);
    }
    for (const gone of entries.filter((e) => e.status === 'waiting')) {
      for (const status of ['called', 'left']) {
        const changed = positions(entries.map((e) => (e === gone ? { ...e, status } : e)));
        for (const [id, position] of changed) assert.ok(position <= before.get(id), `seed ${seed}: ${gone.id} ${status}, ${id}`);
      }
    }
  }
});
