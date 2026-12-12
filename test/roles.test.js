import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { migrate, createPool, resetDb, createUser, createCourse, startApp, request, login } from './helpers.js';

// The member roles come from course_members (D-006). The admin and the outsider
// are signed in but are not members of the course.
const MEMBERS = ['student', 'assistant', 'professor'];
const SIGNED_IN = [...MEMBERS, 'outsider', 'admin'];

// Who gets 200, and what everyone else with a session gets; no session gets 401.
// A non-member gets 404, the same as for a course that does not exist.
const MATRIX = {
  '/api/me': { allowed: SIGNED_IN },
  '/api/courses': { allowed: SIGNED_IN },
  '/api/courses/:courseId': { allowed: MEMBERS, refused: 404 },
};

let pool;
let app;
let course;
const cookies = {};

before(async () => {
  await migrate('up');
  pool = createPool();
  await resetDb(pool);
  app = await startApp();
  const members = {};
  for (const who of SIGNED_IN) {
    const user = await createUser(pool, { email: `${who}@example.test`, role: who === 'admin' ? 'admin' : 'user' });
    if (MEMBERS.includes(who)) members[user.id] = who;
    const { res, cookie } = await login(app.baseUrl, user.email, user.password);
    assert.equal(res.status, 200);
    cookies[who] = cookie;
  }
  course = await createCourse(pool, { members });
});
after(async () => {
  await app.stop();
  await pool.end();
});

for (const [route, { allowed, refused }] of Object.entries(MATRIX)) {
  for (const who of ['none', ...SIGNED_IN]) {
    const expected = who === 'none' ? 401 : allowed.includes(who) ? 200 : refused;
    test(`GET ${route} as ${who} → ${expected}`, async () => {
      const res = await request(app.baseUrl, route.replace(':courseId', course.id), { cookie: cookies[who] });
      assert.equal(res.status, expected);
      if (route === '/api/me' && expected === 200) {
        assert.equal((await res.json()).user.role, who === 'admin' ? 'admin' : 'user');
      }
    });
  }
}

test('the temporary probe routes are gone (Q-011)', async () => {
  for (const path of ['/api/admin/ping', '/api/staff/ping', '/api/professor/ping']) {
    assert.equal((await request(app.baseUrl, path, { cookie: cookies.admin })).status, 404, path);
  }
});
