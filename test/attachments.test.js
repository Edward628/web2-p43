// Attachments on questions (M-02, D-029): only the question's author adds or
// deletes them, at most 3 of at most 2 MB, of the types the first bytes say;
// members download them with generic names, and nothing names the author (C-001).
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { crc32 } from 'node:zlib';
import { migrate, createPool, resetDb, createUser, createCourse, startApp, request, login } from './helpers.js';

const fixture = (name) => readFile(new URL(`fixtures/attachments/${name}`, import.meta.url));
const MB2 = 2 * 1024 * 1024;

let pool;
let app;
let course;
let questionId;
let png;
const people = {};

before(async () => {
  await migrate('up');
  pool = createPool();
  app = await startApp();
  png = await fixture('tiny.png');
});
after(async () => {
  await app.stop();
  await pool.end();
});
beforeEach(async () => {
  await resetDb(pool);
  const members = {};
  for (const [who, role] of [['author', 'student'], ['ana', 'student'], ['professor', 'professor'], ['outsider', null]]) {
    const user = await createUser(pool, { email: `${who}@example.test`, role: 'user', displayName: `Nume ${who}` });
    people[who] = { ...user, cookie: (await login(app.baseUrl, user.email, user.password)).cookie };
    if (role) members[user.id] = role;
  }
  course = await createCourse(pool, { members, folders: ['Teme'] });
  questionId = await newQuestion();
});

async function newQuestion(mergedInto = null) {
  const { rows } = await pool.query(
    `INSERT INTO questions (course_id, folder_id, author_id, anonymity, title, body, merged_into)
     SELECT course_id, id, $2, 'anonymous_to_professor', 'Titlu', 'Text', $3 FROM folders WHERE course_id = $1 RETURNING id`,
    [course.id, people.author.id, mergedInto],
  );
  return rows[0].id;
}

const filesPath = (id = questionId) => `/api/courses/${course.id}/questions/${id}/attachments`;
async function upload(file, { who = 'author', id = questionId, fileType } = {}) {
  const res = await request(app.baseUrl, filesPath(id), { method: 'POST', cookie: people[who]?.cookie, file, fileType });
  return { status: res.status, body: await res.json() };
}
const download = (number, who = 'ana', id = questionId) => request(app.baseUrl, `${filesPath(id)}/${number}`, { cookie: people[who]?.cookie });
const remove = (number, who = 'author') => request(app.baseUrl, `${filesPath()}/${number}`, { method: 'DELETE', cookie: people[who]?.cookie });
const listed = async (who = 'ana') => {
  const res = await request(app.baseUrl, `/api/courses/${course.id}/questions/${questionId}`, { cookie: people[who].cookie });
  return (await res.json()).attachments;
};
const stored = async () => Number((await pool.query('SELECT count(*) FROM attachments')).rows[0].count);

// A PNG of exactly `size` bytes: tiny.png with a private chunk before its end, which cleaning drops.
function pngOfSize(size) {
  const fill = size - png.length - 12;
  const chunk = Buffer.alloc(12 + fill);
  chunk.writeUInt32BE(fill, 0);
  chunk.write('prVt', 4, 'latin1');
  chunk.writeUInt32BE(crc32(chunk.subarray(4, 8 + fill)), 8 + fill);
  const iend = png.length - 12;
  return Buffer.concat([png.subarray(0, iend), chunk, png.subarray(iend)]);
}

test('the author attaches each accepted type; the type comes from the bytes, the name is generic', async () => {
  const files = [
    ['tiny.png', 'image/png', 'png'], ['tiny.jpg', 'image/jpeg', 'jpg'], ['chromium.pdf', 'application/pdf', 'pdf'],
  ];
  for (const [index, [name, mime, ext]] of files.entries()) {
    // The browser's header says something else: it is not believed.
    const { status, body } = await upload(await fixture(name), { fileType: 'text/html' });
    assert.equal(status, 201, name);
    const number = index + 1;
    assert.equal(body.attachment.number, number);
    assert.equal(body.attachment.name, `atasament-${number}.${ext}`);
    assert.equal(body.attachment.mime, mime);
    assert.equal(typeof body.attachment.size, 'number');
  }
  const list = await listed();
  assert.deepEqual(list.map(({ name }) => name), ['atasament-1.png', 'atasament-2.jpg', 'atasament-3.pdf']);
  assert.deepEqual(Object.keys(list[0]).sort(), ['mime', 'name', 'number', 'size']);
  // WebP and GIF too.
  await remove(1);
  await remove(2);
  assert.equal((await upload(await fixture('tiny.webp'))).body.attachment.name, 'atasament-1.webp');
  const gif = Buffer.from('47494638396101000100800000000000ffffff21f90400000000002c00000000010001000002024401003b', 'hex');
  assert.equal((await upload(gif)).body.attachment.name, 'atasament-2.gif');
});

test('a question without attachments lists none', async () => {
  assert.deepEqual(await listed(), []);
});

test('a file of 2 MB is accepted; one byte more is refused with 413', async () => {
  assert.equal((await upload(pngOfSize(MB2))).status, 201);
  assert.equal((await upload(pngOfSize(MB2 + 1))).status, 413);
  assert.equal(await stored(), 1);
});

test('other types are refused with 415, whatever their name or header', async () => {
  for (const [text, fileType] of [
    ['<!doctype html><script>alert(1)</script>', 'image/png'],
    ['<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>', 'image/svg+xml'],
    ['PK\u0003\u0004word/document.xml', 'application/pdf'],
  ]) {
    assert.deepEqual(await upload(Buffer.from(text), { fileType }), { status: 415, body: { error: 'unsupported_type' } });
  }
  assert.deepEqual(await upload(Buffer.alloc(0)), { status: 415, body: { error: 'unsupported_type' } });
  assert.equal(await stored(), 0);
});

test('a broken image is refused with 422 malformed, and nothing is stored', async () => {
  assert.deepEqual(await upload(png.subarray(0, png.length - 12)), { status: 422, body: { error: 'malformed' } });
  assert.equal(await stored(), 0);
});

test('a PDF whose author cannot be blanked is refused with 422 pdf_author, and nothing is stored', async () => {
  const name = 'Popescu Ana';
  const file = Buffer.from(`%PDF-1.4\n1 0 obj\n<< /Author 2 0 R >>\nendobj\n2 0 obj\n(${name})\nendobj\ntrailer\n<< /Info 1 0 R >>\n%%EOF\n`, 'latin1');
  assert.deepEqual(await upload(file), { status: 422, body: { error: 'pdf_author' } });
  assert.equal(await stored(), 0);
});

test('what is stored and downloaded has no author: EXIF gone, PDF fields blanked', async () => {
  const pdf = await fixture('libreoffice.pdf');
  await upload(pdf);
  const res = await download(1);
  const body = Buffer.from(await res.arrayBuffer());
  assert.equal(body.length, pdf.length);
  assert.ok(!body.includes(Buffer.from('Popescu')));
  assert.ok(!body.toString('latin1').includes('0050006F0070006500730063007500200041006E0061'));
});

test('a fourth file is refused with 409; a deleted one frees its number', async () => {
  for (let i = 0; i < 3; i++) assert.equal((await upload(png)).status, 201);
  assert.deepEqual(await upload(png), { status: 409, body: { error: 'too_many' } });
  assert.equal((await remove(2)).status, 204);
  assert.equal((await upload(png)).body.attachment.number, 2);
  assert.equal(await stored(), 3);
});

test('uploads sent at the same time never make more than 3', async () => {
  await upload(png);
  const results = await Promise.all(Array.from({ length: 5 }, () => upload(png)));
  assert.deepEqual(results.map(({ status }) => status).sort(), [201, 201, 409, 409, 409]);
  assert.deepEqual((await listed()).map(({ number }) => number), [1, 2, 3]);
});

test('only the author adds: another student and the professor get 403, an outsider 404, no session 401', async () => {
  assert.deepEqual(await upload(png, { who: 'ana' }), { status: 403, body: { error: 'not_author' } });
  assert.deepEqual(await upload(png, { who: 'professor' }), { status: 403, body: { error: 'not_author' } });
  assert.equal((await upload(png, { who: 'outsider' })).status, 404);
  assert.equal((await upload(png, { who: 'nobody' })).status, 401);
  assert.equal((await upload(png, { id: 999999 })).status, 404);
  assert.equal(await stored(), 0);
});

test('a duplicate gets no new attachments (409 merged)', async () => {
  const duplicate = await newQuestion(questionId);
  assert.deepEqual(await upload(png, { id: duplicate }), { status: 409, body: { error: 'merged' } });
});

test('members download with the stored type, nosniff, a private cache and the generic name', async () => {
  await upload(png);
  await upload(await fixture('chromium.pdf'));
  for (const who of ['ana', 'professor', 'author']) {
    const image = await download(1, who);
    assert.equal(image.status, 200);
    assert.equal(image.headers.get('content-type'), 'image/png');
    assert.equal(image.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(image.headers.get('cache-control'), 'private, no-cache');
    assert.equal(image.headers.get('content-disposition'), 'inline; filename="atasament-1.png"');
    assert.deepEqual(Buffer.from(await image.arrayBuffer()), png);
  }
  const pdf = await download(2);
  assert.equal(pdf.headers.get('content-type'), 'application/pdf');
  assert.equal(pdf.headers.get('content-disposition'), 'attachment; filename="atasament-2.pdf"');
});

test('an outsider, no session, a missing number or another course get no file', async () => {
  await upload(png);
  assert.equal((await download(1, 'outsider')).status, 404);
  assert.equal((await download(1, 'nobody')).status, 401);
  for (const number of ['2', '0', '4', 'x', '1.png']) assert.equal((await download(number)).status, 404, number);
  const other = await createCourse(pool, { name: 'Alt curs', members: { [people.ana.id]: 'student' }, folders: ['F'] });
  const res = await request(app.baseUrl, `/api/courses/${other.id}/questions/${questionId}/attachments/1`, { cookie: people.ana.cookie });
  assert.equal(res.status, 404);
});

test('only the author deletes; others get 403 and the file stays', async () => {
  await upload(png);
  assert.equal((await remove(1, 'ana')).status, 403);
  assert.equal((await remove(1, 'professor')).status, 403);
  assert.equal((await remove(1, 'outsider')).status, 404);
  assert.equal(await stored(), 1);
  assert.equal((await remove(1)).status, 204);
  assert.equal((await remove(1)).status, 404);
  assert.deepEqual(await listed(), []);
});
