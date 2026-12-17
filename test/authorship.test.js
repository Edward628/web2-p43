// src/authorship.js: the one place that decides who sees an author (D-010, D-013).
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { migrate, createPool, resetDb, createUser } from './helpers.js';

const load = () => import('../src/authorship.js');
let pool;

before(async () => {
  await migrate('up');
  pool = createPool();
});
after(() => pool.end());
beforeEach(() => resetDb(pool));

// level → who sees the author, besides the author's own "mine" mark
const RULES = {
  public: ['student', 'assistant', 'professor'],
  anonymous_to_classmates: ['assistant', 'professor'],
  anonymous_to_professor: [],
};

for (const [anonymity, allowed] of Object.entries(RULES)) {
  for (const role of ['student', 'assistant', 'professor', 'admin', undefined, 'PROFESSOR']) {
    const expected = allowed.includes(role);
    test(`a ${anonymity} post: ${role} ${expected ? 'sees' : 'does not see'} the author`, async () => {
      const { canSeeAuthor } = await load();
      assert.equal(canSeeAuthor({ id: 2, role }, { author_id: 1, anonymity }), expected);
    });
  }
}

test('an unknown level counts as hidden, for every role', async () => {
  const { canSeeAuthor } = await load();
  for (const anonymity of [undefined, null, '', 'Public', 'staff', 'constructor', 'toString']) {
    for (const role of ['student', 'assistant', 'professor', 'admin']) {
      assert.equal(canSeeAuthor({ id: 2, role }, { author_id: 1, anonymity }), false, `${anonymity} / ${role}`);
    }
  }
});

test('describeAuthors: names and levels only where allowed, "mine" only for the author', async () => {
  const { describeAuthors } = await load();
  const ana = await createUser(pool, { email: 'ana@example.test', role: 'user', displayName: 'Ana' });
  const dan = await createUser(pool, { email: 'dan@example.test', role: 'user', displayName: 'Dan' });
  const posts = [
    { author_id: ana.id, anonymity: 'public' },
    { author_id: ana.id, anonymity: 'anonymous_to_classmates' },
    { author_id: ana.id, anonymity: 'anonymous_to_professor' },
    { author_id: dan.id, anonymity: 'public' },
  ];
  const hidden = { mine: false, author: null, anonymity: null };
  const named = (displayName, anonymity) => ({ mine: false, author: { displayName }, anonymity });
  const mine = (anonymity) => ({ mine: true, author: null, anonymity });

  assert.deepEqual(await describeAuthors(pool, { id: 999, role: 'student' }, posts),
    [named('Ana', 'public'), hidden, hidden, named('Dan', 'public')]);
  assert.deepEqual(await describeAuthors(pool, { id: 999, role: 'professor' }, posts),
    [named('Ana', 'public'), named('Ana', 'anonymous_to_classmates'), hidden, named('Dan', 'public')]);
  assert.deepEqual(await describeAuthors(pool, { id: ana.id, role: 'student' }, posts),
    [mine('public'), mine('anonymous_to_classmates'), mine('anonymous_to_professor'), named('Dan', 'public')]);
  assert.deepEqual(await describeAuthors(pool, { id: 999, role: 'student' }, []), []);
});

test('a hidden author is never even asked for in the database', async () => {
  const { describeAuthors } = await load();
  const asked = [];
  const spy = { query: async (sql, params) => { asked.push(...params.flat()); return { rows: [] }; } };
  await describeAuthors(spy, { id: 1, role: 'professor' }, [
    { author_id: 50, anonymity: 'anonymous_to_professor' },
    { author_id: 60, anonymity: 'anonymous_to_classmates' },
  ]);
  assert.deepEqual(asked, [60]);
});

test('describeQueuers: staff see the names of the people in the queue; a student sees no one else', async () => {
  const { describeQueuers } = await load();
  const ana = await createUser(pool, { email: 'ana@example.test', role: 'user', displayName: 'Ana' });
  const dan = await createUser(pool, { email: 'dan@example.test', role: 'user', displayName: 'Dan' });
  const entries = [{ user_id: ana.id }, { user_id: dan.id }, { user_id: ana.id }];
  for (const role of ['assistant', 'professor']) {
    assert.deepEqual(await describeQueuers(pool, { id: 999, role }, entries), [
      { mine: false, name: { displayName: 'Ana' } }, { mine: false, name: { displayName: 'Dan' } }, { mine: false, name: { displayName: 'Ana' } },
    ]);
  }
  for (const role of ['student', 'admin', undefined, 'PROFESSOR']) {
    const asked = [];
    const spy = { query: async (sql) => { asked.push(sql); return { rows: [] }; } };
    assert.deepEqual(await describeQueuers(spy, { id: ana.id, role }, entries), [
      { mine: true, name: null }, { mine: false, name: null }, { mine: true, name: null },
    ], String(role));
    assert.deepEqual(asked, [], `${role}: no name is even read`);
  }
});

// Names can only leak from code that reads them. These files handle the
// signed-in person's own account; everything else goes through authorship.js.
// mail.js reads only the recipient's own address, to send the email to it
// (D-027); test/mail.test.js checks that its query reads nothing else.
const READS_USERS = ['authorship.js', 'auth/rate-limit.js', 'auth/require-role.js', 'routes/auth.js', 'routes/register.js', 'mail.js'];

test('no other server file reads names, emails or the users table', async () => {
  const src = new URL('../src/', import.meta.url);
  const files = (await readdir(src, { recursive: true })).filter((f) => f.endsWith('.js'));
  assert.ok(files.length > 8);
  for (const file of files.filter((f) => !READS_USERS.includes(f))) {
    const code = (await readFile(new URL(file, src), 'utf8')).replace(/\/\/.*$/gm, '');
    assert.doesNotMatch(code, /display_?name|\bemail\b|\busers\b/i, `src/${file}`);
  }
});
