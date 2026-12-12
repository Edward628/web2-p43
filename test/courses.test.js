// Courses and the membership check: every /api/courses/:courseId route gives a
// non-member the same answer as a course that does not exist.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { migrate, createPool, resetDb, createUser, createCourse, startApp, request, login } from './helpers.js';

let pool;
let app;

before(async () => {
  await migrate('up');
  pool = createPool();
  app = await startApp();
});
after(async () => {
  await app.stop();
  await pool.end();
});
beforeEach(() => resetDb(pool));

async function signIn(name, role = 'user') {
  const user = await createUser(pool, { email: `${name}@example.test`, role });
  const { cookie } = await login(app.baseUrl, user.email, user.password);
  return { ...user, cookie };
}

test('GET /api/courses lists only my courses, with my role in each', async () => {
  const ana = await signIn('ana');
  const dan = await signIn('dan');
  const a = await createCourse(pool, { name: 'Algoritmi', members: { [ana.id]: 'student', [dan.id]: 'professor' } });
  const b = await createCourse(pool, { name: 'Baze de date', members: { [ana.id]: 'assistant' } });
  await createCourse(pool, { name: 'Compilatoare', members: { [dan.id]: 'student' } });

  const res = await request(app.baseUrl, '/api/courses', { cookie: ana.cookie });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), {
    courses: [
      { id: a.id, name: 'Algoritmi', role: 'student' },
      { id: b.id, name: 'Baze de date', role: 'assistant' },
    ],
  });
});

test('GET /api/courses is an empty list for someone in no course', async () => {
  const ana = await signIn('ana');
  await createCourse(pool, { name: 'Algoritmi' });
  const res = await request(app.baseUrl, '/api/courses', { cookie: ana.cookie });
  assert.deepEqual(await res.json(), { courses: [] });
});

test('GET /api/courses/:courseId gives a member the course, their role and its folders in order', async () => {
  const ana = await signIn('ana');
  const course = await createCourse(pool, {
    name: 'Algoritmi', members: { [ana.id]: 'student' }, folders: ['Teme', 'Examen', 'Altele'],
  });
  await createCourse(pool, { name: 'Alt curs', folders: ['Alt folder'] });

  const res = await request(app.baseUrl, `/api/courses/${course.id}`, { cookie: ana.cookie });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.deepEqual(body.course.folders.map((f) => f.name), ['Teme', 'Examen', 'Altele']);
  assert.ok(body.course.folders.every((f) => Number.isInteger(f.id)));
  delete body.course.folders;
  assert.deepEqual(body, { course: { id: course.id, name: 'Algoritmi', role: 'student' } });
});

test('a non-member, even an admin, cannot tell a real course from one that does not exist', async () => {
  const course = await createCourse(pool, { name: 'Algoritmi', folders: ['Teme'] });
  for (const viewer of [await signIn('ana'), await signIn('root', 'admin')]) {
    const answers = [];
    for (const id of [course.id, course.id + 1000]) {
      const res = await request(app.baseUrl, `/api/courses/${id}`, { cookie: viewer.cookie });
      answers.push([res.status, await res.text()]);
    }
    assert.deepEqual(answers[0], [404, '{"error":"not_found"}']);
    assert.deepEqual(answers[1], answers[0]);
  }
});

test('the membership check covers every path under a course, known or not', async () => {
  const ana = await signIn('ana');
  const course = await createCourse(pool);
  for (const path of ['', '/', '/anything', '/questions/1']) {
    for (const method of ['GET', 'POST', 'DELETE']) {
      const url = `/api/courses/${course.id}${path}`;
      const out = await request(app.baseUrl, url, { method, cookie: ana.cookie });
      assert.equal(out.status, 404, `${method} ${url}`);
      assert.deepEqual(await out.json(), { error: 'not_found' }, `${method} ${url}`);
      assert.equal((await request(app.baseUrl, url, { method })).status, 401, `${method} ${url} without a session`);
    }
  }
});

test('a course id that is not a valid number is a 404, never a 500', async () => {
  const ana = await signIn('ana');
  for (const id of ['abc', '0', '-1', '1.5', '1e3', '99999999999999999999', "1'--", '%00']) {
    const res = await request(app.baseUrl, `/api/courses/${id}`, { cookie: ana.cookie });
    assert.equal(res.status, 404, id);
  }
});

test('a removed member loses access at once', async () => {
  const ana = await signIn('ana');
  const course = await createCourse(pool, { members: { [ana.id]: 'student' } });
  const get = () => request(app.baseUrl, `/api/courses/${course.id}`, { cookie: ana.cookie });
  assert.equal((await get()).status, 200);
  await pool.query('DELETE FROM course_members WHERE user_id = $1', [ana.id]);
  assert.equal((await get()).status, 404);
});

test('the database accepts only the three course roles, one membership per user and course', async () => {
  const ana = await createUser(pool, { email: 'ana@example.test', role: 'user' });
  await assert.rejects(createCourse(pool, { members: { [ana.id]: 'admin' } }), /check constraint/);
  const course = await createCourse(pool, { members: { [ana.id]: 'student' } });
  await assert.rejects(
    pool.query("INSERT INTO course_members (course_id, user_id, role) VALUES ($1, $2, 'professor')", [course.id, ana.id]),
    /unique constraint/,
  );
});
