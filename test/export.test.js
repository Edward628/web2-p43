// The course export (W-04, D-033): the professor only, one JSON file with the
// course's questions, answers and comments, the authors exactly as the professor
// sees them in the app (describeAuthors), attachments by name only.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { migrate, createPool, resetDb, createUser, createCourse, startApp, request, login } from './helpers.js';

let pool;
let app;
let course;
let png;
const people = {};
let folderId;

before(async () => {
  png = await readFile(new URL('fixtures/attachments/tiny.png', import.meta.url));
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
  const roles = [['ana', 'student'], ['bob', 'student'], ['assistant', 'assistant'], ['professor', 'professor'], ['outsider', null], ['otherProfessor', null]];
  for (const [who, role] of roles) {
    const user = await createUser(pool, { email: `${who.toLowerCase()}@example.test`, role: 'user', displayName: `Nume ${who}` });
    people[who] = { ...user, role, cookie: (await login(app.baseUrl, user.email, user.password)).cookie };
    if (role) members[user.id] = role;
  }
  course = await createCourse(pool, { name: 'Curs de export', members, folders: ['Teme', 'Examen'] });
  await createCourse(pool, { name: 'Alt curs', members: { [people.otherProfessor.id]: 'professor' }, folders: ['Teme'] });
  folderId = (await pool.query('SELECT id FROM folders WHERE course_id = $1 ORDER BY id LIMIT 1', [course.id])).rows[0].id;
});

const inCourse = (path) => `/api/courses/${course.id}${path}`;
const get = (who, path) => request(app.baseUrl, path, { cookie: people[who]?.cookie });
const exportAs = (who) => get(who, inCourse('/export'));
async function post(who, path, body) {
  const res = await request(app.baseUrl, inCourse(path), { method: 'POST', cookie: people[who].cookie, body });
  assert.equal(res.status, 201, `${path}: ${await res.clone().text()}`);
  return res.json();
}
const ask = async (who, anonymity, title = `Întrebarea lui ${who}`) => (
  await post(who, '/questions', { title, body: `Text de la ${who}, cu \`cod\`.`, folderId, anonymity })
).question.id;
const reply = async (who, questionId, anonymity) => (
  await post(who, `/questions/${questionId}/answers`, { body: `Răspuns de la ${who}.`, anonymity })
).answer.id;
const remark = async (who, questionId, answerId, anonymity) => (
  await post(who, `/questions/${questionId}/answers/${answerId}/comments`, { body: `Comentariu de la ${who}.`, anonymity })
).comment.id;

// One question at each level, with answers and comments at each level, an
// attachment and a duplicate.
async function world() {
  const levels = ['public', 'anonymous_to_classmates', 'anonymous_to_professor'];
  const ids = [];
  for (const level of levels) {
    const q = await ask('ana', level);
    const a = await reply('bob', q, level);
    await remark('ana', q, a, level);
    await reply('assistant', q, undefined);
    ids.push(q);
  }
  const upload = await request(app.baseUrl, inCourse(`/questions/${ids[0]}/attachments`), { method: 'POST', cookie: people.ana.cookie, file: png });
  assert.equal(upload.status, 201);
  const duplicate = await ask('bob', 'anonymous_to_professor', 'Întrebarea lui bob, din nou');
  const merged = await request(app.baseUrl, inCourse(`/questions/${duplicate}/merge`), { method: 'PUT', cookie: people.assistant.cookie, body: { into: ids[0] } });
  assert.equal(merged.status, 204, await merged.text());
  return [...ids, duplicate];
}

test('only the professor of the course exports it, as a JSON download that is not cached', async () => {
  await world();
  const res = await exportAs('professor');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /^application\/json/);
  assert.match(res.headers.get('content-disposition'), /^attachment; filename="curs-\d+-export-\d{4}-\d{2}-\d{2}\.json"$/);
  assert.match(res.headers.get('cache-control'), /no-store/);
  assert.ok((await res.json()).questions.length > 0);

  for (const who of ['assistant', 'ana']) {
    const refused = await exportAs(who);
    assert.equal(refused.status, 403, who);
    assert.deepEqual(await refused.json(), { error: 'forbidden' });
  }
  for (const who of ['outsider', 'otherProfessor']) assert.equal((await exportAs(who)).status, 404, who);
  assert.equal((await get(null, inCourse('/export'))).status, 401);
  assert.equal((await get('professor', '/api/courses/999999/export')).status, 404);
});

test('each question, answer and comment is exactly what the app gives the professor (D-033)', async () => {
  const ids = await world();
  const exported = await (await exportAs('professor')).json();
  assert.deepEqual(exported.course, {
    id: course.id,
    name: 'Curs de export',
    folders: (await (await get('professor', inCourse(''))).json()).course.folders,
  });
  assert.match(exported.exportedAt, /^\d{4}-\d{2}-\d{2}T/);
  assert.deepEqual(exported.questions.map((q) => q.id), ids, 'every question, oldest first');

  for (const question of exported.questions) {
    const path = inCourse(`/questions/${question.id}`);
    const page = await (await get('professor', path)).json();
    const { answers } = await (await get('professor', `${path}/answers`)).json();
    const { comments } = await (await get('professor', `${path}/comments`)).json();
    const { mergedInto } = await (await get('professor', `${path}/duplicates`)).json();
    assert.deepEqual(question, {
      ...page.question,
      mergedInto: mergedInto?.id ?? null,
      attachments: page.attachments,
      answers: answers.map((answer) => ({ ...answer, comments: comments.filter((c) => c.answerId === answer.id) })),
    });
  }
  // As in the app: a name where the professor may see it, „Anonim” (null) where not.
  const [pub, classmates, hidden] = exported.questions;
  assert.deepEqual(pub.author, { displayName: 'Nume ana' });
  assert.deepEqual(classmates.author, { displayName: 'Nume ana' });
  assert.equal(hidden.author, null);
  assert.equal(hidden.anonymity, null);
  assert.equal(hidden.answers[0].author, null);
  assert.equal(hidden.answers[0].comments[0].author, null);
  assert.deepEqual(pub.attachments, [{ number: 1, name: 'atasament-1.png', mime: 'image/png', size: png.length }]);
});

test('the export has no author ids, emails or files, and no name hidden from the professor (D-010)', async () => {
  await world();
  const text = await (await exportAs('professor')).text();
  for (const who of ['ana', 'bob']) {
    assert.ok(!text.includes(people[who].email.split('@')[0] + '@'), `${who}'s email`);
  }
  for (const key of ['author_id', 'authorId', 'userId', 'email', 'data', 'source']) {
    assert.ok(!text.includes(`"${key}"`), key);
  }
  // Bob answered at each level: the professor sees his name on the public answer
  // and the one anonymous to classmates, never on the one anonymous to the professor.
  const exported = JSON.parse(text);
  const bobNamed = exported.questions.flatMap((q) => q.answers).filter((a) => a.author?.displayName === 'Nume bob');
  assert.deepEqual(bobNamed.map((a) => a.anonymity).sort(), ['anonymous_to_classmates', 'public']);
});

test('the export is the same whoever wrote the posts anonymous to the professor (PATTERN-007)', async () => {
  async function scenario(hiddenAuthor) {
    await pool.query('TRUNCATE questions RESTART IDENTITY CASCADE');
    const other = hiddenAuthor === 'ana' ? 'bob' : 'ana';
    await ask('bob', 'public', 'Publică'); // always bob's: an order by author would differ between the runs
    const q = await ask(hiddenAuthor, 'anonymous_to_professor', 'Ascunsă');
    const a = await reply(other, q, 'anonymous_to_professor');
    await remark(hiddenAuthor, q, a, 'anonymous_to_professor');
    await pool.query("UPDATE questions SET created_at = timestamptz '2026-12-01T10:00:00Z' + make_interval(mins => id)");
    // The helpers write the author into the text; here only the authors differ.
    await pool.query("UPDATE questions SET body = 'Text.'");
    await pool.query("UPDATE answers SET created_at = timestamptz '2026-12-02T10:00:00Z', body = 'Răspuns.'");
    await pool.query("UPDATE comments SET created_at = timestamptz '2026-12-03T10:00:00Z', body = 'Comentariu.'");
    const { exportedAt, ...rest } = await (await exportAs('professor')).json();
    assert.ok(exportedAt);
    return rest;
  }
  assert.deepEqual(await scenario('ana'), await scenario('bob'));
});
