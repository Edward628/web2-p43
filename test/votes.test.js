// "Și eu vreau să știu": one vote per member and question, never on one's own
// question, and nobody learns who voted (C-001).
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
  for (const [who, role] of [['author', 'student'], ['ana', 'student'], ['professor', 'professor']]) {
    const user = await createUser(pool, { email: `${who}@example.test`, role: 'user', displayName: `Nume ${who}` });
    people[who] = { ...user, cookie: (await login(app.baseUrl, user.email, user.password)).cookie };
    members[user.id] = role;
  }
  course = await createCourse(pool, { members, folders: ['Teme'] });
  questionId = await newQuestion();
});

async function newQuestion() {
  const { rows } = await pool.query(
    `INSERT INTO questions (course_id, folder_id, author_id, anonymity, title, body)
     SELECT course_id, id, $2, 'anonymous_to_professor', 'Titlu', 'Text' FROM folders WHERE course_id = $1 RETURNING id`,
    [course.id, people.author.id],
  );
  return rows[0].id;
}

const send = (method, path, who) => request(app.baseUrl, path, { method, cookie: people[who].cookie });
const votePath = (id = questionId, courseId = course.id) => `/api/courses/${courseId}/questions/${id}/vote`;
const vote = async (method, who) => {
  const res = await send(method, votePath(), who);
  assert.equal(res.status, 200, `${method} as ${who}`);
  return res.json();
};
const counts = async (who, courseId = course.id) => (await (await send('GET', `/api/courses/${courseId}/vote-counts`, who)).json()).voteCounts;

test('any member votes once and can take the vote back', async () => {
  assert.deepEqual(await vote('PUT', 'ana'), { vote: { count: 1, mine: true } });
  assert.deepEqual(await vote('PUT', 'ana'), { vote: { count: 1, mine: true } });
  assert.deepEqual(await vote('PUT', 'professor'), { vote: { count: 2, mine: true } });
  assert.deepEqual(await vote('DELETE', 'ana'), { vote: { count: 1, mine: false } });
  assert.deepEqual(await vote('DELETE', 'ana'), { vote: { count: 1, mine: false } });
});

test('the same vote sent many times at once counts once', async () => {
  const results = await Promise.all(Array.from({ length: 8 }, () => send('PUT', votePath(), 'ana')));
  assert.deepEqual(results.map((res) => res.status), Array(8).fill(200));
  assert.equal((await counts('ana'))[0].count, 1);
});

test('no vote on your own question', async () => {
  for (const method of ['PUT', 'DELETE']) {
    const res = await send(method, votePath(), 'author');
    assert.equal(res.status, 403);
    assert.deepEqual(await res.json(), { error: 'own_question' });
  }
  assert.deepEqual(await counts('author'), []);
});

test('vote counts: how many and whether I voted, never who', async () => {
  const second = await newQuestion();
  await newQuestion(); // no votes: left out
  await vote('PUT', 'ana');
  await vote('PUT', 'professor');
  await send('PUT', votePath(second), 'professor');
  assert.deepEqual(await counts('ana'), [{ questionId, count: 2, mine: true }, { questionId: second, count: 1, mine: false }]);
  assert.deepEqual(await counts('author'), [{ questionId, count: 2, mine: false }, { questionId: second, count: 1, mine: false }]);
  const other = await createCourse(pool, { name: 'Alt curs', members: { [people.ana.id]: 'student' } });
  assert.deepEqual(await counts('ana', other.id), []);
});

test('a question is voted on only through its own course', async () => {
  const other = await createCourse(pool, { name: 'Alt curs', members: { [people.ana.id]: 'student' } });
  for (const path of [votePath(questionId, other.id), ...['999999', 'abc', '0', '99999999999999'].map((bad) => votePath(bad))]) {
    for (const method of ['PUT', 'DELETE']) {
      const res = await send(method, path, 'ana');
      assert.equal(res.status, 404, `${method} ${path}`);
      assert.deepEqual(await res.json(), { error: 'not_found' });
    }
  }
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM question_votes')).rows[0].n, 0);
});
