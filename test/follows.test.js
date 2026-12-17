// Following a question (M-02, D-030): students only, not their own question nor a
// duplicate, and nobody learns who follows or how many (C-001).
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { migrate, createPool, resetDb, createUser, createCourse, startApp, request, login } from './helpers.js';

let pool;
let app;
let course;
let questionId;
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
  for (const [who, role] of [['author', 'student'], ['ana', 'student'], ['dan', 'student'], ['professor', 'professor'], ['assistant', 'assistant'], ['outsider', null]]) {
    const user = await createUser(pool, { email: `${who}@example.test`, role: 'user', displayName: `Nume ${who}` });
    people[who] = { ...user, cookie: (await login(app.baseUrl, user.email, user.password)).cookie };
    if (role) members[user.id] = role;
  }
  course = await createCourse(pool, { members, folders: ['Teme'] });
  questionId = await newQuestion();
});

async function newQuestion(mergedInto = null) {
  const { rows } = await pool.query(
    `INSERT INTO questions (course_id, folder_id, author_id, anonymity, title, body, merged_into)
     SELECT course_id, id, $2, 'anonymous_to_professor', 'Titlu', 'Text', $3 FROM folders WHERE course_id = $1 RETURNING id`,
    [course.id, people.author.id, mergedInto],
  );
  return rows[0].id;
}

const send = (method, path, who) => request(app.baseUrl, path, { method, cookie: people[who].cookie });
const questionPath = (id = questionId) => `/api/courses/${course.id}/questions/${id}`;
const follow = async (method, who, id = questionId) => {
  const res = await send(method, `${questionPath(id)}/follow`, who);
  return { status: res.status, body: await res.json() };
};
const following = async (who, id = questionId) => (await (await send('GET', questionPath(id), who)).json()).question.following;
const followers = async () => (await pool.query('SELECT user_id FROM question_follows ORDER BY user_id')).rows.map((row) => row.user_id);

test('a student follows once, sees it on the question, and can stop following', async () => {
  assert.equal(await following('ana'), false);
  assert.deepEqual(await follow('PUT', 'ana'), { status: 200, body: { following: true } });
  assert.deepEqual(await follow('PUT', 'ana'), { status: 200, body: { following: true } });
  assert.equal(await following('ana'), true);
  assert.deepEqual(await followers(), [people.ana.id]);
  assert.deepEqual(await follow('DELETE', 'ana'), { status: 200, body: { following: false } });
  assert.deepEqual(await follow('DELETE', 'ana'), { status: 200, body: { following: false } });
  assert.equal(await following('ana'), false);
  assert.deepEqual(await followers(), []);
});

test('the same follow sent many times at once is saved once', async () => {
  const results = await Promise.all(Array.from({ length: 5 }, () => follow('PUT', 'ana')));
  assert.ok(results.every(({ status }) => status === 200));
  assert.deepEqual(await followers(), [people.ana.id]);
});

test('nobody sees who follows or how many: each sees only their own', async () => {
  await follow('PUT', 'ana');
  for (const who of ['author', 'dan', 'professor', 'assistant']) {
    assert.equal(await following(who), false, who);
    const text = JSON.stringify(await (await send('GET', questionPath(), who)).json());
    assert.ok(!text.includes('follower'), who);
  }
});

test('not one\'s own question: its author already gets its emails', async () => {
  assert.deepEqual(await follow('PUT', 'author'), { status: 403, body: { error: 'own_question' } });
  assert.deepEqual(await followers(), []);
});

test('staff cannot follow: they see every waiting question elsewhere', async () => {
  for (const who of ['professor', 'assistant']) {
    assert.deepEqual(await follow('PUT', who), { status: 403, body: { error: 'students_only' } }, who);
  }
  assert.deepEqual(await followers(), []);
});

test('a duplicate takes no new follower, but one who followed it can stop (D-019)', async () => {
  const duplicate = await newQuestion(questionId);
  assert.deepEqual(await follow('PUT', 'ana', duplicate), { status: 409, body: { error: 'merged' } });
  // Followed before the merge: nobody is moved to the earlier question.
  await pool.query('INSERT INTO question_follows (question_id, user_id) VALUES ($1, $2)', [duplicate, people.dan.id]);
  assert.equal(await following('dan', duplicate), true);
  assert.equal(await following('dan'), false);
  assert.deepEqual(await follow('DELETE', 'dan', duplicate), { status: 200, body: { following: false } });
  assert.deepEqual(await followers(), []);
});

test('outside the course, or a question of another course: not found', async () => {
  assert.equal((await follow('PUT', 'outsider')).status, 404);
  const other = await createCourse(pool, { members: { [people.ana.id]: 'student' }, folders: ['Teme'] });
  const res = await send('PUT', `/api/courses/${other.id}/questions/${questionId}/follow`, 'ana');
  assert.equal(res.status, 404);
  assert.deepEqual(await followers(), []);
});

test('without a session: 401', async () => {
  const res = await request(app.baseUrl, `${questionPath()}/follow`, { method: 'PUT' });
  assert.equal(res.status, 401);
});

test('deleting the user or the question deletes the follow', async () => {
  await follow('PUT', 'ana');
  await follow('PUT', 'dan');
  // A member is taken out of the course before the account is deleted.
  await pool.query('DELETE FROM course_members WHERE user_id = $1', [people.ana.id]);
  await pool.query('DELETE FROM users WHERE id = $1', [people.ana.id]);
  assert.deepEqual(await followers(), [people.dan.id]);
  await pool.query('DELETE FROM questions WHERE id = $1', [questionId]);
  assert.deepEqual(await followers(), []);
});
