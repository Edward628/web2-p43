// Similar questions while writing one (C-001, D-018): trigrams on the title,
// without case and diacritics, in the same course only; never more than three.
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
  for (const [who, role] of [['author', 'student'], ['ana', 'student'], ['assistant', 'assistant'], ['professor', 'professor']]) {
    const user = await createUser(pool, { email: `${who}@example.test`, role: 'user', displayName: `Nume ${who}` });
    people[who] = { ...user, cookie: (await login(app.baseUrl, user.email, user.password)).cookie };
    members[user.id] = role;
  }
  course = await createCourse(pool, { members, folders: ['Teme'] });
  other = await createCourse(pool, { name: 'Alt curs', members: { [people.author.id]: 'student' }, folders: ['Teme'] });
});

async function ask(title, { courseId = course.id, anonymity = 'anonymous_to_professor' } = {}) {
  const { rows } = await pool.query(
    `INSERT INTO questions (course_id, folder_id, author_id, anonymity, title, body)
     SELECT course_id, id, $2, $3, $4, 'Text' FROM folders WHERE course_id = $1 RETURNING id`,
    [courseId, people.author.id, anonymity, title],
  );
  return rows[0].id;
}
const send = (body, who = 'ana', courseId = course.id) => (
  request(app.baseUrl, `/api/courses/${courseId}/questions/similar`, { method: 'POST', cookie: people[who].cookie, body })
);
async function similar(title, who) {
  const res = await send({ title }, who);
  assert.equal(res.status, 200);
  return (await res.json()).questions;
}
const titles = async (title) => (await similar(title)).map((question) => question.title);

test('a question with other words is found; a different one is not', async () => {
  await ask('Cum pornim baza de date în Docker la laboratorul 5?');
  await ask('Ce capitole intră la examen?');
  assert.deepEqual(await titles('Docker: cum pornesc baza de date?'), ['Cum pornim baza de date în Docker la laboratorul 5?']);
  assert.deepEqual(await titles('Ce materie intră în examen?'), ['Ce capitole intră la examen?']);
  assert.deepEqual(await titles('Unde găsesc orarul?'), []);
});

test('case and diacritics make no difference, with a comma or a cedilla', async () => {
  await ask('Când se predă tema și ce notă primește?');
  for (const title of ['CAND SE PREDA TEMA SI CE NOTA PRIMESTE', 'Când se predă tema şi ce notă primeşte?', 'când se predă tema și ce notă primește']) {
    assert.equal((await titles(title)).length, 1, title);
  }
  await ask('Înțelegeți școală măsură');
  assert.deepEqual(await titles('intelegeti scoala masura'), ['Înțelegeți școală măsură']); // too different with them
});

test('at most three, the most similar first', async () => {
  for (const title of ['Până când se predă tema 3 la laborator?', 'Când se predă tema 3?', 'Până când se predă tema 3?', 'Până când se predă tema 4?']) await ask(title);
  const found = await titles('Până când se predă tema 3?');
  assert.equal(found.length, 3);
  assert.equal(found[0], 'Până când se predă tema 3?');
});

test('questions of another course never appear', async () => {
  await ask('Până când se predă tema 3?', { courseId: other.id });
  assert.deepEqual(await titles('Până când se predă tema 3?'), []);
});

test('it answers with the title and the answers, and nothing about the author, for every role', async () => {
  const id = await ask('Până când se predă tema 3?', { anonymity: 'public' });
  const expected = { id, title: 'Până când se predă tema 3?', answerCount: 0, validated: false };
  for (const who of ['author', 'ana', 'assistant', 'professor']) assert.deepEqual(await similar('Cand se preda tema 3', who), [expected], who);
  await pool.query(
    `INSERT INTO answers (question_id, author_id, author_role, anonymity, body, validated_at)
     VALUES ($1, $2, 'student', 'public', 'A', NULL), ($1, $2, 'student', 'public', 'B', now())`,
    [id, people.ana.id],
  );
  assert.deepEqual(await similar('Cand se preda tema 3'), [{ ...expected, answerCount: 2, validated: true }]);
});

test('a missing or malformed title is a 400; one without letters finds nothing', async () => {
  await ask('Până când se predă tema 3?');
  for (const body of [{}, [], { title: ' ' }, { title: 3 }, { title: ['a'] }, { title: 'a'.repeat(151) }, { title: 'a\u0000' }]) {
    const res = await send(body);
    assert.equal(res.status, 400, JSON.stringify(body).slice(0, 40));
    assert.deepEqual(await res.json(), { error: 'bad_request' });
  }
  assert.deepEqual(await titles('???'), []);
  assert.equal((await send({ title: 'Tema 3' }, 'ana', other.id)).status, 404); // not a member there
});

test('the draft title is not stored', async () => {
  await similar('Un titlu pe care nu l-am trimis');
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM questions')).rows[0].n, 0);
});
