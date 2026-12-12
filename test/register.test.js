// POST /api/register: an account is created only from a valid invite (D-012).
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import {
  migrate, createPool, resetDb, createUser, createCourse, randomPassword, startApp, request, login, sessionCookie,
} from './helpers.js';

let pool;
let app;
let course;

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
  course = await createCourse(pool, { name: 'Algoritmi' });
});

async function invite({ role = 'student', maxUses = 1, expires = '1 day', revoked = false } = {}) {
  const token = randomBytes(32).toString('base64url');
  await pool.query(
    `INSERT INTO course_invites (course_id, role, token_hash, max_uses, expires_at, revoked_at)
     VALUES ($1, $2, $3, $4, now() + $5::interval, CASE WHEN $6 THEN now() END)`,
    [course.id, role, createHash('sha256').update(token).digest('hex'), maxUses, expires, revoked],
  );
  return token;
}

const form = (token, overrides = {}) => ({
  token, displayName: 'Ana Popescu', email: 'ana@example.test', password: 'zece-chars', ...overrides,
});
const register = (body) => request(app.baseUrl, '/api/register', { method: 'POST', body });
const count = async (table) => (await pool.query(`SELECT count(*)::int AS n FROM ${table}`)).rows[0].n;
const uses = async () => (await pool.query('SELECT uses FROM course_invites')).rows[0].uses;

test('a valid invite creates the account, the membership and a session', async () => {
  const password = randomPassword();
  const res = await register(form(await invite(), { email: 'Ana@Example.test', displayName: '  Ana \n Popescu ', password }));
  assert.equal(res.status, 201);
  const cookie = sessionCookie(res);
  const { user } = await res.json();
  assert.deepEqual(user, { id: user.id, email: 'ana@example.test', displayName: 'Ana Popescu', role: 'user' });

  const courses = await request(app.baseUrl, '/api/courses', { cookie });
  assert.deepEqual(await courses.json(), { courses: [{ id: course.id, name: 'Algoritmi', role: 'student' }] });
  assert.equal((await login(app.baseUrl, 'ana@example.test', password)).res.status, 200);

  const { rows } = await pool.query('SELECT password_hash, is_test FROM users');
  assert.match(rows[0].password_hash, /^\$argon2id\$/);
  assert.equal(rows[0].is_test, false);
  assert.equal(await uses(), 1);
});

test('the role comes from the invite; a role, course or mark in the body is ignored', async () => {
  const other = await createCourse(pool, { name: 'Alt curs' });
  const token = await invite();
  const res = await register({ ...form(token), role: 'professor', courseId: other.id, isTest: true, is_test: true });
  assert.equal(res.status, 201);
  assert.equal((await res.json()).user.role, 'user');
  const { rows } = await pool.query('SELECT course_id, role FROM course_members');
  assert.deepEqual(rows, [{ course_id: course.id, role: 'student' }]);
  assert.equal((await pool.query('SELECT is_test FROM users')).rows[0].is_test, false);
});

test('a staff invite gives the staff role', async () => {
  assert.equal((await register(form(await invite({ role: 'professor' })))).status, 201);
  assert.equal((await pool.query('SELECT role FROM course_members')).rows[0].role, 'professor');
});

test('an expired, revoked, used up or unknown invite gets the same answer and creates nothing', async () => {
  const used = await invite();
  assert.equal((await register(form(used, { email: 'first@example.test' }))).status, 201);
  const bad = {
    used,
    expired: await invite({ expires: '-1 second' }),
    revoked: await invite({ revoked: true }),
    unknown: randomBytes(32).toString('base64url'),
    'not a token': 'x',
  };
  for (const [name, token] of Object.entries(bad)) {
    const res = await register(form(token));
    assert.equal(res.status, 404, name);
    assert.deepEqual(await res.json(), { error: 'invalid_invite' }, name);
    assert.equal(res.headers.getSetCookie().length, 0, name);
  }
  assert.equal(await count('users'), 1);
  assert.equal(await count('course_members'), 1);
});

test('people racing for the last places: exactly as many accounts as places', async () => {
  const token = await invite({ maxUses: 2 });
  const all = await Promise.all(
    Array.from({ length: 6 }, (_, i) => register(form(token, { email: `s${i}@example.test` }))),
  );
  assert.deepEqual(all.map((r) => r.status).sort(), [201, 201, 404, 404, 404, 404]);
  assert.equal(await count('users'), 2);
  assert.equal(await count('course_members'), 2);
  assert.equal(await uses(), 2);
});

test('an email that has an account is a 409, changes nothing and uses no place', async () => {
  const ana = await createUser(pool, { email: 'ana@example.test', role: 'user', displayName: 'Ana' });
  const before = (await pool.query('SELECT * FROM users')).rows;
  const res = await register(form(await invite(), { email: 'ANA@example.test' }));
  assert.equal(res.status, 409);
  assert.deepEqual(await res.json(), { error: 'email_taken' });
  assert.deepEqual((await pool.query('SELECT * FROM users')).rows, before);
  assert.equal(await count('course_members'), 0);
  assert.equal(await uses(), 0);
  assert.equal((await login(app.baseUrl, ana.email, ana.password)).res.status, 200);
});

test('the same form sent twice at once makes one account and uses one place', async () => {
  const token = await invite({ maxUses: 5 });
  const all = await Promise.all([register(form(token)), register(form(token))]);
  assert.deepEqual(all.map((r) => r.status).sort(), [201, 409]);
  assert.equal(await count('users'), 1);
  assert.equal(await uses(), 1);
});

test('a password under 10 characters is refused, 10 is enough', async () => {
  const token = await invite();
  const res = await register(form(token, { password: '123456789' }));
  assert.equal(res.status, 400);
  assert.deepEqual(await res.json(), { error: 'password_too_short' });
  assert.equal(await uses(), 0);
  assert.equal((await register(form(token, { password: '1234567890' }))).status, 201);
});

test('a malformed body is a 400 and uses no place', async () => {
  const token = await invite();
  const bad = [
    { displayName: undefined }, { displayName: '  ' }, { displayName: '​' }, { displayName: 'a'.repeat(101) },
    { displayName: ['Ana'] }, { email: '' }, { email: 'ana' }, { email: 'a b@example.test' }, { email: 'a\u0000@example.test' }, { email: { a: 1 } },
    { email: `${'a'.repeat(250)}@example.test` }, { password: undefined }, { password: 1234567890 }, { token: undefined }, { token: [token] },
  ];
  for (const overrides of bad) {
    const res = await register(form(token, overrides));
    assert.equal(res.status, 400, JSON.stringify(overrides));
    assert.deepEqual(await res.json(), { error: 'bad_request' }, JSON.stringify(overrides));
  }
  assert.equal((await register({})).status, 400);
  assert.equal(await count('users'), 0);
  assert.equal(await uses(), 0);
});

test('the database refuses a staff invite for more than one person', async () => {
  await assert.rejects(invite({ role: 'professor', maxUses: 2 }), /check constraint/);
  await assert.rejects(invite({ role: 'assistant', maxUses: 2 }), /check constraint/);
});
