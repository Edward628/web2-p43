// Shared test setup: a real Postgres (TEST_DATABASE_URL), the app on a random
// port, and small HTTP helpers. Every request looks like it came through
// Render's proxy: X-Forwarded-Proto https (so Secure cookies are sent) and an
// X-Forwarded-For client IP (trust proxy 1).
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import pg from 'pg';
import { runner } from 'node-pg-migrate';

// The app modules are imported when first used, so a test reaches its own
// assertions (and fails there) rather than failing at import time.
const loadConfig = (env) => import('../src/config.js').then((m) => m.loadConfig(env));
const createApp = (config) => import('../src/app.js').then((m) => m.createApp(config));
const hashPassword = (pw) => import('../src/auth/password.js').then((m) => m.hashPassword(pw));

export const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
if (!TEST_DATABASE_URL) {
  throw new Error('TEST_DATABASE_URL is not set (see .env.example)');
}

// One random session secret per test process, so an app restart keeps sessions valid.
const SESSION_SECRET = randomBytes(32).toString('hex');

export const DEFAULT_IP = '203.0.113.10';

export function testEnv(overrides = {}) {
  return { DATABASE_URL: TEST_DATABASE_URL, SESSION_SECRET, ...overrides };
}

export async function testConfig(overrides = {}) {
  return loadConfig(testEnv(overrides));
}

export function randomPassword() {
  return randomBytes(16).toString('hex');
}

export async function migrate(direction, databaseUrl = TEST_DATABASE_URL) {
  await runner({
    databaseUrl,
    dir: 'migrations',
    direction,
    migrationsTable: 'pgmigrations',
    count: direction === 'down' ? Infinity : undefined,
    log: () => {},
  });
}

export function createPool() {
  return new pg.Pool({ connectionString: TEST_DATABASE_URL });
}

export async function resetDb(pool) {
  await pool.query('TRUNCATE users, session, login_attempts RESTART IDENTITY CASCADE');
}

export async function createUser(pool, { email, role, password = randomPassword(), displayName }) {
  const hash = await hashPassword(password);
  const { rows } = await pool.query(
    `INSERT INTO users (email, display_name, password_hash, role)
     VALUES ($1, $2, $3, $4) RETURNING id`,
    [email.toLowerCase(), displayName ?? `Test ${role}`, hash, role],
  );
  return { id: rows[0].id, email: email.toLowerCase(), role, password };
}

export async function startApp(configOverrides = {}) {
  const { app, close } = await createApp(await testConfig(configOverrides));
  const server = app.listen(0);
  await once(server, 'listening');
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  return {
    baseUrl,
    async stop() {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
      await close();
    },
  };
}

// https: false sends a plain-http request (no X-Forwarded-Proto), like a local browser.
export async function request(baseUrl, path, { method = 'GET', body, cookie, ip = DEFAULT_IP, rawBody, https = true } = {}) {
  const headers = { 'X-Forwarded-For': ip };
  if (https) headers['X-Forwarded-Proto'] = 'https';
  if (cookie) headers.Cookie = cookie;
  let payload;
  if (rawBody !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = rawBody;
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  return fetch(baseUrl + path, { method, headers, body: payload, redirect: 'manual' });
}

// "name=value" of the session cookie, ready for a Cookie header.
export function sessionCookie(res) {
  const setCookie = res.headers.getSetCookie();
  return setCookie.length ? setCookie[0].split(';')[0] : null;
}

export async function login(baseUrl, email, password, opts = {}) {
  const res = await request(baseUrl, '/api/auth/login', {
    method: 'POST',
    body: { email, password, ...opts.extra },
    ip: opts.ip,
    https: opts.https,
  });
  // Wait for the whole body: express-session saves the session row before it
  // sends the last byte, so the row exists once the body is complete.
  await res.clone().arrayBuffer();
  return { res, cookie: sessionCookie(res) };
}

export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
