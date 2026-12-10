import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { migrate, createPool, resetDb, randomPassword, startApp, login, TEST_DATABASE_URL } from './helpers.js';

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
    { email: 'assistant@example.test', role: 'assistant' },
    { email: 'professor@example.test', role: 'professor' },
    { email: 'student@example.test', role: 'student' },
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
