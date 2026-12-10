import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { migrate, startApp, request } from './helpers.js';

before(async () => {
  await migrate('up');
});

// 1. /health 200 db ok
test('GET /health returns 200 with db ok', async (t) => {
  const app = await startApp();
  t.after(() => app.stop());
  const res = await request(app.baseUrl, '/health');
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { status: 'ok', db: 'ok' });
});

// 2. /health 503 when the DB is unreachable
test('GET /health returns 503 when the database is unreachable', async (t) => {
  // Port 1 on localhost is closed: the connection is refused.
  const app = await startApp({ DATABASE_URL: 'postgres://nobody:nothing@127.0.0.1:1/none' });
  t.after(() => app.stop());
  const res = await request(app.baseUrl, '/health');
  assert.equal(res.status, 503);
  assert.deepEqual(await res.json(), { status: 'error', db: 'error' });
});

// 15. CSP and Strict-Transport-Security headers present
test('responses carry a strict CSP and HSTS', async (t) => {
  const app = await startApp();
  t.after(() => app.stop());
  const res = await request(app.baseUrl, '/health');
  const csp = res.headers.get('content-security-policy');
  assert.ok(csp, 'Content-Security-Policy header missing');
  assert.match(csp, /default-src 'self'/);
  assert.match(csp, /script-src 'self'/);
  assert.match(csp, /style-src 'self'/);
  assert.doesNotMatch(csp, /unsafe-inline/);
  assert.ok(res.headers.get('strict-transport-security'), 'Strict-Transport-Security header missing');
});
