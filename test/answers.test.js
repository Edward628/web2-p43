// Answers: write, read, validate, count (C-001). Who sees the author:
// authorship.test.js and no-leak.test.js.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { migrate, createPool, resetDb, createUser, createCourse, startApp, request, login } from './helpers.js';

const ROLES = ['student', 'assistant', 'professor'];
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
  for (const role of ROLES) {
    const user = await createUser(pool, { email: `${role}@example.test`, role: 'user', displayName: `Nume ${role}` });
    people[role] = { ...user, cookie: (await login(app.baseUrl, user.email, user.password)).cookie };
  }
  course = await createCourse(pool, {
    members: Object.fromEntries(Object.entries(people).map(([role, { id }]) => [id, role])), folders: ['Teme'],
  });
  questionId = await newQuestion();
});

async function newQuestion() {
  const { rows } = await pool.query(
    `INSERT INTO questions (course_id, folder_id, author_id, anonymity, title, body)
     SELECT course_id, id, $2, 'public', 'Titlu', 'Text' FROM folders WHERE course_id = $1 RETURNING id`,
    [course.id, people.student.id],
  );
  return rows[0].id;
}

const inCourse = (path) => `/api/courses/${course.id}${path}`;
const url = (path = '') => inCourse(`/questions/${questionId}/answers${path}`);
const send = (method, path, who, body) => request(app.baseUrl, path, { method, cookie: people[who].cookie, body });
const reply = (overrides = {}, who = 'student') => send('POST', url(), who, {
  body: 'Rulează `npm ci`.', ...(who === 'student' ? { anonymity: 'public' } : {}), ...overrides,
});
const newAnswer = async (...args) => (await (await reply(...args)).json()).answer.id;
const read = async (who = 'student') => (await (await send('GET', url(), who)).json()).answers;
const count = async () => (await pool.query('SELECT count(*)::int AS n FROM answers')).rows[0].n;

test('a student answers and reads the answer back', async () => {
  const res = await reply({ anonymity: 'anonymous_to_classmates' });
  assert.equal(res.status, 201);
  const { answer: { id } } = await res.json();
  const [answer, ...others] = await read();
  assert.equal(others.length, 0);
  assert.ok(Math.abs(Date.now() - Date.parse(answer.createdAt)) < 60_000);
  delete answer.createdAt;
  assert.deepEqual(answer, {
    id, authorRole: 'student', validated: false, mine: true, author: null, anonymity: 'anonymous_to_classmates',
    body: [{ type: 'paragraph', children: [
      { type: 'text', value: 'Rulează ' }, { type: 'inlineCode', value: 'npm ci' }, { type: 'text', value: '.' }] }],
  });
});

test('answers are oldest first, each with the role of its author', async () => {
  const ids = [];
  for (const who of ROLES) ids.push(await newAnswer({}, who));
  const answers = await read();
  assert.deepEqual(answers.map((a) => a.id), ids);
  assert.deepEqual(answers.map((a) => a.authorRole), ROLES);
  assert.deepEqual(answers.map((a) => a.author), [null, { displayName: 'Nume assistant' }, { displayName: 'Nume professor' }]);
});

// Otherwise a student who becomes an assistant would show up, alone, as the
// author of their old anonymous answers.
test('an answer keeps the role its author had when writing it', async () => {
  await newAnswer({ anonymity: 'anonymous_to_professor' });
  await pool.query("UPDATE course_members SET role = 'assistant' WHERE user_id = $1", [people.student.id]);
  const [answer] = await read('professor');
  assert.equal(answer.authorRole, 'student');
  assert.equal(answer.author, null);
});

test('the author and the role come from the session; those in the body are ignored', async () => {
  assert.equal((await reply({ authorId: people.professor.id, authorRole: 'professor', validated: true })).status, 201);
  const { rows } = await pool.query('SELECT author_id, author_role, validated_at FROM answers');
  assert.deepEqual(rows, [{ author_id: people.student.id, author_role: 'student', validated_at: null }]);
});

test('a student must choose the level; staff answers are always public', async () => {
  for (const anonymity of [undefined, null, '', 'Public', ['public']]) {
    const res = await reply({ anonymity });
    assert.equal(res.status, 400, JSON.stringify(anonymity));
    assert.deepEqual(await res.json(), { error: 'bad_request' });
  }
  for (const who of ['assistant', 'professor']) {
    const res = await reply({ anonymity: 'anonymous_to_classmates' }, who);
    assert.equal(res.status, 400);
    assert.deepEqual(await res.json(), { error: 'staff_not_anonymous' });
  }
  assert.equal(await count(), 0);
});

test('a malformed answer is a 400 and saves nothing', async () => {
  for (const body of [undefined, '', ' \n ', 'a'.repeat(10_001), 'a\u0000b', {}, 5]) {
    const res = await reply({ body });
    assert.equal(res.status, 400, JSON.stringify(body)?.slice(0, 40));
    assert.deepEqual(await res.json(), { error: 'bad_request' });
  }
  assert.equal(await count(), 0);
  assert.equal((await reply({ body: 'ă'.repeat(10_000) })).status, 201);
});

test('only the professor validates; several answers can be validated, and it can be undone', async () => {
  const first = await newAnswer();
  const second = await newAnswer({}, 'assistant');
  for (const who of ['student', 'assistant']) {
    for (const method of ['PUT', 'DELETE']) {
      const res = await send(method, url(`/${first}/validation`), who);
      assert.equal(res.status, 403, `${method} as ${who}`);
      assert.deepEqual(await res.json(), { error: 'forbidden' });
    }
  }
  const validated = async () => (await read()).map((a) => a.validated);
  assert.deepEqual(await validated(), [false, false]);
  for (const id of [first, second, first]) { // the second time changes nothing
    assert.equal((await send('PUT', url(`/${id}/validation`), 'professor')).status, 204);
  }
  assert.deepEqual(await validated(), [true, true]);
  for (let i = 0; i < 2; i += 1) {
    assert.equal((await send('DELETE', url(`/${first}/validation`), 'professor')).status, 204);
  }
  assert.deepEqual(await validated(), [false, true]);
});

test('an answer is reachable only through its own question and course', async () => {
  const id = await newAnswer();
  const otherQuestion = await newQuestion();
  const other = await createCourse(pool, { name: 'Alt curs', members: { [people.professor.id]: 'professor' } });
  const wrong = [
    inCourse(`/questions/${otherQuestion}/answers/${id}/validation`),
    `/api/courses/${other.id}/questions/${questionId}/answers/${id}/validation`,
    ...['999999', 'abc', '0', '99999999999999'].map((bad) => url(`/${bad}/validation`)),
  ];
  for (const path of wrong) {
    for (const method of ['PUT', 'DELETE']) {
      const res = await send(method, path, 'professor');
      assert.equal(res.status, 404, `${method} ${path}`);
      assert.deepEqual(await res.json(), { error: 'not_found' });
    }
  }
  assert.equal((await read())[0].validated, false);

  for (const path of [`/api/courses/${other.id}/questions/${questionId}/answers`, inCourse('/questions/999999/answers'), inCourse('/questions/abc/answers')]) {
    for (const [method, body] of [['GET'], ['POST', { body: 'Text' }]]) {
      const res = await send(method, path, 'professor', body);
      assert.equal(res.status, 404, `${method} ${path}`);
      assert.deepEqual(await res.json(), { error: 'not_found' });
    }
  }
  assert.equal(await count(), 1);
});

test('answer counts: the questions of this course that have answers', async () => {
  const counts = async (courseId = course.id) => (
    await (await send('GET', `/api/courses/${courseId}/answer-counts`, 'professor')).json()).answerCounts;
  assert.deepEqual(await counts(), []);
  const first = questionId;
  const id = await newAnswer();
  await newAnswer({ anonymity: 'anonymous_to_professor' });
  questionId = await newQuestion();
  await newAnswer({}, 'assistant');
  assert.deepEqual(await counts(), [
    { questionId: first, count: 2, validated: false }, { questionId, count: 1, validated: false },
  ]);
  const second = questionId;
  questionId = first;
  await send('PUT', url(`/${id}/validation`), 'professor');
  assert.deepEqual(await counts(), [
    { questionId: first, count: 2, validated: true }, { questionId: second, count: 1, validated: false },
  ]);
  const other = await createCourse(pool, { name: 'Alt curs', members: { [people.professor.id]: 'professor' } });
  assert.deepEqual(await counts(other.id), []);
});

test('the database refuses an unknown level or role and an anonymous staff answer', async () => {
  for (const [role, anonymity] of [['student', 'secret'], ['admin', 'public'], ['professor', 'anonymous_to_classmates']]) {
    await assert.rejects(pool.query(
      'INSERT INTO answers (question_id, author_id, author_role, anonymity, body) VALUES ($1, $2, $3, $4, $5)',
      [questionId, people.student.id, role, anonymity, 'b'],
    ), /check constraint/, `${role} ${anonymity}`);
  }
});
