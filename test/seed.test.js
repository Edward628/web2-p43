import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import {
  migrate, createPool, resetDb, createUser, createCourse, randomPassword, startApp, login, TEST_DATABASE_URL,
} from './helpers.js';

const run = promisify(execFile);
const ROLES = ['STUDENT', 'ASSISTANT', 'PROFESSOR', 'ADMIN'];
let pool;

before(async () => {
  await migrate('up');
  pool = createPool();
});
after(() => pool.end());
beforeEach(() => resetDb(pool));

function accountsEnv() {
  const env = {};
  for (const role of ROLES) {
    env[`TEST_${role}_EMAIL`] = `${role.toLowerCase()}@example.test`;
    env[`TEST_${role}_PASSWORD`] = randomPassword();
  }
  return env;
}

// Runs the real script, with only the variables given (no .env).
function seed(accounts) {
  return run(process.execPath, ['scripts/seed-test-accounts.js'], {
    env: { PATH: process.env.PATH, DATABASE_URL: TEST_DATABASE_URL, ...accounts },
  });
}

// 11. the stored hash is argon2id, never the plaintext
test('the seed stores argon2id hashes, never the plaintext', async () => {
  const accounts = accountsEnv();
  await seed(accounts);
  const { rows } = await pool.query('SELECT email, password_hash FROM users');
  assert.equal(rows.length, 4);
  for (const row of rows) {
    const role = row.email.split('@')[0].toUpperCase();
    assert.match(row.password_hash, /^\$argon2id\$/);
    assert.ok(!row.password_hash.includes(accounts[`TEST_${role}_PASSWORD`]));
  }
});

// 12. idempotent, updates the password when the env value changes, refuses when a var is missing
test('the seed is idempotent and gives each account its role', async () => {
  const accounts = accountsEnv();
  await seed(accounts);
  await seed(accounts);
  const { rows } = await pool.query('SELECT email, role FROM users ORDER BY email');
  assert.deepEqual(rows, [
    { email: 'admin@example.test', role: 'admin' },
    { email: 'assistant@example.test', role: 'user' },
    { email: 'professor@example.test', role: 'user' },
    { email: 'student@example.test', role: 'user' },
  ]);
});

test('the seed updates a password when its env value changes', async (t) => {
  const accounts = accountsEnv();
  await seed(accounts);
  const oldPassword = accounts.TEST_STUDENT_PASSWORD;
  accounts.TEST_STUDENT_PASSWORD = randomPassword();
  await seed(accounts);
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM users')).rows[0].n, 4);

  const app = await startApp();
  t.after(() => app.stop());
  assert.equal((await login(app.baseUrl, accounts.TEST_STUDENT_EMAIL, oldPassword)).res.status, 401);
  assert.equal((await login(app.baseUrl, accounts.TEST_STUDENT_EMAIL, accounts.TEST_STUDENT_PASSWORD)).res.status, 200);
  assert.equal((await login(app.baseUrl, accounts.TEST_ADMIN_EMAIL, accounts.TEST_ADMIN_PASSWORD)).res.status, 200);
});

test('the seed refuses to run when any variable is missing, naming it', async () => {
  for (const name of Object.keys(accountsEnv())) {
    const accounts = accountsEnv();
    delete accounts[name];
    await assert.rejects(seed(accounts), (err) => {
      assert.notEqual(err.code, 0);
      assert.match(err.stderr, new RegExp(name));
      return true;
    });
  }
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM users')).rows[0].n, 0);
});

const FOLDERS = ['Teme și laborator', 'Proiect', 'Examen', 'Logistică', 'Altele'];

test('the seed puts the test accounts in one test course, the admin in none (D-014)', async () => {
  const accounts = accountsEnv();
  await seed(accounts);
  await seed(accounts);
  const courses = (await pool.query('SELECT id, name, is_test FROM courses')).rows;
  assert.deepEqual(courses.map(({ name, is_test: isTest }) => [name, isTest]), [['Curs de test', true]]);
  const members = await pool.query(
    `SELECT u.email, u.is_test, m.role FROM course_members m JOIN users u ON u.id = m.user_id ORDER BY u.email`,
  );
  assert.deepEqual(members.rows, [
    { email: 'assistant@example.test', is_test: true, role: 'assistant' },
    { email: 'professor@example.test', is_test: true, role: 'professor' },
    { email: 'student@example.test', is_test: true, role: 'student' },
  ]);
  const folders = await pool.query('SELECT name FROM folders ORDER BY position');
  assert.deepEqual(folders.rows.map((f) => f.name), FOLDERS);
});

// Every row that is not test data, as text, so any change shows.
async function pilotRows() {
  const { rows } = await pool.query(`
    SELECT 'user' AS kind, to_jsonb(u)::text AS row FROM users u WHERE NOT is_test
    UNION ALL SELECT 'course', to_jsonb(c)::text FROM courses c WHERE NOT is_test
    UNION ALL SELECT 'member', to_jsonb(m)::text FROM course_members m JOIN courses c ON c.id = m.course_id WHERE NOT c.is_test
    UNION ALL SELECT 'folder', to_jsonb(f)::text FROM folders f JOIN courses c ON c.id = f.course_id WHERE NOT c.is_test
    ORDER BY 1, 2`);
  return rows;
}

test('the seed leaves pilot accounts, courses, members and folders unchanged', async () => {
  const ana = await createUser(pool, { email: 'ana@example.test', role: 'user' });
  const dan = await createUser(pool, { email: 'dan@example.test', role: 'user' });
  // Same name as the test course: the seed finds its course by the mark, not the name.
  await createCourse(pool, {
    name: 'Curs de test', members: { [ana.id]: 'student', [dan.id]: 'professor' }, folders: ['Examen', 'Teme'],
  });
  const before = await pilotRows();
  assert.equal(before.length, 7);
  const accounts = accountsEnv();
  await seed(accounts);
  accounts.TEST_STUDENT_PASSWORD = randomPassword();
  await seed(accounts);
  assert.deepEqual(await pilotRows(), before);
});

test('the seed writes nothing when a test email belongs to a real account', async () => {
  await createUser(pool, { email: 'professor@example.test', role: 'user' });
  const before = await pilotRows();
  const accounts = accountsEnv();
  await assert.rejects(seed(accounts), (err) => {
    assert.match(err.stderr, /TEST_PROFESSOR_EMAIL/);
    assert.ok(!err.stderr.includes('professor@example.test'), 'an email was printed');
    return true;
  });
  assert.deepEqual(await pilotRows(), before);
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM users')).rows[0].n, 1);
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM courses')).rows[0].n, 0);
});
