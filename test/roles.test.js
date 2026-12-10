import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { migrate, createPool, resetDb, createUser, startApp, request, login } from './helpers.js';

const ROLES = ['student', 'assistant', 'professor', 'admin'];

// Who gets 200; everyone else with a session gets 403, no session gets 401.
// The /api/*/ping routes are temporary probes (Q-011).
const MATRIX = {
  '/api/me': ['student', 'assistant', 'professor', 'admin'],
  '/api/admin/ping': ['admin'],
  '/api/staff/ping': ['assistant', 'professor'],
  '/api/professor/ping': ['professor'],
};

let pool;
let app;
const cookies = {};

before(async () => {
  await migrate('up');
  pool = createPool();
  await resetDb(pool);
  app = await startApp();
  for (const role of ROLES) {
    const user = await createUser(pool, { email: `${role}@example.test`, role });
    const { res, cookie } = await login(app.baseUrl, user.email, user.password);
    assert.equal(res.status, 200);
    cookies[role] = cookie;
  }
});
after(async () => {
  await app.stop();
  await pool.end();
});

// 10. role × route matrix
for (const [path, allowed] of Object.entries(MATRIX)) {
  for (const who of ['none', ...ROLES]) {
    const expected = who === 'none' ? 401 : allowed.includes(who) ? 200 : 403;
    test(`GET ${path} as ${who} → ${expected}`, async () => {
      const res = await request(app.baseUrl, path, { cookie: cookies[who] });
      assert.equal(res.status, expected);
      if (expected === 200 && path !== '/api/me') {
        assert.deepEqual(await res.json(), { ok: true });
      }
      if (expected === 200 && path === '/api/me') {
        assert.equal((await res.json()).user.role, who);
      }
    });
  }
}
