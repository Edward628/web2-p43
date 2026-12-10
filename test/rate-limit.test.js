import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { migrate, createPool, resetDb, createUser, startApp, login } from './helpers.js';

const IP1 = '198.51.100.1';
const IP2 = '198.51.100.2';
let pool;

before(async () => {
  await migrate('up');
  pool = createPool();
});
after(() => pool.end());
beforeEach(() => resetDb(pool));

async function failTimes(baseUrl, email, ip, times) {
  for (let i = 1; i <= times; i++) {
    const { res } = await login(baseUrl, email, 'wrong-password', { ip });
    assert.equal(res.status, 401, `attempt ${i} for ${email} from ${ip}`);
  }
}

// 9. 10 failures per (email, IP) in 60 s, then 429; other keys unaffected; survives a restart
test('the 11th failed login for the same email and IP is a 429, other keys are not limited', async () => {
  const a = await createUser(pool, { email: 'a@example.test', role: 'student' });
  const b = await createUser(pool, { email: 'b@example.test', role: 'student' });
  let app = await startApp();
  try {
    await failTimes(app.baseUrl, a.email, IP1, 10);

    const limited = await login(app.baseUrl, a.email, 'wrong-password', { ip: IP1 });
    assert.equal(limited.res.status, 429);
    const limitedBody = await limited.res.json();
    // Even the right password is refused while limited.
    assert.equal((await login(app.baseUrl, a.email, a.password, { ip: IP1 })).res.status, 429);
    // The email is case-insensitive for the limit.
    assert.equal((await login(app.baseUrl, 'A@Example.test', 'wrong-password', { ip: IP1 })).res.status, 429);

    assert.equal((await login(app.baseUrl, a.email, 'wrong-password', { ip: IP2 })).res.status, 401);
    assert.equal((await login(app.baseUrl, b.email, 'wrong-password', { ip: IP1 })).res.status, 401);

    // The 429 body does not reveal whether the account exists.
    await failTimes(app.baseUrl, 'ghost@example.test', IP1, 10);
    const ghost = await login(app.baseUrl, 'ghost@example.test', 'wrong-password', { ip: IP1 });
    assert.equal(ghost.res.status, 429);
    assert.deepEqual(await ghost.res.json(), limitedBody);

    await app.stop();
    app = await startApp();
    assert.equal((await login(app.baseUrl, a.email, 'wrong-password', { ip: IP1 })).res.status, 429);
  } finally {
    await app.stop();
  }
});

test('a successful login does not reset the failure count', async (t) => {
  const a = await createUser(pool, { email: 'a@example.test', role: 'student' });
  const app = await startApp();
  t.after(() => app.stop());

  await failTimes(app.baseUrl, a.email, IP1, 5);
  assert.equal((await login(app.baseUrl, a.email, a.password, { ip: IP1 })).res.status, 200);
  await failTimes(app.baseUrl, a.email, IP1, 5);
  assert.equal((await login(app.baseUrl, a.email, a.password, { ip: IP1 })).res.status, 429);
});

test('failures older than 60 seconds no longer count', async (t) => {
  const a = await createUser(pool, { email: 'a@example.test', role: 'student' });
  const app = await startApp();
  t.after(() => app.stop());

  await failTimes(app.baseUrl, a.email, IP1, 10);
  assert.equal((await login(app.baseUrl, a.email, a.password, { ip: IP1 })).res.status, 429);
  // Age the recorded failures past the window instead of waiting a minute.
  await pool.query("UPDATE login_attempts SET attempted_at = attempted_at - interval '61 seconds'");
  assert.equal((await login(app.baseUrl, a.email, a.password, { ip: IP1 })).res.status, 200);
});
