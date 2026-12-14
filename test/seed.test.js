import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import {
  migrate, createPool, resetDb, createUser, createCourse, randomPassword, startApp, login, TEST_DATABASE_URL,
} from './helpers.js';

const run = promisify(execFile);
const ROLES = ['STUDENT', 'ASSISTANT', 'PROFESSOR', 'ADMIN'];
let pool;

before(async () => {
  await migrate('up');
  pool = createPool();
});
after(() => pool.end());
beforeEach(() => resetDb(pool));

function accountsEnv() {
  const env = {};
  for (const role of ROLES) {
    env[`TEST_${role}_EMAIL`] = `${role.toLowerCase()}@example.test`;
    env[`TEST_${role}_PASSWORD`] = randomPassword();
  }
  return env;
}

// Runs the real script, with only the variables given (no .env).
function seed(accounts) {
  return run(process.execPath, ['scripts/seed-test-accounts.js'], {
    env: { PATH: process.env.PATH, DATABASE_URL: TEST_DATABASE_URL, ...accounts },
  });
}

// 11. the stored hash is argon2id, never the plaintext
test('the seed stores argon2id hashes, never the plaintext', async () => {
  const accounts = accountsEnv();
  await seed(accounts);
  const { rows } = await pool.query('SELECT email, password_hash FROM users');
  assert.equal(rows.length, 4);
  for (const row of rows) {
    const role = row.email.split('@')[0].toUpperCase();
    assert.match(row.password_hash, /^\$argon2id\$/);
    assert.ok(!row.password_hash.includes(accounts[`TEST_${role}_PASSWORD`]));
  }
});

// 12. idempotent, updates the password when the env value changes, refuses when a var is missing
test('the seed is idempotent and gives each account its role', async () => {
  const accounts = accountsEnv();
  await seed(accounts);
  await seed(accounts);
  const { rows } = await pool.query('SELECT email, role FROM users ORDER BY email');
  assert.deepEqual(rows, [
    { email: 'admin@example.test', role: 'admin' },
    { email: 'assistant@example.test', role: 'user' },
    { email: 'professor@example.test', role: 'user' },
    { email: 'student@example.test', role: 'user' },
  ]);
});

test('the seed updates a password when its env value changes', async (t) => {
  const accounts = accountsEnv();
  await seed(accounts);
  const oldPassword = accounts.TEST_STUDENT_PASSWORD;
  accounts.TEST_STUDENT_PASSWORD = randomPassword();
  await seed(accounts);
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM users')).rows[0].n, 4);

  const app = await startApp();
  t.after(() => app.stop());
  assert.equal((await login(app.baseUrl, accounts.TEST_STUDENT_EMAIL, oldPassword)).res.status, 401);
  assert.equal((await login(app.baseUrl, accounts.TEST_STUDENT_EMAIL, accounts.TEST_STUDENT_PASSWORD)).res.status, 200);
  assert.equal((await login(app.baseUrl, accounts.TEST_ADMIN_EMAIL, accounts.TEST_ADMIN_PASSWORD)).res.status, 200);
});

test('the seed refuses to run when any variable is missing, naming it', async () => {
  for (const name of Object.keys(accountsEnv())) {
    const accounts = accountsEnv();
    delete accounts[name];
    await assert.rejects(seed(accounts), (err) => {
      assert.notEqual(err.code, 0);
      assert.match(err.stderr, new RegExp(name));
      return true;
    });
  }
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM users')).rows[0].n, 0);
});

const FOLDERS = ['Teme și laborator', 'Proiect', 'Examen', 'Logistică', 'Altele'];

test('the seed puts the test accounts in one test course, the admin in none (D-014)', async () => {
  const accounts = accountsEnv();
  await seed(accounts);
  await seed(accounts);
  const courses = (await pool.query('SELECT id, name, is_test FROM courses')).rows;
  assert.deepEqual(courses.map(({ name, is_test: isTest }) => [name, isTest]), [['Curs de test', true]]);
  const members = await pool.query(
    `SELECT u.email, u.is_test, m.role FROM course_members m JOIN users u ON u.id = m.user_id ORDER BY u.email`,
  );
  assert.deepEqual(members.rows, [
    { email: 'assistant@example.test', is_test: true, role: 'assistant' },
    { email: 'professor@example.test', is_test: true, role: 'professor' },
    { email: 'student@example.test', is_test: true, role: 'student' },
  ]);
  const folders = await pool.query('SELECT name FROM folders ORDER BY position');
  assert.deepEqual(folders.rows.map((f) => f.name), FOLDERS);
});

// Every row that is not test data, as text, so any change shows.
async function pilotRows() {
  const { rows } = await pool.query(`
    SELECT 'user' AS kind, to_jsonb(u)::text AS row FROM users u WHERE NOT is_test
    UNION ALL SELECT 'course', to_jsonb(c)::text FROM courses c WHERE NOT is_test
    UNION ALL SELECT 'member', to_jsonb(m)::text FROM course_members m JOIN courses c ON c.id = m.course_id WHERE NOT c.is_test
    UNION ALL SELECT 'folder', to_jsonb(f)::text FROM folders f JOIN courses c ON c.id = f.course_id WHERE NOT c.is_test
    ORDER BY 1, 2`);
  return rows;
}

test('the seed leaves pilot accounts, courses, members and folders unchanged', async () => {
  const ana = await createUser(pool, { email: 'ana@example.test', role: 'user' });
  const dan = await createUser(pool, { email: 'dan@example.test', role: 'user' });
  // Same name as the test course: the seed finds its course by the mark, not the name.
  await createCourse(pool, {
    name: 'Curs de test', members: { [ana.id]: 'student', [dan.id]: 'professor' }, folders: ['Examen', 'Teme'],
  });
  const before = await pilotRows();
  assert.equal(before.length, 7);
  const accounts = accountsEnv();
  await seed(accounts);
  accounts.TEST_STUDENT_PASSWORD = randomPassword();
  await seed(accounts);
  assert.deepEqual(await pilotRows(), before);
});

test('the seed writes nothing when a test email belongs to a real account', async () => {
  await createUser(pool, { email: 'professor@example.test', role: 'user' });
  const before = await pilotRows();
  const accounts = accountsEnv();
  await assert.rejects(seed(accounts), (err) => {
    assert.match(err.stderr, /TEST_PROFESSOR_EMAIL/);
    assert.ok(!err.stderr.includes('professor@example.test'), 'an email was printed');
    return true;
  });
  assert.deepEqual(await pilotRows(), before);
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM users')).rows[0].n, 1);
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM courses')).rows[0].n, 0);
});

// The demo of 17 Dec: a second test student and example questions, in the test
// course only (D-014).
const withSecondStudent = () => ({
  ...accountsEnv(), TEST_STUDENT2_EMAIL: 'student2@example.test', TEST_STUDENT2_PASSWORD: randomPassword(),
});

test('the second test student is a student of the test course, only when both of its variables are set', async () => {
  await seed(withSecondStudent());
  const { rows } = await pool.query(
    `SELECT u.is_test, u.role AS "userRole", m.role FROM users u JOIN course_members m ON m.user_id = u.id
     JOIN courses c ON c.id = m.course_id WHERE u.email = 'student2@example.test' AND c.is_test`,
  );
  assert.deepEqual(rows, [{ is_test: true, userRole: 'user', role: 'student' }]);
});

test('the seed refuses a second student with only one of its two variables, naming the missing one', async () => {
  for (const missing of ['TEST_STUDENT2_EMAIL', 'TEST_STUDENT2_PASSWORD']) {
    const accounts = withSecondStudent();
    delete accounts[missing];
    await assert.rejects(seed(accounts), (err) => {
      assert.match(err.stderr, new RegExp(missing));
      return true;
    });
  }
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM users')).rows[0].n, 0);
});

async function exampleQuestions() {
  const { rows } = await pool.query(
    `SELECT q.id, q.title, q.anonymity, f.name AS folder, u.is_test AS "byTest", c.is_test AS "inTest",
            (SELECT count(*)::int FROM answers a WHERE a.question_id = q.id) AS answers
     FROM questions q JOIN folders f ON f.id = q.folder_id JOIN users u ON u.id = q.author_id
     JOIN courses c ON c.id = q.course_id ORDER BY q.id`,
  );
  return rows;
}

for (const [name, env] of [['with', withSecondStudent], ['without', accountsEnv]]) {
  test(`the example questions are added once, in the test course, by test accounts (${name} the second student)`, async () => {
    const accounts = env();
    await seed(accounts);
    const first = await exampleQuestions();
    await seed(accounts);
    assert.deepEqual(await exampleQuestions(), first);
    assert.ok(first.length >= 4 && first.length <= 5, `${first.length} questions`);
    assert.ok(first.every((q) => q.byTest && q.inTest));
    assert.ok(new Set(first.map((q) => q.folder)).size >= 3, 'different folders');
    assert.deepEqual(new Set(first.map((q) => q.anonymity)), new Set(['public', 'anonymous_to_classmates', 'anonymous_to_professor']));
    assert.ok(first.some((q) => q.answers === 0), 'one without answers');
  });
}

test('the example answers: staff ones are named, written with the role of their author, and one is validated', async () => {
  await seed(withSecondStudent());
  const { rows } = await pool.query(
    `SELECT a.author_role, a.anonymity, a.validated_at IS NOT NULL AS validated, m.role AS "memberRole",
            a.created_at > q.created_at AS "afterQuestion"
     FROM answers a JOIN questions q ON q.id = a.question_id
     JOIN course_members m ON m.course_id = q.course_id AND m.user_id = a.author_id`,
  );
  assert.ok(rows.length >= 4);
  for (const row of rows) {
    assert.equal(row.author_role, row.memberRole);
    if (row.author_role !== 'student') assert.equal(row.anonymity, 'public');
    assert.ok(row.afterQuestion);
  }
  assert.ok(rows.some((row) => row.validated));
  assert.ok(rows.some((row) => row.author_role === 'student') && rows.some((row) => row.author_role !== 'student'));
});

test('the example questions include a near-duplicate pair for the merge demo, neither of them merged', async () => {
  const { SIMILARITY_THRESHOLD } = await import('../src/similar.js');
  await seed(accountsEnv());
  const { rows } = await pool.query(
    `SELECT a.id AS earlier, b.id AS later, similarity(lower(unaccent(a.title)), lower(unaccent(b.title))) AS score
     FROM questions a JOIN questions b ON a.id < b.id ORDER BY score DESC LIMIT 1`,
  );
  assert.ok(rows[0].score >= SIMILARITY_THRESHOLD + 0.2, `best pair scores ${rows[0].score}`);
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM questions WHERE merged_into IS NOT NULL')).rows[0].n, 0);
});

test('the seed leaves the questions and answers of other courses unchanged', async () => {
  const ana = await createUser(pool, { email: 'ana@example.test', role: 'user' });
  const course = await createCourse(pool, { name: 'Curs real', members: { [ana.id]: 'student' }, folders: ['Examen'] });
  const courseId = course.id;
  await pool.query(
    `INSERT INTO questions (course_id, folder_id, author_id, anonymity, title, body)
     SELECT $1, id, $2, 'public', 'Ce capitole intră la examen?', 'Un text.' FROM folders WHERE course_id = $1`,
    [courseId, ana.id],
  );
  const rows = () => pool.query(
    `SELECT to_jsonb(q)::text AS row FROM questions q JOIN courses c ON c.id = q.course_id WHERE NOT c.is_test ORDER BY 1`,
  ).then((r) => r.rows);
  const before = await rows();
  await seed(accountsEnv());
  assert.deepEqual(await rows(), before);
});
