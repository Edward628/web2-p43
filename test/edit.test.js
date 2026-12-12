// Editing one's own questions, answers and comments (C-001). The point of most
// tests: an edit never gives away an anonymous author (D-010, D-013).
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { migrate, createPool, resetDb, createUser, createCourse, startApp, request, login } from './helpers.js';

const LEVELS = { public: ['dan', 'assistant', 'professor'], anonymous_to_classmates: ['assistant', 'professor'], anonymous_to_professor: [] };
const ROLE = { ana: 'student', dan: 'student', assistant: 'assistant', professor: 'professor' };
const KINDS = ['question', 'answer', 'comment'];
let pool;
let app;
let course;
let folders;
let paths; // of the posts of beforeEach, by kind
const people = {};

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
  await resetDb(pool);
  const members = {};
  for (const [who, role] of Object.entries(ROLE)) {
    const user = await createUser(pool, { email: `${who}@example.test`, role: 'user', displayName: `Nume-${who}` });
    people[who] = { ...user, cookie: (await login(app.baseUrl, user.email, user.password)).cookie };
    members[user.id] = role;
  }
  course = await createCourse(pool, { members, folders: ['Teme', 'Examen'] });
  folders = (await pool.query('SELECT id FROM folders ORDER BY position')).rows.map((f) => f.id);
  paths = await post('ana', 'public');
});

const send = (method, path, who, body) => request(app.baseUrl, path, { method, cookie: people[who].cookie, body });
const created = async (res, kind) => {
  assert.equal(res.status, 201);
  return (await res.json())[kind].id;
};

// A question, an answer to it and a comment on the answer, all by `who`.
async function post(who, anonymity) {
  const level = ROLE[who] === 'student' ? { anonymity } : {};
  const list = `/api/courses/${course.id}/questions`;
  const question = `${list}/${await created(await send('POST', list, who, { title: 'Titlu', body: 'Text *vechi*', folderId: folders[0], ...level }), 'question')}`;
  const answer = `${question}/answers/${await created(await send('POST', `${question}/answers`, who, { body: 'Text *vechi*', ...level }), 'answer')}`;
  const comment = `${answer}/comments/${await created(await send('POST', `${answer}/comments`, who, { body: 'Text *vechi*', ...level }), 'comment')}`;
  return { question, answer, comment };
}

// The fields an edit sends; the level only when given.
const edited = (kind, anonymity) => ({
  ...(kind === 'question' ? { title: 'Titlu nou', folderId: folders[1] } : {}), body: 'Text nou', ...(anonymity === undefined ? {} : { anonymity }),
});
const idOf = (path) => Number(path.split('/').pop());

// The post as `who` sees it in the app.
async function see(kind, who, from = paths) {
  const url = { question: from.question, answer: `${from.question}/answers`, comment: `${from.question}/comments` }[kind];
  const json = await (await send('GET', url, who)).json();
  return kind === 'question' ? json.question : json[`${kind}s`].find((p) => p.id === idOf(from[kind]));
}
const TABLE = { question: 'questions', answer: 'answers', comment: 'comments' };
const row = async (kind, from = paths) => (await pool.query(`SELECT * FROM ${TABLE[kind]} WHERE id = $1`, [idOf(from[kind])])).rows[0];
const textOf = (p) => (typeof p.body === 'string' ? p.body : p.body[0].children.map((n) => n.value ?? n.children[0].value).join(''));

for (const kind of KINDS) {
  test(`${kind}: the author changes the text and the level; nothing shows that it was edited`, async () => {
    const before = await see(kind, 'ana');
    const res = await send('PUT', paths[kind], 'ana', edited(kind, 'anonymous_to_classmates'));
    assert.equal(res.status, 204);
    const now = await see(kind, 'ana');
    assert.equal(textOf(now), 'Text nou');
    assert.equal(now.anonymity, 'anonymous_to_classmates');
    if (kind === 'question') assert.deepEqual([now.title, now.folderId], ['Titlu nou', folders[1]]);
    assert.deepEqual([now.id, now.createdAt, Object.keys(now)], [before.id, before.createdAt, Object.keys(before)]);
  });

  test(`${kind}: after any change of level, each viewer sees the author only as the new level says`, async () => {
    for (const from of Object.keys(LEVELS)) {
      for (const [to, seenBy] of Object.entries(LEVELS)) {
        const own = await post('ana', from);
        assert.equal((await send('PUT', own[kind], 'ana', edited(kind, to))).status, 204);
        for (const who of ['dan', 'assistant', 'professor']) {
          const found = await see(kind, who, own);
          const visible = seenBy.includes(who);
          const where = `${from} → ${to} as ${who}`;
          assert.deepEqual(found.author, visible ? { displayName: 'Nume-ana' } : null, where);
          assert.equal(found.anonymity, visible ? to : null, where);
          assert.equal(found.mine, false, where);
        }
      }
    }
  });

  test(`${kind}: an edit without a level keeps the level`, async () => {
    for (const level of Object.keys(LEVELS)) {
      const own = await post('ana', level);
      assert.equal((await send('PUT', own[kind], 'ana', edited(kind))).status, 204);
      assert.equal((await row(kind, own)).anonymity, level);
    }
  });

  // A staff post without a level is public, so an edit must not use that rule.
  test(`${kind}: a student who became an assistant edits an old anonymous post without showing their name`, async () => {
    const own = await post('ana', 'anonymous_to_professor');
    await pool.query("UPDATE course_members SET role = 'assistant' WHERE user_id = $1", [people.ana.id]);
    assert.equal((await send('PUT', own[kind], 'ana', edited(kind))).status, 204);
    assert.equal((await row(kind, own)).anonymity, 'anonymous_to_professor');
    assert.equal((await see(kind, 'professor', own)).author, null);
    assert.equal((await send('PUT', own[kind], 'ana', edited(kind, 'anonymous_to_professor'))).status, 204);
    assert.equal((await see(kind, 'professor', own)).author, null);
  });

  test(`${kind}: a staff post stays public; an unknown level is refused and changes nothing`, async () => {
    const staff = await post('professor');
    const res = await send('PUT', staff[kind], 'professor', edited(kind, 'anonymous_to_classmates'));
    assert.equal(res.status, 400);
    assert.deepEqual(await res.json(), { error: 'staff_not_anonymous' });
    assert.equal((await send('PUT', staff[kind], 'professor', edited(kind, 'public'))).status, 204);
    const before = await row(kind);
    for (const level of [null, '', 'Public', ['public'], 1]) {
      const bad = await send('PUT', paths[kind], 'ana', edited(kind, level));
      assert.equal(bad.status, 400, JSON.stringify(level));
      assert.deepEqual(await bad.json(), { error: 'bad_request' });
    }
    assert.deepEqual(await row(kind), before);
  });

  test(`${kind}: only the author edits it, and everyone else gets the same answer at every level`, async () => {
    for (const level of Object.keys(LEVELS)) {
      const own = await post('ana', level);
      const before = await row(kind, own);
      for (const who of ['dan', 'assistant', 'professor']) {
        const res = await send('PUT', own[kind], who, edited(kind));
        assert.equal(res.status, 403, `${level} as ${who}`);
        assert.deepEqual(await res.json(), { error: 'not_author' });
      }
      assert.deepEqual(await row(kind, own), before);
    }
  });

  test(`${kind}: a malformed edit is a 400 and changes nothing`, async () => {
    const before = await row(kind);
    const bad = [{ body: undefined }, { body: ' \n ' }, { body: 'a'.repeat(kind === 'comment' ? 1001 : 10_001) }, { body: 'a\u0000' }, { body: {} }];
    if (kind === 'question') bad.push({ title: ' ' }, { title: 'a'.repeat(151) }, { folderId: 999_999 }, { folderId: undefined });
    for (const change of bad) {
      const res = await send('PUT', paths[kind], 'ana', { ...edited(kind), ...change });
      assert.equal(res.status, 400, JSON.stringify(change).slice(0, 40));
    }
    assert.deepEqual(await row(kind), before);
  });

  test(`${kind}: it is edited only through its own course, question and answer`, async () => {
    const other = await post('ana', 'public');
    const alt = await createCourse(pool, { name: 'Alt curs', members: { [people.ana.id]: 'student' }, folders: ['X'] });
    const wrong = [paths[kind].replace(`/courses/${course.id}/`, `/courses/${alt.id}/`)];
    for (const bad of ['999999', 'abc', '0']) wrong.push(paths[kind].replace(/\d+$/, bad));
    if (kind !== 'question') wrong.push(paths[kind].replace(paths.question, other.question));
    if (kind === 'comment') wrong.push(`${other.answer}/comments/${idOf(paths.comment)}`);
    const before = await row(kind);
    for (const path of wrong) {
      const res = await send('PUT', path, 'ana', edited(kind));
      assert.equal(res.status, 404, path);
      assert.deepEqual(await res.json(), { error: 'not_found' });
    }
    assert.deepEqual(await row(kind), before);
  });
}

test('an answer written as staff stays named after its author becomes a student (D-013, D-016)', async () => {
  const own = await post('assistant');
  await pool.query("UPDATE course_members SET role = 'student' WHERE user_id = $1", [people.assistant.id]);
  const res = await send('PUT', own.answer, 'assistant', edited('answer', 'anonymous_to_professor'));
  assert.equal(res.status, 400);
  assert.deepEqual(await res.json(), { error: 'staff_not_anonymous' });
  assert.equal((await row('answer', own)).anonymity, 'public');
});

test('a folder of another course is refused', async () => {
  await createCourse(pool, { name: 'Alt curs', folders: ['Alt folder'] });
  const { rows: [{ id }] } = await pool.query("SELECT id FROM folders WHERE name = 'Alt folder'");
  assert.equal((await send('PUT', paths.question, 'ana', { ...edited('question'), folderId: id })).status, 400);
  assert.equal((await row('question')).title, 'Titlu');
});

test('the markdown source of a question or an answer is only for its author', async () => {
  for (const kind of ['question', 'answer']) {
    const res = await send('GET', `${paths[kind]}/source`, 'ana');
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { source: 'Text *vechi*' });
    for (const who of ['dan', 'assistant', 'professor']) {
      const refused = await send('GET', `${paths[kind]}/source`, who);
      assert.equal(refused.status, 404, `${kind} as ${who}`);
      assert.deepEqual(await refused.json(), { error: 'not_found' });
    }
  }
});

test('a new text takes the validation back; a new level alone does not (D-017)', async () => {
  const validated = async () => (await see('answer', 'ana')).validated;
  await send('PUT', `${paths.answer}/validation`, 'professor');
  assert.equal((await send('PUT', paths.answer, 'ana', { body: 'Text *vechi*', anonymity: 'anonymous_to_professor' })).status, 204);
  assert.equal(await validated(), true);
  assert.equal((await send('PUT', paths.answer, 'ana', { body: 'Alt text' })).status, 204);
  assert.equal(await validated(), false);
});
