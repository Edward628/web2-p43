// The professor's statistics (M-08, D-026): the professor only, the whole course,
// aggregate counts only, never a count of distinct authors (D-010).
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { migrate, createPool, resetDb, createUser, createCourse, startApp, request, login } from './helpers.js';

let pool;
let app;
let course;
let other;
const people = {};
const folder = {};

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
  for (const [who, role] of [['author', 'student'], ['ana', 'student'], ['bob', 'student'], ['assistant', 'assistant'], ['professor', 'professor'], ['outsider', null]]) {
    const user = await createUser(pool, { email: `${who}@example.test`, role: 'user', displayName: `Nume ${who}` });
    people[who] = { ...user, role, cookie: (await login(app.baseUrl, user.email, user.password)).cookie };
    if (role) members[user.id] = role;
  }
  course = await createCourse(pool, { members, folders: ['Teme', 'Examen', 'Logistică', 'Altele'] });
  other = await createCourse(pool, { name: 'Alt curs', members: { [people.author.id]: 'student', [people.outsider.id]: 'professor' }, folders: ['Teme'] });
  const { rows } = await pool.query('SELECT id, course_id, name FROM folders');
  for (const row of rows) folder[`${row.course_id}:${row.name}`] = row.id;
});

// minutesAgo: when it was asked.
async function ask({ who = 'author', in: folderName = 'Teme', minutesAgo = 60, anonymity = 'public', courseId = course.id } = {}) {
  const { rows } = await pool.query(
    `INSERT INTO questions (course_id, folder_id, author_id, anonymity, title, body, created_at)
     VALUES ($1, $2, $3, $4, 'Titlu', 'Text', now() - make_interval(mins => $5)) RETURNING id`,
    [courseId, folder[`${courseId}:${folderName}`], people[who].id, anonymity, minutesAgo],
  );
  return rows[0].id;
}
async function answer(questionId, who, { minutesAgo = 0, validatedMinutesAgo = null, role = people[who].role, anonymity = 'public' } = {}) {
  const { rows } = await pool.query(
    `INSERT INTO answers (question_id, author_id, author_role, anonymity, body, created_at, validated_at)
     VALUES ($1, $2, $3, $4, 'Răspuns', now() - make_interval(mins => $5),
             CASE WHEN $6::int IS NOT NULL THEN now() - make_interval(mins => $6::int) END) RETURNING id`,
    [questionId, people[who].id, role, anonymity, minutesAgo, validatedMinutesAgo],
  );
  return rows[0].id;
}
async function comment(answerId, who, anonymity = 'public') {
  await pool.query("INSERT INTO comments (answer_id, author_id, anonymity, body) VALUES ($1, $2, $3, 'Notă')", [answerId, people[who].id, anonymity]);
}
const vote = (questionId, who) => pool.query('INSERT INTO question_votes (question_id, user_id) VALUES ($1, $2)', [questionId, people[who].id]);
const merge = (duplicate, into) => pool.query('UPDATE questions SET merged_into = $2 WHERE id = $1', [duplicate, into]);
async function joinQueue(who, courseId = course.id) {
  const { rows } = await pool.query(
    "INSERT INTO oh_sessions (course_id, mode, place, opened_by, closed_at) VALUES ($1, 'in_person', 'Sala 1', $2, now()) RETURNING id",
    [courseId, people.professor.id],
  );
  await pool.query(
    "INSERT INTO queue_entries (session_id, course_id, user_id, folder_id, subject, kind) VALUES ($1, $2, $3, $4, 'Subiect', 'short')",
    [rows[0].id, courseId, people[who].id, folder[`${courseId}:Teme`]],
  );
}

const get = (who, courseId = course.id) => request(app.baseUrl, `/api/courses/${courseId}/stats`, { cookie: people[who].cookie });
async function stats() {
  const res = await get('professor');
  assert.equal(res.status, 200);
  return res.json();
}

test('the professor only: an assistant or a student gets 403, someone outside the course 404, no session 401', async () => {
  assert.equal((await get('professor')).status, 200);
  for (const who of ['assistant', 'ana']) {
    const res = await get(who);
    assert.equal(res.status, 403, who);
    assert.deepEqual(await res.json(), { error: 'forbidden' });
  }
  assert.equal((await get('outsider')).status, 404);
  assert.equal((await request(app.baseUrl, `/api/courses/${course.id}/stats`)).status, 401);
});

test('the answer is made of the three blocks and nothing per person', async () => {
  const body = await stats();
  assert.deepEqual(Object.keys(body).sort(), ['answerTime', 'folders', 'participation']);
  assert.deepEqual(Object.keys(body.answerTime).sort(), ['answered', 'averageMinutes', 'waiting']);
  assert.deepEqual(Object.keys(body.participation).sort(), ['comments', 'questions', 'queueStudents', 'studentAnswers', 'students', 'votes']);
  for (const f of body.folders) assert.deepEqual(Object.keys(f).sort(), ['id', 'name', 'questions']);
});

test('topics: questions per folder, duplicates counted, every folder, most first then by name, this course only', async () => {
  const earlier = await ask({ in: 'Examen' });
  await merge(await ask({ in: 'Examen', who: 'ana' }), earlier);
  await ask({ in: 'Examen', anonymity: 'anonymous_to_professor' });
  await ask({ in: 'Teme' });
  await ask({ in: 'Logistică', who: 'professor' });
  await ask({ courseId: other.id });
  await ask({ courseId: other.id });
  const { folders } = await stats();
  assert.deepEqual(folders.map((f) => [f.name, f.questions]), [['Examen', 3], ['Logistică', 1], ['Teme', 1], ['Altele', 0]]);
  assert.equal(folders[0].id, folder[`${course.id}:Examen`]);
});

test('answer time: asked → first staff answer or first validated answer, on it or a duplicate; the mean with its counts', async () => {
  await answer(await ask({ minutesAgo: 600 }), 'professor', { minutesAgo: 360 }); // 240
  await answer(await ask({ minutesAgo: 300 }), 'ana', { minutesAgo: 250, validatedMinutesAgo: 180 }); // 120
  const earlier = await ask({ minutesAgo: 1200 });
  const duplicate = await ask({ minutesAgo: 1140 });
  await merge(duplicate, earlier);
  await answer(duplicate, 'assistant', { minutesAgo: 840 }); // 360 for the earlier question
  const both = await ask({ minutesAgo: 500 });
  await answer(both, 'assistant', { minutesAgo: 200 });
  await answer(both, 'ana', { minutesAgo: 450, validatedMinutesAgo: 260 }); // 240, the validation comes first
  await answer(await ask({ minutesAgo: 120 }), 'ana', { minutesAgo: 60 }); // a student's answer alone: still waiting
  await ask({ minutesAgo: 30 }); // waiting
  assert.deepEqual((await stats()).answerTime, { averageMinutes: 240, answered: 4, waiting: 2 });
});

test('answer time: a validation taken back no longer counts; a staff answer kept its role (D-016); none answered → null', async () => {
  await answer(await ask({ minutesAgo: 100 }), 'ana', { minutesAgo: 90 });
  await answer(await ask({ minutesAgo: 100 }), 'assistant', { minutesAgo: 90, role: 'student' }); // written as a student
  await ask({ courseId: other.id });
  assert.deepEqual((await stats()).answerTime, { averageMinutes: null, answered: 0, waiting: 2 });
});

test('answer time: rounded to the minute, other courses not counted', async () => {
  await answer(await ask({ minutesAgo: 100 }), 'professor', { minutesAgo: 99 }); // 1
  await answer(await ask({ minutesAgo: 100 }), 'professor', { minutesAgo: 98 }); // 2
  await answer(await ask({ minutesAgo: 900, courseId: other.id }), 'outsider', { minutesAgo: 0, role: 'professor' });
  assert.deepEqual((await stats()).answerTime, { averageMinutes: 2, answered: 2, waiting: 0 });
});

test('participation: students, the queue, and counts of posts; posts with a staff name are not counted', async () => {
  await joinQueue('ana');
  await joinQueue('ana');
  await joinQueue('author');
  await joinQueue('bob', other.id);
  const q1 = await ask();
  const q2 = await ask({ anonymity: 'anonymous_to_professor' });
  await ask({ who: 'professor' });
  await ask({ courseId: other.id });
  const a1 = await answer(q1, 'ana', { anonymity: 'anonymous_to_classmates' });
  const a2 = await answer(q2, 'assistant');
  await comment(a1, 'author', 'anonymous_to_professor');
  await comment(a2, 'ana');
  await comment(a1, 'professor');
  await vote(q1, 'ana');
  await vote(q1, 'bob');
  await vote(q2, 'assistant');
  assert.deepEqual((await stats()).participation, {
    students: 3, queueStudents: 2, questions: 2, studentAnswers: 1, comments: 2, votes: 2,
  });
});

test('participation: an anonymous post by someone who is staff now still counts (the count must not point to them)', async () => {
  await ask({ who: 'assistant', anonymity: 'anonymous_to_professor' });
  const q = await ask({ who: 'assistant' }); // a public one shows their name: not counted
  await comment(await answer(q, 'professor'), 'assistant', 'anonymous_to_classmates');
  const { participation } = await stats();
  assert.equal(participation.questions, 1);
  assert.equal(participation.comments, 1);
});

test('the numbers are the same whoever wrote the anonymous posts (D-010)', async () => {
  async function scenario(anonymousAuthor) {
    await resetPosts();
    await ask({ who: 'ana', minutesAgo: 300 });
    const hidden = await ask({ who: anonymousAuthor, anonymity: 'anonymous_to_professor', minutesAgo: 200 });
    const a = await answer(hidden, anonymousAuthor === 'ana' ? 'bob' : 'ana', { minutesAgo: 100 });
    await answer(hidden, 'professor', { minutesAgo: 50 });
    await comment(a, anonymousAuthor, 'anonymous_to_professor');
    return stats();
  }
  assert.deepEqual(await scenario('ana'), await scenario('bob'));
});

async function resetPosts() {
  await pool.query('DELETE FROM comments');
  await pool.query('DELETE FROM answers');
  await pool.query('DELETE FROM question_votes');
  await pool.query('DELETE FROM questions');
}
