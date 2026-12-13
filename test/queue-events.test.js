// Live updates of the queue (D-020): a member's page subscribes to a stream,
// and every change of the course's queue sends it one word, "changed", and
// nothing else; the page then reads its own view through GET /queue.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter, once } from 'node:events';
import { spawn } from 'node:child_process';
import { migrate, createPool, resetDb, createUser, createCourse, startApp, request, login, openStream, sleep, testEnv } from './helpers.js';
import { createHub } from '../src/live.js';

const CHANGED = 'data: changed\n\n';
const ROLE = { ana: 'student', ion: 'student', professor: 'professor', outsider: null };
let pool;
let app;
let course;
let other; // a second course, where everyone is a member too
let folderId;
const people = {};
const streams = [];

before(async () => {
  await migrate('up');
  pool = createPool();
  app = await startApp();
});
after(async () => {
  await app.stop();
  await pool.end();
});
beforeEach(async () => {
  for (const stream of streams.splice(0)) stream.close();
  await resetDb(pool);
  const members = {};
  for (const [who, role] of Object.entries(ROLE)) {
    const user = await createUser(pool, { email: `${who}@example.test`, role: 'user', displayName: `Nume-${who}` });
    people[who] = { ...user, cookie: (await login(app.baseUrl, user.email, user.password)).cookie };
    if (role) members[user.id] = role;
  }
  course = await createCourse(pool, { members, folders: ['Teme', 'Examen'] });
  other = await createCourse(pool, { name: 'Alt curs', members, folders: ['Teme'] });
  folderId = (await pool.query('SELECT id FROM folders WHERE course_id = $1 ORDER BY position LIMIT 1', [course.id])).rows[0].id;
});

const send = (method, path, who, body, courseId = course.id) => request(app.baseUrl, `/api/courses/${courseId}${path}`, { method, cookie: people[who].cookie, body });
async function listen(who, courseId = course.id) {
  const stream = await openStream(app.baseUrl, `/api/courses/${courseId}/queue/events`, { cookie: people[who]?.cookie });
  streams.push(stream);
  if (stream.res.status === 200) await stream.text(50); // what the server sends on connecting
  return stream;
}
async function open(courseId = course.id) {
  const res = await send('POST', '/sessions', 'professor', { mode: 'in_person', place: 'Sala BM 204' }, courseId);
  assert.equal(res.status, 201);
  return (await res.json()).session.id;
}

test('a member gets a stream that says only "changed"', async () => {
  const stream = await listen('ana');
  assert.equal(stream.res.status, 200);
  assert.match(stream.res.headers.get('content-type'), /^text\/event-stream/);
  assert.match(stream.res.headers.get('cache-control'), /no-cache/);
  await open();
  assert.equal(await stream.event(), CHANGED);
});

test('every change of the queue reaches staff and students', async () => {
  const ana = await listen('ana');
  const professor = await listen('professor');
  const session = await open();
  const steps = [
    ['open', null],
    ['priority', () => send('PUT', `/sessions/${session}/priority`, 'professor', { folderId })],
    ['join', () => send('POST', `/sessions/${session}/entries`, 'ana', { subject: 'Tema', kind: 'long', folderId })],
    ['second join', () => send('POST', `/sessions/${session}/entries`, 'ion', { subject: 'Alta', kind: 'long', folderId })],
    ['kind', async () => send('PUT', `/sessions/${session}/entries/${await entryOf('ana')}/kind`, 'professor', { kind: 'short' })],
    ['call', () => send('POST', `/sessions/${session}/next`, 'professor')],
    ['done', async () => send('PUT', `/sessions/${session}/entries/${await entryOf('ana')}/done`, 'professor')],
    ['call again', () => send('POST', `/sessions/${session}/next`, 'professor')],
    ['no-show', async () => {
      const id = await entryOf('ion');
      await pool.query("UPDATE queue_entries SET called_at = now() - interval '6 minutes' WHERE id = $1", [id]);
      return send('PUT', `/sessions/${session}/entries/${id}/no-show`, 'professor');
    }],
    ['rejoin', () => send('POST', `/sessions/${session}/entries`, 'ion', { subject: 'Din nou', kind: 'short', folderId })],
    ['leave', () => send('DELETE', `/sessions/${session}/entries/mine`, 'ion')],
    ['close', () => send('DELETE', `/sessions/${session}`, 'professor')],
  ];
  for (const [step, run] of steps) {
    if (run) assert.ok((await run()).ok, step);
    for (const stream of [ana, professor]) assert.match(await stream.event(), /^(data: changed\n\n)+$/, step);
  }
});

async function entryOf(who) {
  const { rows } = await pool.query('SELECT id FROM queue_entries WHERE user_id = $1 ORDER BY id DESC LIMIT 1', [people[who].id]);
  return rows[0].id;
}

test('a refused request announces nothing', async () => {
  const session = await open();
  assert.equal((await send('POST', `/sessions/${session}/entries`, 'ana', { subject: 'Tema', kind: 'long', folderId })).status, 201);
  const stream = await listen('professor');
  const refused = [
    send('POST', `/sessions/${session}/next`, 'ana'), // 403
    send('POST', `/sessions/${session}/entries`, 'ana', { subject: 'Tema', kind: 'long', folderId }), // 409 in_queue
    send('POST', `/sessions/${session}/entries`, 'ion', { subject: '', kind: 'long', folderId }), // 400
    send('POST', '/sessions', 'professor', { mode: 'in_person', place: 'Alta sala' }), // 409 session_open
    send('PUT', `/sessions/${session}/entries/999999/done`, 'professor'), // 404
    send('GET', '/queue', 'ana'),
  ];
  for (const res of await Promise.all(refused)) assert.ok(res.status === 200 || res.status >= 400);
  assert.equal(await stream.text(300), '');
});

test('a change in one course is not announced in another', async () => {
  const elsewhere = await listen('ana', other.id);
  const here = await listen('ana');
  await open();
  assert.equal(await here.event(), CHANGED);
  assert.equal(await elsewhere.text(200), '');
  await open(other.id);
  assert.equal(await elsewhere.event(), CHANGED);
});

test('only members get a stream', async () => {
  assert.equal((await listen('outsider')).res.status, 404);
  const anonymous = await openStream(app.baseUrl, `/api/courses/${course.id}/queue/events`);
  streams.push(anonymous);
  assert.equal(anonymous.res.status, 401);
});

// A response as the hub sees it.
function fakeResponse() {
  const res = new EventEmitter();
  res.written = [];
  res.writeHead = (status, headers) => { res.head = { status, headers }; return res; };
  res.write = (text) => { res.written.push(text); return true; };
  res.end = () => { res.ended = true; res.emit('close'); };
  return res;
}

test('the hub keeps quiet streams open and forgets closed ones', async () => {
  const hub = createHub({ heartbeatMs: 20 });
  const [a, b] = [fakeResponse(), fakeResponse()];
  hub.subscribe(1, a);
  hub.subscribe(1, b);
  assert.equal(a.head.status, 200);
  assert.equal(hub.listeners(1), 2);
  await sleep(70);
  assert.ok(a.written.filter((text) => text.startsWith(':')).length >= 2, 'a comment line keeps the connection alive');
  assert.ok(a.written.every((text) => text.startsWith(':')), 'and nothing else is sent while nothing changes');

  b.emit('close');
  assert.equal(hub.listeners(1), 1);
  const before = b.written.length;
  hub.publish(1);
  hub.publish(2);
  await sleep(40);
  assert.equal(b.written.length, before, 'a closed stream gets nothing, not even the keep-alive');
  assert.equal(a.written.filter((text) => text === CHANGED).length, 1);
  a.emit('close');
  assert.equal(hub.listeners(1), 0);
});

test('the hub ends every stream when the server stops', () => {
  const hub = createHub();
  const [a, b] = [fakeResponse(), fakeResponse()];
  hub.subscribe(1, a);
  hub.subscribe(2, b);
  hub.endAll();
  assert.ok(a.ended && b.ended);
  assert.equal(hub.listeners(1) + hub.listeners(2), 0);
});

// Render sends SIGTERM before a deploy replaces the instance. An open page must
// not keep the old process alive: its stream ends, and the page reconnects.
test('SIGTERM stops the server even while a page listens', async () => {
  const port = 20_000 + Math.floor(Math.random() * 20_000);
  const server = spawn(process.execPath, ['src/server.js'], {
    cwd: new URL('..', import.meta.url), env: { ...testEnv(), PORT: String(port) }, stdio: ['ignore', 'pipe', 'inherit'],
  });
  try {
    await once(server.stdout, 'data'); // "Listening on port …"
    const stream = await openStream(`http://127.0.0.1:${port}`, `/api/courses/${course.id}/queue/events`, { cookie: people.ana.cookie });
    streams.push(stream);
    assert.equal(stream.res.status, 200);
    server.kill('SIGTERM');
    const exited = once(server, 'exit');
    const code = await Promise.race([exited.then(([c]) => c), sleep(5000).then(() => 'still running after 5 s')]);
    assert.equal(code, 0);
  } finally {
    server.kill('SIGKILL');
  }
});
