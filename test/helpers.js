// Shared test setup: a real Postgres (TEST_DATABASE_URL), the app on a random
// port, and small HTTP helpers. Every request looks like it came through
// Render's proxy: X-Forwarded-Proto https (so Secure cookies are sent) and an
// X-Forwarded-For client IP (trust proxy 1).
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import pg from 'pg';
import { runner } from 'node-pg-migrate';
import { connectionOptions } from '../src/db.js';

// The app modules are imported when first used, so a test reaches its own
// assertions (and fails there) rather than failing at import time.
const loadConfig = (env) => import('../src/config.js').then((m) => m.loadConfig(env));
const createApp = (config, deps) => import('../src/app.js').then((m) => m.createApp(config, deps));
const hashPassword = (pw) => import('../src/auth/password.js').then((m) => m.hashPassword(pw));

export const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
if (!TEST_DATABASE_URL) {
  throw new Error('TEST_DATABASE_URL is not set (see .env.example)');
}
// The tests drop and truncate everything: never on a database that is not on
// this machine (the live one holds real pilot data). Same rule as D-011.
if (connectionOptions(TEST_DATABASE_URL, {}).ssl) {
  throw new Error('TEST_DATABASE_URL is not a local database; the tests wipe it, so they refuse to run');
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

// count: how many migrations to run; by default all of them.
export async function migrate(direction, { count = direction === 'down' ? Infinity : undefined } = {}) {
  await runner({
    databaseUrl: TEST_DATABASE_URL,
    dir: 'migrations',
    direction,
    migrationsTable: 'pgmigrations',
    count,
    log: () => {},
  });
}

export function createPool() {
  return new pg.Pool({ connectionString: TEST_DATABASE_URL });
}

export async function resetDb(pool) {
  await pool.query('TRUNCATE users, courses, session, login_attempts RESTART IDENTITY CASCADE');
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

// members: { <user id>: <course role> }; folders: names, in order.
export async function createCourse(pool, { name = 'Curs', members = {}, folders = [] } = {}) {
  const { rows } = await pool.query('INSERT INTO courses (name) VALUES ($1) RETURNING id', [name]);
  const { id } = rows[0];
  for (const [userId, role] of Object.entries(members)) {
    await pool.query('INSERT INTO course_members (course_id, user_id, role) VALUES ($1, $2, $3)', [id, userId, role]);
  }
  for (const [position, folder] of folders.entries()) {
    await pool.query('INSERT INTO folders (course_id, name, position) VALUES ($1, $2, $3)', [id, folder, position]);
  }
  return { id, name };
}

// deps: what the app takes besides its config, e.g. a fake email transport.
export async function startApp(configOverrides = {}, deps = {}) {
  const { app, close, mailIdle } = await createApp(await testConfig(configOverrides), deps);
  const server = app.listen(0);
  await once(server, 'listening');
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  return {
    baseUrl,
    express: app,
    emailIdle: mailIdle, // resolves once the emails being sent are done
    async stop() {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
      await close();
    },
  };
}

// https: false sends a plain-http request (no X-Forwarded-Proto), like a local browser.
// file: a Buffer sent as it is, with fileType as its Content-Type (an upload).
export async function request(baseUrl, path, {
  method = 'GET', body, cookie, ip = DEFAULT_IP, rawBody, https = true, signal, file, fileType = 'application/octet-stream',
} = {}) {
  const headers = { 'X-Forwarded-For': ip };
  if (https) headers['X-Forwarded-Proto'] = 'https';
  if (cookie) headers.Cookie = cookie;
  let payload;
  if (file !== undefined) {
    headers['Content-Type'] = fileType;
    payload = file;
  } else if (rawBody !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = rawBody;
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  return fetch(baseUrl + path, { method, headers, body: payload, redirect: 'manual', signal });
}

// A Server-Sent Events stream. text(ms) waits ms and returns what arrived since
// the last call; close() ends the stream.
export async function openStream(baseUrl, path, opts = {}) {
  const controller = new AbortController();
  const res = await request(baseUrl, path, { ...opts, signal: controller.signal });
  const decoder = new TextDecoder();
  let received = '';
  if (res.body) {
    (async () => {
      for await (const chunk of res.body) received += decoder.decode(chunk, { stream: true });
    })().catch(() => {}); // aborted by close()
  }
  return {
    res,
    async text(ms = 150) {
      await sleep(ms);
      const text = received;
      received = '';
      return text;
    },
    // Waits up to ms for a first event, and returns what arrived.
    async event(ms = 2000) {
      const end = Date.now() + ms;
      while (!received.includes('data:') && Date.now() < end) await sleep(10);
      return this.text(20);
    },
    close: () => controller.abort(),
  };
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
