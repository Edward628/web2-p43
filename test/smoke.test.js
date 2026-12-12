// scripts/smoke.sh <url> against the app on a random port: health 200,
// /api/me 401 without a session, then for each test account login 200,
// /api/me 200 with the returned cookie, and the account's role: admin from
// /api/me, the course roles from /api/courses (D-006).
// The app runs with DEV_INSECURE_COOKIE (D-008), as a local http server needs.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { migrate, startApp, createPool, resetDb, createUser, createCourse } from './helpers.js';

const SMOKE = fileURLToPath(new URL('../scripts/smoke.sh', import.meta.url));
const ROLES = ['student', 'assistant', 'professor', 'admin'];

let app;
let pool;
let accounts;

// Async on purpose: the app answers the script from this same process.
function runSmoke(args, env) {
  return new Promise((resolve) => {
    execFile('bash', [SMOKE, ...args], { env: { PATH: process.env.PATH, ...env }, timeout: 60_000 },
      (err, stdout, stderr) => resolve({ code: err ? (err.code ?? 1) : 0, output: stdout + stderr }));
  });
}

function accountEnv(list) {
  const env = {};
  for (const { role, email, password } of list) {
    env[`TEST_${role.toUpperCase()}_EMAIL`] = email;
    env[`TEST_${role.toUpperCase()}_PASSWORD`] = password;
  }
  return env;
}

function assertNoSecrets(output, list) {
  for (const { email, password } of list) {
    assert.ok(!output.includes(password), 'a password was printed');
    assert.ok(!output.includes(email), 'an email was printed');
  }
}

before(async () => {
  await migrate('up');
  pool = createPool();
  app = await startApp({ DEV_INSECURE_COOKIE: '1' });
});
after(async () => {
  await app.stop();
  await pool.end();
});
beforeEach(async () => {
  await resetDb(pool);
  accounts = [];
  for (const role of ROLES) {
    // A quote and a backslash, so the script must escape its JSON.
    const password = `pw"\\${role}-${Math.random().toString(36).slice(2)}`;
    const user = await createUser(pool, {
      email: `smoke-${role}@example.test`, role: role === 'admin' ? 'admin' : 'user', password,
    });
    accounts.push({ ...user, role });
  }
  const members = accounts.filter((a) => a.role !== 'admin').map((a) => [a.id, a.role]);
  await createCourse(pool, { name: 'Curs de test', members: Object.fromEntries(members) });
});

test('smoke.sh passes against a healthy app with the four test accounts', async () => {
  const { code, output } = await runSmoke([app.baseUrl], accountEnv(accounts));
  assert.equal(code, 0, output);
  assertNoSecrets(output, accounts);
});

test('smoke.sh accepts the URL with a trailing slash', async () => {
  const { code, output } = await runSmoke([`${app.baseUrl}/`], accountEnv(accounts));
  assert.equal(code, 0, output);
});

test('smoke.sh fails on a wrong password, names the role, and prints no secret', async () => {
  const wrong = accounts.map((a) => (a.role === 'professor' ? { ...a, password: 'wrong-password' } : a));
  const { code, output } = await runSmoke([app.baseUrl], accountEnv(wrong));
  assert.notEqual(code, 0);
  assert.match(output, /professor/);
  assertNoSecrets(output, [...accounts, ...wrong]);
});

test('smoke.sh fails when an account has another role than its variable says', async () => {
  // The student variables point at the admin account.
  const swapped = accounts.map((a) => (a.role === 'student' ? { ...accounts[3], role: 'student' } : a));
  const { code, output } = await runSmoke([app.baseUrl], accountEnv(swapped));
  assert.notEqual(code, 0);
  assert.match(output, /student/);
});

test('smoke.sh fails without a URL, and names a missing variable', async () => {
  const noUrl = await runSmoke([], accountEnv(accounts));
  assert.notEqual(noUrl.code, 0);
  assert.match(noUrl.output, /usage/i);

  const env = accountEnv(accounts);
  delete env.TEST_ASSISTANT_PASSWORD;
  const missing = await runSmoke([app.baseUrl], env);
  assert.notEqual(missing.code, 0);
  assert.match(missing.output, /TEST_ASSISTANT_PASSWORD/);
});

test('smoke.sh fails when /health does not answer 200', async () => {
  const { code, output } = await runSmoke(['http://127.0.0.1:9'], { ...accountEnv(accounts), SMOKE_HEALTH_WAIT: '2' });
  assert.notEqual(code, 0);
  assert.match(output, /health/i);
});
