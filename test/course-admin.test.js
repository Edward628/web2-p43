// scripts/course-admin.js: the owner's script for the pilot course, its invite
// links and password resets (D-012).
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import {
  migrate, createPool, resetDb, createUser, createCourse, startApp, request, login, TEST_DATABASE_URL,
} from './helpers.js';

const run = promisify(execFile);
const SITE = 'https://app.example.test';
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

const admin = async (...args) => (await run(process.execPath, ['scripts/course-admin.js', ...args], {
  env: { PATH: process.env.PATH, DATABASE_URL: TEST_DATABASE_URL },
})).stdout;
const refuses = (args, message) => assert.rejects(admin(...args), (err) => {
  assert.equal(err.code, 1);
  assert.match(err.stderr, message);
  return true;
});
const inviteArgs = (courseId, role, maxUses) => [
  'create-invite', '--course', String(courseId), '--role', role, '--max-uses', String(maxUses), '--days', '7', '--site', SITE,
];
const registerWith = (token, email) => request(app.baseUrl, '/api/register', {
  method: 'POST', body: { token, displayName: 'Ana', email, password: 'zece-chars' },
});

test('create-course makes a course with its folders in order, and refuses the same name twice', async () => {
  const args = ['create-course', '--name', 'Ingineria sistemelor', '--folder', 'Teme', '--folder', 'Altele'];
  const out = await admin(...args);
  const { rows } = await pool.query('SELECT id, name, is_test FROM courses');
  assert.deepEqual(rows, [{ id: rows[0].id, name: 'Ingineria sistemelor', is_test: false }]);
  assert.match(out, new RegExp(`course ${rows[0].id}\\b`, 'i'));
  const folders = await pool.query('SELECT name FROM folders ORDER BY position');
  assert.deepEqual(folders.rows.map((f) => f.name), ['Teme', 'Altele']);
  await refuses(args, /already/);
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM courses')).rows[0].n, 1);
});

test('create-invite prints a link that works; the database holds only the hash', async () => {
  const course = await createCourse(pool);
  const out = await admin(...inviteArgs(course.id, 'student', 2));
  const token = out.match(new RegExp(`${SITE}/join\\.html#([\\w-]{43})\\s`))[1];
  const { rows } = await pool.query('SELECT * FROM course_invites');
  assert.ok(!JSON.stringify(rows).includes(token), 'the token is stored');
  const days = (rows[0].expires_at - Date.now()) / 86_400_000;
  assert.ok(days > 6.9 && days <= 7, `expires in ${days} days`);
  assert.equal((await registerWith(token, 'ana@example.test')).status, 201);
});

test('revoke-invite stops the link', async () => {
  const course = await createCourse(pool);
  const out = await admin(...inviteArgs(course.id, 'student', 2));
  const token = out.match(/#([\w-]{43})\s/)[1];
  await admin('revoke-invite', '--invite', out.match(/invite (\d+)/i)[1]);
  assert.equal((await registerWith(token, 'ana@example.test')).status, 404);
  await refuses(['revoke-invite', '--invite', '9999'], /no such invite/i);
});

test('create-invite refuses the test course, a missing course, shared staff links and bad values', async () => {
  const course = await createCourse(pool);
  const { rows } = await pool.query("INSERT INTO courses (name, is_test) VALUES ('Curs de test', true) RETURNING id");
  await refuses(inviteArgs(rows[0].id, 'student', 2), /test course/);
  await refuses(inviteArgs(9999, 'student', 2), /no such course/i);
  await refuses(inviteArgs(course.id, 'professor', 2), /single-use/);
  await refuses(inviteArgs(course.id, 'admin', 1), /role/);
  await refuses(inviteArgs(course.id, 'student', 0), /max-uses/);
  await refuses(inviteArgs(course.id, 'student', 'x'), /max-uses/);
  await refuses(['create-invite', '--course', String(course.id)], /role/);
  await refuses(['nope'], /usage/i);
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM course_invites')).rows[0].n, 0);
});

test('reset-password gives a new password and ends only that person\'s sessions', async () => {
  const ana = await createUser(pool, { email: 'ana@example.test', role: 'user' });
  const dan = await createUser(pool, { email: 'dan@example.test', role: 'user' });
  const { cookie: anaCookie } = await login(app.baseUrl, ana.email, ana.password);
  const { cookie: danCookie } = await login(app.baseUrl, dan.email, dan.password);

  const out = await admin('reset-password', '--email', 'Ana@example.test');
  const password = out.match(/password: (\S+)/i)[1];
  assert.equal((await request(app.baseUrl, '/api/me', { cookie: anaCookie })).status, 401);
  assert.equal((await request(app.baseUrl, '/api/me', { cookie: danCookie })).status, 200);
  assert.equal((await login(app.baseUrl, ana.email, ana.password)).res.status, 401);
  assert.equal((await login(app.baseUrl, ana.email, password)).res.status, 200);
  await refuses(['reset-password', '--email', 'nobody@example.test'], /no such account/i);
});
