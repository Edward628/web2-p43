import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { migrate, createPool, resetDb, createUser, startApp, login, testEnv } from './helpers.js';

// D-008: DEV_INSECURE_COOKIE lets a local browser log in over plain http.
// It must never be usable in production.

const loadConfig = (env) => import('../src/config.js').then((m) => m.loadConfig(env));

let pool;
before(async () => {
  await migrate('up');
  pool = createPool();
});
after(() => pool.end());
beforeEach(() => resetDb(pool));

test('the app refuses to start when DEV_INSECURE_COOKIE is set with NODE_ENV=production', async () => {
  await assert.rejects(
    loadConfig(testEnv({ DEV_INSECURE_COOKIE: '1', NODE_ENV: 'production' })),
    (err) => {
      assert.match(err.message, /DEV_INSECURE_COOKIE/);
      assert.match(err.message, /production/);
      return true;
    },
  );
});

test('the insecure-cookie mode is off unless DEV_INSECURE_COOKIE is set', async () => {
  assert.equal((await loadConfig(testEnv())).insecureCookie, false);
  assert.equal((await loadConfig(testEnv({ NODE_ENV: 'production' }))).insecureCookie, false);
  assert.equal((await loadConfig(testEnv({ DEV_INSECURE_COOKIE: '1' }))).insecureCookie, true);
});

test('without DEV_INSECURE_COOKIE a plain-http login sets no cookie (Secure stays on)', async (t) => {
  const user = await createUser(pool, { email: 'ana@example.test', role: 'student' });
  const app = await startApp();
  t.after(() => app.stop());

  const { res, cookie } = await login(app.baseUrl, user.email, user.password, { https: false });
  assert.equal(res.status, 200);
  assert.equal(cookie, null);
});

test('with DEV_INSECURE_COOKIE a plain-http login sets a non-Secure cookie that works', async (t) => {
  const user = await createUser(pool, { email: 'ana@example.test', role: 'student' });
  const app = await startApp({ DEV_INSECURE_COOKIE: '1' });
  t.after(() => app.stop());

  const { res, cookie } = await login(app.baseUrl, user.email, user.password, { https: false });
  assert.equal(res.status, 200);
  const setCookie = res.headers.getSetCookie()[0];
  assert.doesNotMatch(setCookie, /;\s*Secure/i);
  assert.match(setCookie, /;\s*HttpOnly/i);
  assert.match(setCookie, /;\s*SameSite=Strict/i);

  const me = await fetch(app.baseUrl + '/api/me', { headers: { Cookie: cookie } });
  assert.equal(me.status, 200);
});

test('with DEV_INSECURE_COOKIE an https login still gets a Secure cookie', async (t) => {
  const user = await createUser(pool, { email: 'ana@example.test', role: 'student' });
  const app = await startApp({ DEV_INSECURE_COOKIE: '1' });
  t.after(() => app.stop());

  const { res } = await login(app.baseUrl, user.email, user.password);
  assert.match(res.headers.getSetCookie()[0], /;\s*Secure/i);
});
