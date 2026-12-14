// Full-text search with filters on GET …/questions (M-05 S1, D-025): Romanian,
// without diacritics, over titles, texts and answers, never author names; the
// state filter uses the "unanswered" of D-024.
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
  for (const [who, role, displayName] of [
    ['author', 'student', 'Teodora Dockerescu'], ['ana', 'student', 'Ana Pop'],
    ['assistant', 'assistant', 'Asistent Ionescu'], ['professor', 'professor', 'Profesor Radu'],
  ]) {
    const user = await createUser(pool, { email: `${who}@example.test`, role: 'user', displayName });
    people[who] = { ...user, role, cookie: (await login(app.baseUrl, user.email, user.password)).cookie };
    members[user.id] = role;
  }
  course = await createCourse(pool, { members, folders: ['Teme', 'Examen'] });
  other = await createCourse(pool, { name: 'Alt curs', members: { [people.author.id]: 'student' }, folders: ['Teme'] });
});

const folderOf = async (name, courseId = course.id) => (
  (await pool.query('SELECT id FROM folders WHERE course_id = $1 AND name = $2', [courseId, name])).rows[0].id
);

async function ask(title, { body = 'Un text.', folder = 'Teme', courseId = course.id, hoursAgo = 0, anonymity = 'anonymous_to_professor' } = {}) {
  const { rows } = await pool.query(
    `INSERT INTO questions (course_id, folder_id, author_id, anonymity, title, body, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, now() - make_interval(hours => $7)) RETURNING id`,
    [courseId, await folderOf(folder, courseId), people.author.id, anonymity, title, body, hoursAgo],
  );
  return rows[0].id;
}

async function answer(questionId, who, body = 'Un răspuns.', { validated = false } = {}) {
  await pool.query(
    `INSERT INTO answers (question_id, author_id, author_role, anonymity, body, validated_at)
     VALUES ($1, $2, $3, 'public', $4, CASE WHEN $5 THEN now() END)`,
    [questionId, people[who].id, people[who].role, body, validated],
  );
}

const merge = (duplicate, into) => pool.query('UPDATE questions SET merged_into = $2 WHERE id = $1', [duplicate, into]);

async function list(query, who = 'ana', courseId = course.id) {
  return request(app.baseUrl, `/api/courses/${courseId}/questions${query}`, { cookie: people[who].cookie });
}
async function found(query, who, courseId) {
  const res = await list(query, who, courseId);
  assert.equal(res.status, 200);
  return (await res.json()).questions;
}
const titles = async (query, who, courseId) => (await found(query, who, courseId)).map((question) => question.title);
const q = (text) => `?q=${encodeURIComponent(text)}`;

test('diacritics and word endings make no difference', async () => {
  await ask('Când se predă tema 3 la laboratorul de rețele?');
  await ask('Ce capitole intră la examen?');
  assert.deepEqual(await titles(q('teme retea')), ['Când se predă tema 3 la laboratorul de rețele?']);
  assert.deepEqual(await titles(q('Rețele')), ['Când se predă tema 3 la laboratorul de rețele?']);
  assert.deepEqual(await titles(q('examenul')), ['Ce capitole intră la examen?']);
  assert.deepEqual(await titles(q('orar')), []);
});

test('the text of questions and of answers is searched; a match in the title comes first', async () => {
  const inText = await ask('Nu merge conexiunea', { body: 'Primesc o eroare de la docker.', hoursAgo: 1 });
  const inTitle = await ask('Docker nu pornește', { hoursAgo: 2 });
  const inAnswer = await ask('Testele pică la mine', { hoursAgo: 3 });
  await answer(inAnswer, 'assistant', 'Repornește docker și rulează din nou.');
  assert.deepEqual(await titles(q('docker')), ['Docker nu pornește', 'Nu merge conexiunea', 'Testele pică la mine']);
  const byId = new Map((await found(q('docker'))).map((question) => [question.id, question.foundInAnswer]));
  assert.deepEqual(Object.fromEntries(byId), { [inTitle]: false, [inText]: false, [inAnswer]: true });
});

test('a question found in its own text and in an answer is not marked as found in an answer', async () => {
  const id = await ask('Docker nu pornește');
  await answer(id, 'ana', 'Și la mine docker e oprit.');
  assert.deepEqual((await found(q('docker'))).map((question) => question.foundInAnswer), [false]);
});

test('without a search, nothing says where a question was found, and the list stays newest first', async () => {
  await ask('Prima', { hoursAgo: 2 });
  await ask('A doua', { hoursAgo: 1 });
  const all = await found('');
  assert.deepEqual(all.map((question) => question.title), ['A doua', 'Prima']);
  assert.ok(all.every((question) => !('foundInAnswer' in question)));
});

// Postgres has no list of common words for Romanian, so only text without any
// word counts as empty.
test('an empty search, or one without any word, gives the whole list', async () => {
  await ask('Docker nu pornește');
  await ask('Ce capitole intră la examen?');
  for (const text of ['', '   ', '?!', '-- ,']) assert.equal((await found(q(text))).length, 2, JSON.stringify(text));
});

test('a search longer than 200 characters, a repeated one or a wrong state is refused', async () => {
  assert.equal((await list(q('a'.repeat(201)))).status, 400);
  assert.equal((await list(q('a'.repeat(200)))).status, 200);
  assert.equal((await list('?q=docker&q=examen')).status, 400);
  for (const state of ['x', 'all', '']) assert.equal((await list(`?state=${state}`)).status, 400, state);
});

test('author names are never searched', async () => {
  await ask('Ce capitole intră la examen?', { anonymity: 'public' });
  for (const who of ['ana', 'professor']) {
    assert.deepEqual(await titles(q('Dockerescu'), who), []);
    assert.deepEqual(await titles(q('Teodora'), who), []);
  }
});

test('only the questions of this course are found', async () => {
  await ask('Docker nu pornește', { courseId: other.id });
  assert.deepEqual(await titles(q('docker')), []);
  assert.deepEqual(await titles(q('docker'), 'author', other.id), ['Docker nu pornește']);
});

test('a matching duplicate gives its earlier question, once', async () => {
  const earlier = await ask('Baza de date nu se conectează', { hoursAgo: 2 });
  const duplicate = await ask('Docker nu pornește', { hoursAgo: 1 });
  await answer(duplicate, 'ana', 'Și la mine docker e oprit.');
  await merge(duplicate, earlier);
  const results = await found(q('docker'));
  assert.deepEqual(results.map((question) => question.id), [earlier]);
  assert.equal(results[0].foundInAnswer, false);
});

test('the folder and the search together', async () => {
  await ask('Docker nu pornește');
  await ask('Docker la examen?', { folder: 'Examen' });
  assert.deepEqual(await titles(`${q('docker')}&folder=${await folderOf('Examen')}`), ['Docker la examen?']);
});

test('unanswered: without an answer from staff and without a validated answer', async () => {
  await ask('Fără niciun răspuns', { hoursAgo: 5 });
  const byStudent = await ask('Doar un coleg a răspuns', { hoursAgo: 4 });
  await answer(byStudent, 'ana');
  const byAssistant = await ask('Asistentul a răspuns', { hoursAgo: 3 });
  await answer(byAssistant, 'assistant');
  const validated = await ask('Un coleg, cu răspuns validat', { hoursAgo: 2 });
  await answer(validated, 'ana', 'Corect.', { validated: true });
  const earlier = await ask('Răspuns pe duplicat', { hoursAgo: 1 });
  const duplicate = await ask('Duplicat cu răspuns de la profesor');
  await answer(duplicate, 'professor');
  await merge(duplicate, earlier);
  assert.deepEqual(await titles('?state=unanswered'), ['Doar un coleg a răspuns', 'Fără niciun răspuns']);
  assert.deepEqual(await titles('?state=validated'), ['Un coleg, cu răspuns validat']);
  assert.deepEqual(await titles(`${q('coleg')}&state=unanswered`), ['Doar un coleg a răspuns']);
});

test('a student\'s answer keeps the role it was written with: a student made assistant later does not answer the old one', async () => {
  const id = await ask('Întrebare veche');
  await answer(id, 'ana');
  await pool.query("UPDATE course_members SET role = 'assistant' WHERE user_id = $1", [people.ana.id]);
  assert.deepEqual(await titles('?state=unanswered'), ['Întrebare veche']);
});

// When no question has all the words, any of them, by how many match (D-025).
const search = async (text, who) => {
  const res = await list(q(text), who);
  assert.equal(res.status, 200);
  return res.json();
};

test('"cum pornesc baza de date": with no question having all the words, the ones with some of them, most first', async () => {
  await ask('Nu pornește baza de date în Docker', { hoursAgo: 3 });
  await ask('Cum predăm tema?', { hoursAgo: 2 });
  await ask('Ce capitole intră la examen?', { hoursAgo: 1 });
  const { questions, words } = await search('cum pornesc baza de date');
  assert.equal(words, 'some');
  assert.deepEqual(questions.map((question) => question.title), ['Nu pornește baza de date în Docker', 'Cum predăm tema?']);
});

test('with a question that has all the words, only those, and words is "all"', async () => {
  await ask('Cum pornim baza de date în Docker?');
  await ask('Nu pornește baza de date în Docker');
  const { questions, words } = await search('cum pornesc baza de date');
  assert.equal(words, 'all');
  assert.deepEqual(questions.map((question) => question.title), ['Cum pornim baza de date în Docker?']);
});

test('with some of the words, more matching words come first, and a word in the title counts more than one in a text', async () => {
  await ask('O întrebare', { body: 'Când e examenul de laborator?', hoursAgo: 4 }); // 2 words, in the text: 2
  await ask('Laboratorul de joi', { hoursAgo: 3 }); // 1 word, in the title: 2
  await ask('Examenul și laboratorul', { hoursAgo: 2 }); // 2 words, in the title: 4
  const inAnswer = await ask('Altceva', { hoursAgo: 1 });
  await answer(inAnswer, 'assistant', 'Vezi laboratorul.'); // 1 word, in an answer: 1
  // A tie (2 and 2) goes to the newer question.
  const { questions, words } = await search('examen laborator orar');
  assert.equal(words, 'some');
  assert.deepEqual(questions.map((question) => question.title), ['Examenul și laboratorul', 'Laboratorul de joi', 'O întrebare', 'Altceva']);
  assert.deepEqual(questions.map((question) => question.foundInAnswer), [false, false, false, true]);
});

test('with some of the words, the filters still apply; with none of them, nothing', async () => {
  await ask('Nu pornește baza de date', { folder: 'Teme' });
  await ask('Baza de date la examen', { folder: 'Examen' });
  const examen = (await pool.query("SELECT id FROM folders WHERE course_id = $1 AND name = 'Examen'", [course.id])).rows[0].id;
  const res = await list(`${q('cum pornesc baza de date')}&folder=${examen}`);
  assert.deepEqual((await res.json()).questions.map((question) => question.title), ['Baza de date la examen']);
  const none = await search('orar sala');
  assert.deepEqual(none.questions, []);
  assert.equal(none.words, 'all');
});

test('without a search there is no words field', async () => {
  await ask('Prima');
  assert.ok(!('words' in await (await list('')).json()));
});

// In the any-word fallback only, words of 1–2 letters are left out, unless the
// search has nothing else (D-025).
test('"nu pornesc baza de date": with some of the words, „nu” and „de” alone find nothing', async () => {
  await ask('Nu pornește baza de date în Docker', { hoursAgo: 3 });
  await ask('Laboratorul de joi', { hoursAgo: 2 });
  await ask('Nu știu ce să aleg', { hoursAgo: 1 });
  const { questions, words } = await search('nu pornesc baza de date');
  assert.equal(words, 'some');
  assert.deepEqual(questions.map((question) => question.title), ['Nu pornește baza de date în Docker']);
});

test('a search of short words only still uses them when no question has them all', async () => {
  await ask('Laboratorul de joi', { hoursAgo: 2 });
  await ask('Ce e la examen?', { hoursAgo: 1 });
  const { questions, words } = await search('de la');
  assert.equal(words, 'some');
  assert.deepEqual(questions.map((question) => question.title).sort(), ['Ce e la examen?', 'Laboratorul de joi']);
});

test('short words still count when every word must match', async () => {
  await ask('Nu pornește baza de date');
  await ask('Pornește baza de date');
  assert.deepEqual((await search('nu baza')).questions.map((question) => question.title), ['Nu pornește baza de date']);
});
