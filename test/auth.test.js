import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  migrate, createPool, resetDb, createUser, startApp, request, login, sessionCookie, sleep,
} from './helpers.js';

const SEVEN_DAYS_S = 7 * 24 * 60 * 60;
let pool;

before(async () => {
  await migrate('up');
  pool = createPool();
});
after(() => pool.end());
beforeEach(() => resetDb(pool));

function setCookieHeader(res) {
  const all = res.headers.getSetCookie();
  assert.equal(all.length, 1, `expected one Set-Cookie, got ${all.length}`);
  return all[0];
}

// 4. login ok → 200; Set-Cookie has HttpOnly, Secure, SameSite=Strict
test('login with the right password returns the user and a hardened session cookie', async (t) => {
  const user = await createUser(pool, { email: 'Ana@Example.test', role: 'student', displayName: 'Ana Pop' });
  const app = await startApp();
  t.after(() => app.stop());

  const { res } = await login(app.baseUrl, 'ana@example.test', user.password);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), {
    user: { id: user.id, email: 'ana@example.test', displayName: 'Ana Pop', role: 'student' },
  });
  const cookie = setCookieHeader(res);
  assert.match(cookie, /;\s*HttpOnly/i);
  assert.match(cookie, /;\s*Secure/i);
  assert.match(cookie, /;\s*SameSite=Strict/i);
});

// 5. wrong password and unknown email → same 401 and same body
test('wrong password and unknown email get the same 401 and body', async (t) => {
  await createUser(pool, { email: 'ana@example.test', role: 'student' });
  const app = await startApp();
  t.after(() => app.stop());

  const wrong = await login(app.baseUrl, 'ana@example.test', 'not-the-password');
  const unknown = await login(app.baseUrl, 'nobody@example.test', 'not-the-password');
  assert.equal(wrong.res.status, 401);
  assert.equal(unknown.res.status, 401);
  assert.deepEqual(await wrong.res.json(), await unknown.res.json());
  assert.equal(wrong.cookie, null);
  assert.equal(unknown.cookie, null);
});

test('a malformed login body is a 400', async (t) => {
  const app = await startApp();
  t.after(() => app.stop());

  for (const body of [{}, { email: 'a@example.test' }, { password: 'x' }, { email: 5, password: 'x' }, { email: 'a\u0000@x', password: 'x' }]) {
    const res = await request(app.baseUrl, '/api/auth/login', { method: 'POST', body });
    assert.equal(res.status, 400, JSON.stringify(body));
  }
  const res = await request(app.baseUrl, '/api/auth/login', { method: 'POST', rawBody: '{not json' });
  assert.equal(res.status, 400);
});

// 6. role in the login body ignored
test('a role in the login body is ignored', async (t) => {
  const user = await createUser(pool, { email: 'ana@example.test', role: 'student' });
  const app = await startApp();
  t.after(() => app.stop());

  const { res, cookie } = await login(app.baseUrl, user.email, user.password, { extra: { role: 'admin' } });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).user.role, 'student');
  const me = await request(app.baseUrl, '/api/me', { cookie });
  assert.equal(me.status, 200);
  assert.equal((await me.json()).user.role, 'student');
  const { rows } = await pool.query('SELECT role FROM users WHERE id = $1', [user.id]);
  assert.equal(rows[0].role, 'student');
});

// 7. session survives an app restart
test('a session survives an app restart', async () => {
  const user = await createUser(pool, { email: 'ana@example.test', role: 'student' });
  const first = await startApp();
  const { cookie } = await login(first.baseUrl, user.email, user.password);
  assert.ok(cookie);
  await first.stop();

  const second = await startApp();
  try {
    const me = await request(second.baseUrl, '/api/me', { cookie });
    assert.equal(me.status, 200);
    assert.equal((await me.json()).user.email, user.email);
  } finally {
    await second.stop();
  }
});

// 8. logout destroys the session row; the old cookie → 401
test('logout destroys the session and the old cookie no longer works', async (t) => {
  const user = await createUser(pool, { email: 'ana@example.test', role: 'student' });
  const app = await startApp();
  t.after(() => app.stop());

  const { cookie } = await login(app.baseUrl, user.email, user.password);
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM session')).rows[0].n, 1);

  const out = await request(app.baseUrl, '/api/auth/logout', { method: 'POST', cookie });
  assert.equal(out.status, 204);
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM session')).rows[0].n, 0);

  const me = await request(app.baseUrl, '/api/me', { cookie });
  assert.equal(me.status, 401);
});

test('GET /api/me without a session is a 401', async (t) => {
  const app = await startApp();
  t.after(() => app.stop());
  const res = await request(app.baseUrl, '/api/me');
  assert.equal(res.status, 401);
});

// 14. rolling session: expire moves forward on each request; cookie lifetime 7 days
test('the session is rolling: each request moves the expiry forward by 7 days', async (t) => {
  const user = await createUser(pool, { email: 'ana@example.test', role: 'student' });
  const app = await startApp();
  t.after(() => app.stop());

  const { res: loginRes, cookie } = await login(app.baseUrl, user.email, user.password);
  assertSevenDayCookie(setCookieHeader(loginRes));
  const before = await sessionExpire();

  await sleep(1100); // the store keeps whole seconds
  const me = await request(app.baseUrl, '/api/me', { cookie });
  assert.equal(me.status, 200);
  const refreshed = setCookieHeader(me);
  assertSevenDayCookie(refreshed);
  assert.equal(sessionCookie(me), cookie);
  // express-session touches the store without holding the response: give it a moment.
  let after = await sessionExpire();
  for (let i = 0; i < 20 && after <= before; i++) {
    await sleep(50);
    after = await sessionExpire();
  }
  assert.ok(after > before, `expire did not move forward: ${before.toISOString()} → ${after.toISOString()}`);
});

async function sessionExpire() {
  const { rows } = await pool.query('SELECT expire FROM session');
  assert.equal(rows.length, 1);
  return rows[0].expire;
}

// express-session writes the lifetime as Expires (not Max-Age): now + maxAge.
function assertSevenDayCookie(setCookie) {
  const match = /;\s*Expires=([^;]+)/i.exec(setCookie);
  assert.ok(match, `no Expires in ${setCookie}`);
  const secondsLeft = (Date.parse(match[1]) - Date.now()) / 1000;
  assert.ok(Math.abs(secondsLeft - SEVEN_DAYS_S) < 5, `cookie lifetime is ${secondsLeft}s, expected ${SEVEN_DAYS_S}s`);
}
