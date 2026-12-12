// Comments on answers: write and read (C-001). Who sees the author:
// authorship.test.js and no-leak.test.js.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { migrate, createPool, resetDb, createUser, createCourse, startApp, request, login } from './helpers.js';

const ROLES = ['student', 'assistant', 'professor'];
let pool;
let app;
let course;
let questionId;
let answerId;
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
  for (const role of ROLES) {
    const user = await createUser(pool, { email: `${role}@example.test`, role: 'user', displayName: `Nume ${role}` });
    people[role] = { ...user, cookie: (await login(app.baseUrl, user.email, user.password)).cookie };
  }
  course = await createCourse(pool, {
    members: Object.fromEntries(Object.entries(people).map(([role, { id }]) => [id, role])), folders: ['Teme'],
  });
  questionId = await newQuestion();
  answerId = await newAnswer();
});

async function newQuestion() {
  const { rows } = await pool.query(
    `INSERT INTO questions (course_id, folder_id, author_id, anonymity, title, body)
     SELECT course_id, id, $2, 'public', 'Titlu', 'Text' FROM folders WHERE course_id = $1 RETURNING id`,
    [course.id, people.student.id],
  );
  return rows[0].id;
}
async function newAnswer() {
  const { rows } = await pool.query(
    "INSERT INTO answers (question_id, author_id, author_role, anonymity, body) VALUES ($1, $2, 'professor', 'public', 'R') RETURNING id",
    [questionId, people.professor.id],
  );
  return rows[0].id;
}

const inCourse = (path) => `/api/courses/${course.id}${path}`;
const send = (method, path, who, body) => request(app.baseUrl, path, { method, cookie: people[who].cookie, body });
const comment = (overrides = {}, who = 'student') => send('POST', inCourse(`/questions/${questionId}/answers/${answerId}/comments`), who, {
  body: 'Acum merge, mulțumesc!', ...(who === 'student' ? { anonymity: 'public' } : {}), ...overrides,
});
const read = async (who = 'student') => (await (await send('GET', inCourse(`/questions/${questionId}/comments`), who)).json()).comments;
const count = async () => (await pool.query('SELECT count(*)::int AS n FROM comments')).rows[0].n;

test('a student comments on an answer and reads the comment back, as plain text', async () => {
  const res = await comment({ body: '**nu** e <b>markdown</b>\nrândul 2', anonymity: 'anonymous_to_classmates' });
  assert.equal(res.status, 201);
  const { comment: { id } } = await res.json();
  const [found, ...others] = await read();
  assert.equal(others.length, 0);
  assert.ok(Math.abs(Date.now() - Date.parse(found.createdAt)) < 60_000);
  delete found.createdAt;
  assert.deepEqual(found, {
    id, answerId, body: '**nu** e <b>markdown</b>\nrândul 2', mine: true, author: null, anonymity: 'anonymous_to_classmates',
  });
});

test('the comments of all the answers of one question, oldest first', async () => {
  const first = answerId;
  await comment({ body: 'unu' });
  answerId = await newAnswer();
  await comment({ body: 'doi' }, 'professor');
  const second = answerId;
  answerId = first;
  await comment({ body: 'trei' }, 'assistant');
  assert.deepEqual((await read()).map((c) => [c.answerId, c.body, c.author?.displayName]), [
    [first, 'unu', undefined], [second, 'doi', 'Nume professor'], [first, 'trei', 'Nume assistant'],
  ]);
  questionId = await newQuestion();
  assert.deepEqual(await read(), []);
});

test('the author comes from the session; a student must choose the level; staff are always named', async () => {
  for (const anonymity of [undefined, null, '', 'Public', ['public']]) {
    const res = await comment({ anonymity });
    assert.equal(res.status, 400, JSON.stringify(anonymity));
    assert.deepEqual(await res.json(), { error: 'bad_request' });
  }
  for (const who of ['assistant', 'professor']) {
    const res = await comment({ anonymity: 'anonymous_to_professor' }, who);
    assert.equal(res.status, 400);
    assert.deepEqual(await res.json(), { error: 'staff_not_anonymous' });
  }
  assert.equal(await count(), 0);
  assert.equal((await comment({ authorId: people.professor.id })).status, 201);
  assert.equal((await pool.query('SELECT author_id FROM comments')).rows[0].author_id, people.student.id);
});

test('a malformed comment is a 400 and saves nothing; the limit is 1,000 characters', async () => {
  for (const body of [undefined, '', ' \n ', 'a'.repeat(1001), 'a\u0000b', {}, 5]) {
    const res = await comment({ body });
    assert.equal(res.status, 400, JSON.stringify(body)?.slice(0, 40));
    assert.deepEqual(await res.json(), { error: 'bad_request' });
  }
  assert.equal(await count(), 0);
  assert.equal((await comment({ body: 'ă'.repeat(1000) })).status, 201);
});

test('an answer is commented on only through its own question and course', async () => {
  const otherQuestion = await newQuestion();
  const other = await createCourse(pool, { name: 'Alt curs', members: { [people.professor.id]: 'professor' } });
  const wrong = [
    inCourse(`/questions/${otherQuestion}/answers/${answerId}/comments`),
    `/api/courses/${other.id}/questions/${questionId}/answers/${answerId}/comments`,
    ...['999999', 'abc', '0', '99999999999999'].map((bad) => inCourse(`/questions/${questionId}/answers/${bad}/comments`)),
  ];
  for (const path of wrong) {
    const res = await send('POST', path, 'professor', { body: 'Text' });
    assert.equal(res.status, 404, path);
    assert.deepEqual(await res.json(), { error: 'not_found' });
  }
  assert.equal(await count(), 0);
  for (const path of [`/api/courses/${other.id}/questions/${questionId}/comments`, inCourse('/questions/999999/comments'), inCourse('/questions/abc/comments')]) {
    assert.equal((await send('GET', path, 'professor')).status, 404, path);
  }
});

test('the database refuses an unknown level and a comment that is too long', async () => {
  for (const [anonymity, body] of [['secret', 'b'], ['public', 'a'.repeat(1001)], ['public', '']]) {
    await assert.rejects(pool.query(
      'INSERT INTO comments (answer_id, author_id, anonymity, body) VALUES ($1, $2, $3, $4)', [answerId, people.student.id, anonymity, body],
    ), /check constraint/);
  }
});
