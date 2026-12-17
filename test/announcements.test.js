// Announcements (M-01, D-031): staff post them to their course, always named;
// every member reads them, newest first; only the author edits or deletes one.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { migrate, createPool, resetDb, createUser, createCourse, startApp, request, login } from './helpers.js';

let pool;
let app;
let course;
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
  for (const [who, role] of [['student', 'student'], ['professor', 'professor'], ['assistant', 'assistant'], ['outsider', null]]) {
    const user = await createUser(pool, { email: `${who}@example.test`, role: 'user', displayName: `Nume ${who}` });
    people[who] = { ...user, role, cookie: (await login(app.baseUrl, user.email, user.password)).cookie };
    if (role) members[user.id] = role;
  }
  course = await createCourse(pool, { members, folders: ['Teme'] });
});

const path = (suffix = '', courseId = course.id) => `/api/courses/${courseId}/announcements${suffix}`;
const send = (method, url, who, body) => request(app.baseUrl, url, { method, cookie: people[who]?.cookie, body });
async function post(who, body = 'Laboratorul se mută în **E-204**.') {
  const res = await send('POST', path(), who, { body });
  assert.equal(res.status, 201, who);
  return (await res.json()).announcement.id;
}
const list = async (who) => {
  const res = await send('GET', path(), who);
  assert.equal(res.status, 200, who);
  return (await res.json()).announcements;
};

test('the professor and the assistants post; every member reads, named, newest first, as a tree', async () => {
  const first = await post('professor');
  const second = await post('assistant', 'Consultațiile încep la `10:00`.');
  for (const who of ['student', 'professor', 'assistant']) {
    const announcements = await list(who);
    assert.deepEqual(announcements.map((a) => a.id), [second, first], who);
    const [byAssistant, byProfessor] = announcements;
    assert.equal(byProfessor.authorRole, 'professor');
    assert.equal(byAssistant.authorRole, 'assistant');
    assert.deepEqual(byProfessor.author, who === 'professor' ? null : { displayName: 'Nume professor' }, who);
    assert.equal(byProfessor.mine, who === 'professor');
    assert.equal(byProfessor.anonymity, 'public');
    assert.ok(Array.isArray(byProfessor.body), 'markdown as a tree, never HTML (D-015)');
    assert.ok(!JSON.stringify(byProfessor.body).includes('<strong>'));
    assert.ok(byProfessor.createdAt);
  }
});

test('a student cannot post', async () => {
  const res = await send('POST', path(), 'student', { body: 'Anunț' });
  assert.equal(res.status, 403);
  assert.deepEqual(await res.json(), { error: 'staff_only' });
  assert.deepEqual(await list('student'), []);
});

test('an empty, missing or too long text is refused', async () => {
  for (const body of [{}, { body: '' }, { body: '   ' }, { body: 7 }, { body: 'x'.repeat(10_001) }]) {
    const res = await send('POST', path(), 'professor', body);
    assert.equal(res.status, 400, JSON.stringify(body).slice(0, 40));
  }
  assert.deepEqual(await list('professor'), []);
});

test('only the author edits an announcement, and reads its markdown back', async () => {
  const id = await post('professor', 'Text **vechi**');
  const source = await send('GET', path(`/${id}/source`), 'professor');
  assert.deepEqual(await source.json(), { source: 'Text **vechi**' });
  for (const who of ['assistant', 'student']) {
    assert.equal((await send('GET', path(`/${id}/source`), who)).status, 404, who);
    const res = await send('PUT', path(`/${id}`), who, { body: 'Altul' });
    assert.equal(res.status, 403, who);
    assert.deepEqual(await res.json(), { error: 'not_author' });
  }
  assert.equal((await send('PUT', path(`/${id}`), 'professor', { body: '' })).status, 400);
  assert.equal((await send('PUT', path(`/${id}`), 'professor', { body: 'Text nou' })).status, 204);
  const [announcement] = await list('student');
  assert.ok(JSON.stringify(announcement.body).includes('Text nou'));
});

test('only the author deletes an announcement', async () => {
  const id = await post('assistant');
  for (const who of ['professor', 'student']) {
    const res = await send('DELETE', path(`/${id}`), who);
    assert.equal(res.status, 403, who);
    assert.deepEqual(await res.json(), { error: 'not_author' });
  }
  assert.equal((await list('student')).length, 1);
  assert.equal((await send('DELETE', path(`/${id}`), 'assistant')).status, 204);
  assert.deepEqual(await list('student'), []);
  assert.equal((await send('DELETE', path(`/${id}`), 'assistant')).status, 404);
});

test('members only; an announcement of another course is not found', async () => {
  const id = await post('professor');
  assert.equal((await send('GET', path(), 'outsider')).status, 404);
  assert.equal((await send('GET', path(), undefined)).status, 401);
  const other = await createCourse(pool, { members: { [people.professor.id]: 'professor' }, folders: ['Teme'] });
  for (const [method, suffix] of [['PUT', `/${id}`], ['DELETE', `/${id}`], ['GET', `/${id}/source`]]) {
    const res = await send(method, path(suffix, other.id), 'professor', method === 'PUT' ? { body: 'X' } : undefined);
    assert.equal(res.status, 404, `${method} ${suffix}`);
  }
  assert.equal((await list('professor')).length, 1);
  assert.deepEqual(await (await send('GET', path('', other.id), 'professor')).json(), { announcements: [] });
});
