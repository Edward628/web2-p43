// The office-hours queue (M-06, W-01, W-02; D-021): sessions, joining and
// leaving, calling, the order and its explanation, and who sees what.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { migrate, createPool, resetDb, createUser, createCourse, startApp, request, login } from './helpers.js';

const ROLE = { ana: 'student', ion: 'student', vera: 'student', dan: 'student', assistant: 'assistant', professor: 'professor' };
const STUDENTS = Object.keys(ROLE).filter((who) => ROLE[who] === 'student');
const ROOM = 'Sala BM 204';
const LINK = 'https://meet.example.test/abc-defg-hij';
let pool;
let app;
let course;
let folders; // name → id
const people = {};

before(async () => {
  await migrate('up');
  pool = createPool();
  app = await startApp();
});
after(async () => {
  await app.stop();
  await pool.end();
});
beforeEach(async () => {
  await resetDb(pool);
  const members = {};
  for (const [who, role] of Object.entries(ROLE)) {
    const user = await createUser(pool, { email: `${who}@example.test`, role: 'user', displayName: `Nume-${who}` });
    people[who] = { ...user, cookie: (await login(app.baseUrl, user.email, user.password)).cookie };
    members[user.id] = role;
  }
  course = await createCourse(pool, { members, folders: ['Teme', 'Examen'] });
  folders = Object.fromEntries((await pool.query('SELECT name, id FROM folders')).rows.map((r) => [r.name, r.id]));
});

const send = (method, path, who, body) => request(app.baseUrl, `/api/courses/${course.id}${path}`, { method, cookie: people[who].cookie, body });
async function expect(res, status, body) {
  assert.equal(res.status, status);
  if (body !== undefined) assert.deepEqual(await res.json(), body);
}
const refused = (res, status, error) => expect(res, status, { error });
const queue = async (who) => {
  const res = await send('GET', '/queue', who);
  assert.equal(res.status, 200);
  return res.json();
};
async function open(who = 'professor', body = { mode: 'in_person', place: ROOM }) {
  const res = await send('POST', '/sessions', who, body);
  assert.equal(res.status, 201);
  return (await res.json()).session.id;
}
const at = (session, path = '') => `/sessions/${session}${path}`;
async function join(session, who, kind = 'long', folder = 'Teme', subject = `Subiect ${who}`) {
  const res = await send('POST', at(session, '/entries'), who, { subject, kind, folderId: folders[folder] });
  assert.equal(res.status, 201, who);
  return (await res.json()).entry.id;
}
async function callNext(session, who = 'professor') {
  const res = await send('POST', at(session, '/next'), who);
  assert.equal(res.status, 200);
  return (await res.json()).entry.id;
}
const names = async () => (await queue('professor')).entries.filter((e) => e.status === 'waiting').map((e) => e.name.displayName);
const mine = async (who) => (await queue(who)).mine;

test('without an open session, everyone sees an empty queue', async () => {
  for (const who of Object.keys(ROLE)) assert.deepEqual(await queue(who), { session: null });
});

test('staff open a session, assistants too; one at a time per course', async () => {
  for (const who of STUDENTS) await refused(await send('POST', '/sessions', who, { mode: 'in_person', place: ROOM }), 403, 'forbidden');
  const first = await open('assistant');
  await refused(await send('POST', '/sessions', 'professor', { mode: 'online', place: LINK }), 409, 'session_open');
  assert.equal(await send('DELETE', at(first), 'ana').then((r) => r.status), 403);
  await expect(await send('DELETE', at(first), 'professor'), 204);
  await expect(await send('DELETE', at(first), 'professor'), 204); // again: nothing changes
  assert.deepEqual(await queue('ana'), { session: null });
  await open('professor', { mode: 'online', place: LINK });
  for (const id of ['0', 'abc', '999999']) await refused(await send('DELETE', at(id), 'professor'), 404, 'not_found');
});

test('a session needs a mode and a place: a room in person, an https link online', async () => {
  const bad = [
    {}, { mode: 'in_person' }, { mode: 'in_person', place: '' }, { mode: 'in_person', place: '   ' },
    { mode: 'in_person', place: 'x'.repeat(151) }, { mode: 'in_person', place: 7 }, { mode: 'outside', place: ROOM },
    { mode: 'online', place: 'meet.example.test/abc' }, { mode: 'online', place: 'http://meet.example.test/abc' },
    { mode: 'online', place: 'javascript:alert(1)' }, { mode: 'online', place: `https://x.test/${'a'.repeat(500)}` },
    { mode: 'online', place: 'https://exa mple.test' },
  ];
  for (const body of bad) await refused(await send('POST', '/sessions', 'professor', body), 400, 'bad_request');
  assert.deepEqual(await queue('professor'), { session: null });
});

test('what a student sees: their own entry, how many wait, the room, and never anyone else', async () => {
  const session = await open();
  await join(session, 'ion', 'long');
  await join(session, 'vera', 'short');
  const view = await queue('ana');
  assert.deepEqual(Object.keys(view).sort(), ['mine', 'session', 'waiting']);
  assert.deepEqual(view.mine, null);
  assert.equal(view.waiting, 2);
  assert.deepEqual(
    { ...view.session, openedAt: typeof view.session.openedAt },
    { id: session, mode: 'in_person', place: ROOM, openedAt: 'string', priorityFolderId: null, maxPasses: 2, noShowMinutes: 5 },
  );
  const text = JSON.stringify(await (await send('GET', '/queue', 'ana')).json());
  for (const other of ['Nume-ion', 'Nume-vera', 'Subiect ion', 'Subiect vera']) assert.ok(!text.includes(other), other);

  const entry = await join(session, 'ana', 'short', 'Examen', 'Cum se punctează proiectul?');
  const { mine: own } = await queue('ana');
  assert.deepEqual({ ...own, joinedAt: typeof own.joinedAt }, {
    id: entry, subject: 'Cum se punctează proiectul?', kind: 'short', folderId: folders.Examen, status: 'waiting',
    joinedAt: 'string', calledAt: null, position: 2, ahead: 1, passedBy: 0, priority: 'short', link: null,
  });
});

test('what staff see: names, subjects and the explanation of each place, in order', async () => {
  const session = await open();
  const ion = await join(session, 'ion', 'long');
  const vera = await join(session, 'vera', 'short', 'Examen');
  const view = await queue('assistant');
  assert.deepEqual(Object.keys(view).sort(), ['entries', 'session', 'waiting']);
  assert.deepEqual(view.entries.map((e) => ({ ...e, joinedAt: typeof e.joinedAt })), [
    {
      id: vera, name: { displayName: 'Nume-vera' }, subject: 'Subiect vera', kind: 'short', folderId: folders.Examen,
      status: 'waiting', joinedAt: 'string', calledAt: null, position: 1, passedBy: 0, priority: 'short',
    },
    {
      id: ion, name: { displayName: 'Nume-ion' }, subject: 'Subiect ion', kind: 'long', folderId: folders.Teme,
      status: 'waiting', joinedAt: 'string', calledAt: null, position: 2, passedBy: 1, priority: null,
    },
  ]);
  assert.ok(!(await (await send('GET', '/queue', 'professor')).text()).includes('example.test'));
});

test('short questions pass long ones, and nobody is passed more than twice', async () => {
  const session = await open();
  await join(session, 'ana', 'long');
  await join(session, 'ion', 'short');
  await join(session, 'vera', 'short');
  await join(session, 'dan', 'short');
  assert.deepEqual(await names(), ['Nume-ion', 'Nume-vera', 'Nume-ana', 'Nume-dan']);
  const ana = await mine('ana');
  assert.deepEqual([ana.position, ana.ahead, ana.passedBy, ana.priority], [3, 2, 2, null]);
});

test('joining: students only, once at a time, with a subject, a kind and a folder of this course', async () => {
  const session = await open();
  const other = await createCourse(pool, { name: 'Alt curs', folders: ['X'] });
  const { rows: [foreign] } = await pool.query('SELECT id FROM folders WHERE course_id = $1', [other.id]);
  for (const who of ['assistant', 'professor']) {
    await refused(await send('POST', at(session, '/entries'), who, { subject: 'S', kind: 'long', folderId: folders.Teme }), 403, 'forbidden');
  }
  const bad = [
    {}, { subject: 'S', kind: 'long' }, { subject: '', kind: 'long', folderId: folders.Teme },
    { subject: 'x'.repeat(151), kind: 'long', folderId: folders.Teme }, { subject: 'S', kind: 'medium', folderId: folders.Teme },
    { subject: 'S', kind: 'long', folderId: foreign.id }, { subject: 'S', kind: 'long', folderId: String(folders.Teme) },
    { subject: 'S\0', kind: 'long', folderId: folders.Teme },
  ];
  for (const body of bad) await refused(await send('POST', at(session, '/entries'), 'ana', body), 400, 'bad_request');
  await join(session, 'ana');
  await refused(await send('POST', at(session, '/entries'), 'ana', { subject: 'S', kind: 'short', folderId: folders.Teme }), 409, 'in_queue');
  for (const id of ['0', 'abc', '999999']) {
    await refused(await send('POST', at(id, '/entries'), 'ion', { subject: 'S', kind: 'long', folderId: folders.Teme }), 404, 'not_found');
  }
  await send('DELETE', at(session), 'professor');
  await refused(await send('POST', at(session, '/entries'), 'ion', { subject: 'S', kind: 'long', folderId: folders.Teme }), 409, 'closed');
});

test('leaving moves nobody back; joining again, or a second visit, is a new arrival at the back', async () => {
  const session = await open();
  await join(session, 'ana', 'long');
  await join(session, 'ion', 'short');
  await join(session, 'vera', 'long');
  assert.deepEqual(await names(), ['Nume-ion', 'Nume-ana', 'Nume-vera']);
  await expect(await send('DELETE', at(session, '/entries/mine'), 'ion'), 204);
  await expect(await send('DELETE', at(session, '/entries/mine'), 'ion'), 204); // again: nothing to leave
  assert.deepEqual(await names(), ['Nume-ana', 'Nume-vera']);
  assert.equal((await mine('ion')).status, 'left');
  await join(session, 'ion', 'long');
  assert.deepEqual(await names(), ['Nume-ana', 'Nume-vera', 'Nume-ion']);

  // A second visit after being seen.
  await callNext(session);
  await expect(await send('PUT', at(session, `/entries/${(await mine('ana')).id}/done`), 'professor'), 204);
  await join(session, 'ana', 'long');
  assert.deepEqual(await names(), ['Nume-vera', 'Nume-ion', 'Nume-ana']);
  await refused(await send('DELETE', at('999999', '/entries/mine'), 'ana'), 404, 'not_found');
});

test('staff can change a question from long to short, and that moves it', async () => {
  const session = await open();
  await join(session, 'ana', 'long');
  const ion = await join(session, 'ion', 'long');
  const path = at(session, `/entries/${ion}/kind`);
  await refused(await send('PUT', path, 'ion', { kind: 'short' }), 403, 'forbidden');
  for (const body of [{}, { kind: 'medium' }]) await refused(await send('PUT', path, 'professor', body), 400, 'bad_request');
  await expect(await send('PUT', path, 'assistant', { kind: 'short' }), 204);
  assert.deepEqual(await names(), ['Nume-ion', 'Nume-ana']);
  assert.equal((await mine('ion')).kind, 'short');
  for (const id of ['0', 'abc', '999999']) await refused(await send('PUT', at(session, `/entries/${id}/kind`), 'professor', { kind: 'short' }), 404, 'not_found');
  await callNext(session);
  await refused(await send('PUT', path, 'professor', { kind: 'long' }), 409, 'not_waiting');
});

test('staff mark one folder as priority: its questions pass like short ones', async () => {
  const session = await open();
  await join(session, 'ana', 'long', 'Teme');
  await join(session, 'ion', 'long', 'Examen');
  const path = at(session, '/priority');
  await refused(await send('PUT', path, 'ana', { folderId: folders.Examen }), 403, 'forbidden');
  const other = await createCourse(pool, { name: 'Alt curs', folders: ['X'] });
  const { rows: [foreign] } = await pool.query('SELECT id FROM folders WHERE course_id = $1', [other.id]);
  for (const body of [{}, { folderId: foreign.id }, { folderId: 'Examen' }]) await refused(await send('PUT', path, 'professor', body), 400, 'bad_request');
  await expect(await send('PUT', path, 'professor', { folderId: folders.Examen }), 204);
  assert.deepEqual(await names(), ['Nume-ion', 'Nume-ana']);
  assert.equal((await queue('ana')).session.priorityFolderId, folders.Examen);
  assert.equal((await mine('ion')).priority, 'folder');
  await expect(await send('PUT', path, 'assistant', { folderId: null }), 204);
  assert.deepEqual(await names(), ['Nume-ana', 'Nume-ion']);
  await refused(await send('PUT', at('999999', '/priority'), 'professor', { folderId: null }), 404, 'not_found');
});

test('calling: the first in order; the link of an online session only to the student called', async () => {
  const session = await open('professor', { mode: 'online', place: LINK });
  const ana = await join(session, 'ana', 'long');
  const ion = await join(session, 'ion', 'short');
  for (const who of ['ana', 'ion', 'vera']) assert.equal((await queue(who)).session.place, null);
  assert.equal((await queue('professor')).session.place, LINK);
  await refused(await send('POST', at(session, '/next'), 'ana'), 403, 'forbidden');

  assert.equal(await callNext(session, 'assistant'), ion);
  const called = await mine('ion');
  assert.deepEqual([called.status, called.position, called.ahead, called.link, typeof called.calledAt], ['called', null, null, LINK, 'string']);
  assert.ok(!JSON.stringify(await queue('ana')).includes('meet.example.test'));
  assert.equal((await mine('ana')).position, 1);
  assert.equal((await queue('professor')).entries[0].status, 'called');

  assert.equal(await callNext(session), ana);
  await refused(await send('POST', at(session, '/next'), 'professor'), 409, 'empty');
  await refused(await send('POST', at('999999', '/next'), 'professor'), 404, 'not_found');
});

test('finishing records how long it took, from the call', async () => {
  const session = await open();
  const ana = await join(session, 'ana');
  const done = at(session, `/entries/${ana}/done`);
  await refused(await send('PUT', done, 'professor'), 409, 'not_called');
  await callNext(session);
  await refused(await send('PUT', done, 'ana'), 403, 'forbidden');
  await pool.query("UPDATE queue_entries SET called_at = called_at - interval '7 minutes'");
  await expect(await send('PUT', done, 'assistant'), 204);
  const { rows: [row] } = await pool.query("SELECT status, round(extract(epoch FROM finished_at - called_at) / 60) AS minutes FROM queue_entries");
  assert.deepEqual([row.status, Number(row.minutes)], ['done', 7]);
  assert.equal((await mine('ana')).status, 'done');
  assert.deepEqual((await queue('professor')).entries, []);
  await refused(await send('PUT', done, 'professor'), 409, 'not_called');
});

// Finished consultations of the course, with set durations (minutes).
async function finished(session, who, kind, minutes) {
  const entry = await join(session, who, kind);
  await pool.query(
    "UPDATE queue_entries SET status = 'done', called_at = now() - make_interval(secs => $2 * 60), finished_at = now() WHERE id = $1",
    [entry, minutes],
  );
}

test('a waiting student sees the estimated wait: the start values until consultations are finished', async () => {
  const session = await open();
  await join(session, 'ana', 'short');
  await join(session, 'ion', 'long');
  await join(session, 'vera', 'long');
  assert.deepEqual((await queue('ana')).estimate, { minutes: 0, basedOn: 0, startMinutes: { short: 5, long: 15 } });
  assert.deepEqual((await queue('vera')).estimate, { minutes: 5 + 15, basedOn: 0, startMinutes: { short: 5, long: 15 } });
});

test('the estimate learns from the finished consultations of the course, per kind', async () => {
  const session = await open();
  await finished(session, 'dan', 'short', 3);
  await finished(session, 'dan', 'long', 10);
  await finished(session, 'dan', 'long', 200); // "Am terminat" forgotten: counts as 60
  // Not durations: someone removed, and a consultation still going on.
  const gone = await join(session, 'dan', 'long');
  await pool.query("UPDATE queue_entries SET status = 'no_show', called_at = now() - interval '2 hours' WHERE id = $1", [gone]);
  await join(session, 'ana', 'short');
  await join(session, 'ion', 'long');
  await join(session, 'vera', 'long');
  assert.deepEqual((await queue('vera')).estimate, { minutes: 3 + 35, basedOn: 3, startMinutes: { short: 5, long: 15 } });

  // Another course's durations do not count.
  const other = await createCourse(pool, { name: 'Alt curs', members: { [people.ana.id]: 'student', [people.professor.id]: 'professor' }, folders: ['Teme'] });
  const res = await request(app.baseUrl, `/api/courses/${other.id}/sessions`, { method: 'POST', cookie: people.professor.cookie, body: { mode: 'in_person', place: ROOM } });
  const otherSession = (await res.json()).session.id;
  const otherFolder = (await pool.query('SELECT id FROM folders WHERE course_id = $1', [other.id])).rows[0].id;
  for (const kind of ['short', 'long']) {
    const joined = await request(app.baseUrl, `/api/courses/${other.id}/sessions/${otherSession}/entries`, {
      method: 'POST', cookie: people.ana.cookie, body: { subject: 'X', kind, folderId: otherFolder },
    });
    if (kind === 'short') {
      await pool.query("UPDATE queue_entries SET status = 'done', called_at = now() - interval '50 minutes', finished_at = now() WHERE id = $1", [(await joined.json()).entry.id]);
    }
  }
  const view = await (await request(app.baseUrl, `/api/courses/${other.id}/queue`, { cookie: people.ana.cookie })).json();
  assert.deepEqual(view.estimate, { minutes: 0, basedOn: 0, startMinutes: { short: 5, long: 15 } });
  assert.deepEqual((await queue('vera')).estimate, { minutes: 3 + 35, basedOn: 3, startMinutes: { short: 5, long: 15 } });
});

test('the estimate is only for the student waiting: none once called, and staff see no durations', async () => {
  const session = await open();
  await finished(session, 'dan', 'short', 3);
  await join(session, 'ana', 'short');
  await callNext(session);
  assert.equal((await queue('ana')).estimate, null);
  assert.equal((await queue('dan')).estimate, null);
  assert.ok(!JSON.stringify(await queue('professor')).includes('estimate'));
});

test('a student called and absent for 5 minutes is removed, and can join again as new', async () => {
  const session = await open();
  const ana = await join(session, 'ana');
  await join(session, 'ion');
  const absent = at(session, `/entries/${ana}/no-show`);
  await refused(await send('PUT', absent, 'professor'), 409, 'not_called');
  await callNext(session);
  await refused(await send('PUT', absent, 'ana'), 403, 'forbidden');
  await refused(await send('PUT', absent, 'professor'), 409, 'too_early');
  await pool.query("UPDATE queue_entries SET called_at = called_at - interval '5 minutes 1 second' WHERE id = $1", [ana]);
  await expect(await send('PUT', absent, 'professor'), 204);
  assert.equal((await mine('ana')).status, 'no_show');
  const { rows: [row] } = await pool.query('SELECT finished_at FROM queue_entries WHERE id = $1', [ana]);
  assert.equal(row.finished_at, null); // no duration for someone who did not come
  await join(session, 'ana', 'long');
  assert.deepEqual(await names(), ['Nume-ion', 'Nume-ana']);
  for (const id of ['0', 'abc', '999999']) await refused(await send('PUT', at(session, `/entries/${id}/no-show`), 'professor'), 404, 'not_found');
});

test('the queue of one course is not reachable from another', async () => {
  const session = await open();
  const ana = await join(session, 'ana');
  const outsider = await createUser(pool, { email: 'x@example.test', role: 'user', displayName: 'X' });
  const other = await createCourse(pool, { name: 'Alt curs', members: { [outsider.id]: 'professor' } });
  const { cookie } = await login(app.baseUrl, outsider.email, outsider.password);
  const there = (method, path) => request(app.baseUrl, `/api/courses/${other.id}${path}`, { method, cookie });
  for (const [method, path] of [['POST', at(session, '/next')], ['DELETE', at(session)], ['PUT', at(session, `/entries/${ana}/done`)]]) {
    await refused(await there(method, path), 404, 'not_found');
  }
  assert.deepEqual(await (await there('GET', '/queue')).json(), { session: null });
  assert.equal((await mine('ana')).status, 'waiting');
});

test('many students joining at the same moment each get one place, in a row', async () => {
  const session = await open();
  const crowd = [];
  for (let i = 0; i < 20; i += 1) {
    const user = await createUser(pool, { email: `s${i}@example.test`, role: 'user', displayName: `S${i}` });
    await pool.query("INSERT INTO course_members (course_id, user_id, role) VALUES ($1, $2, 'student')", [course.id, user.id]);
    crowd.push((await login(app.baseUrl, user.email, user.password)).cookie);
  }
  const body = (i) => ({ subject: `S${i}`, kind: i % 3 ? 'long' : 'short', folderId: folders.Teme });
  const results = await Promise.all(crowd.map((cookie, i) => request(app.baseUrl, `/api/courses/${course.id}${at(session, '/entries')}`, { method: 'POST', cookie, body: body(i) })));
  assert.deepEqual(results.map((r) => r.status), crowd.map(() => 201));
  const { entries } = await queue('professor');
  assert.deepEqual(entries.map((e) => e.position), crowd.map((_, i) => i + 1));
  assert.ok(entries.every((e) => e.passedBy <= 2));

  // One student pressing many times: one entry.
  const twice = await Promise.all(Array.from({ length: 10 }, () => send('POST', at(session, '/entries'), 'ana', body(1))));
  assert.deepEqual(twice.map((r) => r.status).sort(), [201, ...Array(9).fill(409)]);

  // Joining and leaving at once: never more than one active entry each.
  await Promise.all(STUDENTS.flatMap((who) => [
    send('DELETE', at(session, '/entries/mine'), who), send('POST', at(session, '/entries'), who, body(2)),
    send('POST', at(session, '/entries'), who, body(3)), send('DELETE', at(session, '/entries/mine'), who),
  ]));
  const { rows } = await pool.query("SELECT user_id, count(*)::int AS n FROM queue_entries WHERE status IN ('waiting', 'called') GROUP BY user_id HAVING count(*) > 1");
  assert.deepEqual(rows, []);
});

test('two staff calling at the same moment call two different students', async () => {
  for (let round = 0; round < 10; round += 1) {
    const session = await open();
    for (const who of STUDENTS) await join(session, who, round % 2 ? 'short' : 'long');
    const called = await Promise.all([callNext(session, 'professor'), callNext(session, 'assistant')]);
    assert.notEqual(called[0], called[1], `round ${round}`);
    assert.deepEqual((await queue('professor')).entries.filter((e) => e.status === 'called').length, 2);
    await send('DELETE', at(session), 'professor');
  }
});
