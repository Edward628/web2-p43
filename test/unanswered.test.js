// The page of unanswered questions (M-05 S2, D-024): staff only, oldest first,
// with the SLA of 48 hours said by the server.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { migrate, createPool, resetDb, createUser, createCourse, startApp, request, login } from './helpers.js';

let pool;
let app;
let course;
let other;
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
  for (const [who, role] of [['author', 'student'], ['ana', 'student'], ['assistant', 'assistant'], ['professor', 'professor'], ['outsider', null]]) {
    const user = await createUser(pool, { email: `${who}@example.test`, role: 'user', displayName: `Nume ${who}` });
    people[who] = { ...user, role, cookie: (await login(app.baseUrl, user.email, user.password)).cookie };
    if (role) members[user.id] = role;
  }
  course = await createCourse(pool, { members, folders: ['Teme'] });
  other = await createCourse(pool, { name: 'Alt curs', members: { [people.author.id]: 'student', [people.outsider.id]: 'professor' }, folders: ['Teme'] });
});

// minutesAgo: when it was asked.
async function ask(title, minutesAgo, courseId = course.id) {
  const { rows } = await pool.query(
    `INSERT INTO questions (course_id, folder_id, author_id, anonymity, title, body, created_at)
     SELECT course_id, id, $2, 'anonymous_to_professor', $3, 'Text', now() - make_interval(mins => $4)
     FROM folders WHERE course_id = $1 RETURNING id`,
    [courseId, people.author.id, title, minutesAgo],
  );
  return rows[0].id;
}
async function answer(questionId, who, { validated = false } = {}) {
  await pool.query(
    `INSERT INTO answers (question_id, author_id, author_role, anonymity, body, validated_at)
     VALUES ($1, $2, $3, 'public', 'Răspuns', CASE WHEN $4 THEN now() END)`,
    [questionId, people[who].id, people[who].role, validated],
  );
}
const get = (who, courseId = course.id) => request(app.baseUrl, `/api/courses/${courseId}/unanswered`, { cookie: people[who].cookie });
async function unanswered(who = 'professor') {
  const res = await get(who);
  assert.equal(res.status, 200);
  return res.json();
}

test('only staff see it: a student gets 403, someone outside the course 404', async () => {
  for (const who of ['assistant', 'professor']) assert.equal((await get(who)).status, 200, who);
  assert.deepEqual(await (await get('ana')).json(), { error: 'forbidden' });
  assert.equal((await get('ana')).status, 403);
  assert.equal((await get('outsider')).status, 404);
  assert.equal((await request(app.baseUrl, `/api/courses/${course.id}/unanswered`)).status, 401);
});

test('the unanswered questions, oldest first, with the SLA of 48 hours', async () => {
  await ask('Nouă', 60);
  await ask('Veche', 3 * 24 * 60);
  const answered = await ask('Cu răspuns de la asistent', 5 * 24 * 60);
  await answer(answered, 'assistant');
  const byStudent = await ask('Doar un coleg', 30 * 60);
  await answer(byStudent, 'ana');
  const { slaHours, questions } = await unanswered();
  assert.equal(slaHours, 48);
  assert.deepEqual(questions.map((q) => q.title), ['Veche', 'Doar un coleg', 'Nouă']);
});

test('48 hours: not past at 47 h 59 min, past at 48 h; the minutes left, negative once past', async () => {
  await ask('Aproape', 47 * 60 + 59);
  await ask('Gata', 48 * 60 + 1);
  const { questions } = await unanswered();
  const [late, almost] = questions;
  assert.equal(late.title, 'Gata');
  assert.equal(late.overdue, true);
  assert.equal(late.dueInMinutes, -1);
  assert.equal(almost.overdue, false);
  assert.equal(almost.dueInMinutes, 1);
  for (const q of questions) assert.equal(new Date(q.dueAt) - new Date(q.createdAt), 48 * 3600 * 1000);
});

test('a validated answer, or a staff answer on a duplicate, takes a question off; duplicates are not listed', async () => {
  const validated = await ask('Validată', 100);
  await answer(validated, 'ana', { validated: true });
  const earlier = await ask('Mai veche', 90);
  const duplicate = await ask('Duplicat', 80);
  await pool.query('UPDATE questions SET merged_into = $2 WHERE id = $1', [duplicate, earlier]);
  const alone = await ask('Singură', 70);
  const duplicateOfAlone = await ask('Duplicat fără răspuns', 60);
  await pool.query('UPDATE questions SET merged_into = $2 WHERE id = $1', [duplicateOfAlone, alone]);
  await answer(duplicate, 'professor');
  assert.deepEqual((await unanswered()).questions.map((q) => q.title), ['Singură']);
});

test('only this course; the author fields as in the list (staff do not see an author hidden from them)', async () => {
  await ask('În alt curs', 10, other.id);
  await ask('Aici', 10);
  const { questions } = await unanswered('assistant');
  assert.deepEqual(questions.map((q) => q.title), ['Aici']);
  assert.equal(questions[0].author, null);
  assert.equal(questions[0].anonymity, null);
});
