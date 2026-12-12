// Questions: create, list, read (C-001). Who sees the author: authorship.test.js
// and no-leak.test.js.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { migrate, createPool, resetDb, createUser, createCourse, startApp, request, login } from './helpers.js';

let pool;
let app;
let course;
let folders;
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
  for (const role of ['student', 'assistant', 'professor']) {
    const user = await createUser(pool, { email: `${role}@example.test`, role: 'user', displayName: `Nume ${role}` });
    people[role] = { ...user, cookie: (await login(app.baseUrl, user.email, user.password)).cookie };
  }
  course = await createCourse(pool, {
    members: Object.fromEntries(Object.entries(people).map(([role, { id }]) => [id, role])), folders: ['Teme', 'Examen'],
  });
  folders = (await pool.query('SELECT id FROM folders ORDER BY position')).rows.map((f) => f.id);
});

const url = (path = '') => `/api/courses/${course.id}/questions${path}`;
const get = (path, who = 'student') => request(app.baseUrl, url(path), { cookie: people[who].cookie });
const ask = (overrides = {}, who = 'student') => request(app.baseUrl, url(), {
  method: 'POST',
  cookie: people[who].cookie,
  body: { title: 'Cum pornesc testele?', body: 'Am rulat `npm test`.', folderId: folders[0], anonymity: 'public', ...overrides },
});
const count = async () => (await pool.query('SELECT count(*)::int AS n FROM questions')).rows[0].n;

test('a student asks a question and reads it back', async () => {
  const res = await ask({ title: '  Cum pornesc \n testele? ', anonymity: 'anonymous_to_classmates' });
  assert.equal(res.status, 201);
  const { question: { id } } = await res.json();

  const read = await get(`/${id}`);
  assert.equal(read.status, 200);
  const { question } = await read.json();
  assert.ok(Math.abs(Date.now() - Date.parse(question.createdAt)) < 60_000);
  delete question.createdAt;
  assert.deepEqual(question, {
    id, title: 'Cum pornesc testele?', folderId: folders[0],
    mine: true, author: null, anonymity: 'anonymous_to_classmates',
    body: [{ type: 'paragraph', children: [
      { type: 'text', value: 'Am rulat ' }, { type: 'inlineCode', value: 'npm test' }, { type: 'text', value: '.' }] }],
  });
});

test('the list is newest first, without bodies, and filters by folder', async () => {
  await ask({ title: 'Prima' });
  await ask({ title: 'A doua', folderId: folders[1] });
  await ask({ title: 'A treia' });
  const { questions } = await (await get('')).json();
  assert.deepEqual(questions.map((q) => q.title), ['A treia', 'A doua', 'Prima']);
  assert.deepEqual(Object.keys(questions[0]).sort(), ['anonymity', 'author', 'createdAt', 'folderId', 'id', 'mine', 'title']);

  const filtered = await (await get(`?folder=${folders[1]}`)).json();
  assert.deepEqual(filtered.questions.map((q) => q.title), ['A doua']);
  assert.deepEqual(await (await get('?folder=999999')).json(), { questions: [] });
  for (const bad of ['abc', '', '0', `${folders[0]}&folder=${folders[1]}`]) {
    assert.equal((await get(`?folder=${bad}`)).status, 400, bad);
  }
});

test('the author comes from the session; an author in the body is ignored', async () => {
  assert.equal((await ask({ authorId: people.professor.id, author_id: people.professor.id })).status, 201);
  assert.equal((await pool.query('SELECT author_id FROM questions')).rows[0].author_id, people.student.id);
});

test('a student must choose the anonymity level: no level is a 400, never public by default', async () => {
  for (const anonymity of [undefined, null, '', 'Public', 'staff', ['public'], 1]) {
    const res = await ask({ anonymity });
    assert.equal(res.status, 400, JSON.stringify(anonymity));
    assert.deepEqual(await res.json(), { error: 'bad_request' });
  }
  assert.equal(await count(), 0);
});

test('staff questions are always public: anonymous is refused, not silently published', async () => {
  for (const who of ['assistant', 'professor']) {
    for (const anonymity of ['anonymous_to_classmates', 'anonymous_to_professor']) {
      const res = await ask({ anonymity }, who);
      assert.equal(res.status, 400);
      assert.deepEqual(await res.json(), { error: 'staff_not_anonymous' });
    }
  }
  assert.equal(await count(), 0);
  assert.equal((await ask({ anonymity: undefined }, 'professor')).status, 201);
  assert.equal((await ask({ anonymity: 'public' }, 'assistant')).status, 201);
  const { questions } = await (await get('')).json();
  assert.deepEqual(questions.map((q) => q.author.displayName), ['Nume assistant', 'Nume professor']);
});

test('a malformed question is a 400 and saves nothing', async () => {
  const bad = [
    { title: undefined }, { title: ' \n ' }, { title: 'a'.repeat(151) }, { title: 'a\u0000b' }, { title: ['x'] },
    { body: undefined }, { body: ' \n ' }, { body: 'a'.repeat(10_001) }, { body: 'a\u0000b' }, { body: {} },
    { folderId: undefined }, { folderId: 0 }, { folderId: 1.5 }, { folderId: 'x' }, { folderId: 2 ** 40 }, { folderId: 999_999 },
  ];
  for (const overrides of bad) {
    const res = await ask(overrides);
    assert.equal(res.status, 400, JSON.stringify(overrides).slice(0, 60));
    assert.deepEqual(await res.json(), { error: 'bad_request' });
  }
  assert.equal(await count(), 0);
  assert.equal((await ask({ title: 'ă'.repeat(150), body: 'ă'.repeat(10_000) })).status, 201);
});

test('a folder of another course is refused, by the route and by the database', async () => {
  await createCourse(pool, { name: 'Alt curs', folders: ['Alt folder'] });
  const other = (await pool.query("SELECT id FROM folders WHERE name = 'Alt folder'")).rows[0].id;
  assert.equal((await ask({ folderId: other })).status, 400);
  await assert.rejects(pool.query(
    `INSERT INTO questions (course_id, folder_id, author_id, anonymity, title, body) VALUES ($1, $2, $3, 'public', 't', 'b')`,
    [course.id, other, people.student.id],
  ), /foreign key constraint/);
});

test('a question is reachable only through its own course', async () => {
  const { question: { id } } = await (await ask()).json();
  const other = await createCourse(pool, { name: 'Alt curs', members: { [people.student.id]: 'student' } });
  const cookie = people.student.cookie;
  const res = await request(app.baseUrl, `/api/courses/${other.id}/questions/${id}`, { cookie });
  assert.equal(res.status, 404);
  assert.deepEqual(await res.json(), { error: 'not_found' });
  assert.deepEqual(await (await request(app.baseUrl, `/api/courses/${other.id}/questions`, { cookie })).json(), { questions: [] });
  for (const bad of ['/999999', '/abc', '/0', '/99999999999999']) assert.equal((await get(bad)).status, 404, bad);
});

test('the database refuses an unknown anonymity level', async () => {
  await assert.rejects(pool.query(
    `INSERT INTO questions (course_id, folder_id, author_id, anonymity, title, body) VALUES ($1, $2, $3, 'secret', 't', 'b')`,
    [course.id, folders[0], people.student.id],
  ), /check constraint/);
});
