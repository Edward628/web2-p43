// Creates or updates one test account per role from TEST_<ROLE>_EMAIL and
// TEST_<ROLE>_PASSWORD, and the test course they belong to (D-014), with its
// example questions (seed-questions.js). A second test student comes from
// TEST_STUDENT2_EMAIL and TEST_STUDENT2_PASSWORD, both or neither: optional, so a
// start on Render without them still runs.
// It runs at every start on Render, next to real pilot data, so it writes only
// rows marked is_test and deletes nothing. Idempotent: a second run changes
// nothing, and a password changes only when its env value changed. Refuses to
// run (exit 1) if any variable is missing (or only one of the second student's)
// or a test email belongs to a real
// account. Emails and passwords are never printed.
import { requireEnv } from '../src/config.js';
import { createPool } from '../src/db.js';
import { hashPassword, verifyPassword } from '../src/auth/password.js';
import { seedQuestions } from './seed-questions.js';

// key: the TEST_<KEY>_* variables and the name seed-questions.js uses.
const ACCOUNTS = [
  { key: 'student', role: 'student', displayName: 'Student de test' },
  { key: 'assistant', role: 'assistant', displayName: 'Asistent de test' },
  { key: 'professor', role: 'professor', displayName: 'Profesor de test' },
  { key: 'admin', role: 'admin', displayName: 'Admin de test' },
];
const OPTIONAL = { key: 'student2', role: 'student', displayName: 'Al doilea student de test' };
const envName = (key, field) => `TEST_${key.toUpperCase()}_${field}`;

const COURSE_NAME = 'Curs de test';
const FOLDERS = ['Teme și laborator', 'Proiect', 'Examen', 'Logistică', 'Altele'];

// The accounts to seed: all of ACCOUNTS, and OPTIONAL when both its variables are set.
function readEnv(env) {
  const names = ['DATABASE_URL'];
  const accounts = [...ACCOUNTS];
  const optional = [envName(OPTIONAL.key, 'EMAIL'), envName(OPTIONAL.key, 'PASSWORD')];
  if (optional.some((name) => env[name])) accounts.push(OPTIONAL);
  for (const { key } of accounts) names.push(envName(key, 'EMAIL'), envName(key, 'PASSWORD'));
  return { vars: requireEnv(env, names), accounts };
}

async function seedAccounts(client, accounts) {
  // A test email that belongs to a real account stops the seed before any write.
  for (const { key, email } of accounts) {
    const { rows } = await client.query('SELECT 1 FROM users WHERE email = $1 AND NOT is_test', [email]);
    if (rows.length) {
      throw new Error(`${envName(key, 'EMAIL')} belongs to an account that is not a test account; nothing was changed`);
    }
  }
  for (const account of accounts) {
    const { key, role, displayName, email, password } = account;
    const { rows } = await client.query('SELECT password_hash FROM users WHERE email = $1', [email]);
    const hash = rows.length && (await verifyPassword(rows[0].password_hash, password))
      ? rows[0].password_hash
      : await hashPassword(password);
    const saved = await client.query(
      `INSERT INTO users (email, display_name, password_hash, role, is_test) VALUES ($1, $2, $3, $4, true)
       ON CONFLICT (email) DO UPDATE
         SET display_name = EXCLUDED.display_name,
             password_hash = EXCLUDED.password_hash,
             role = EXCLUDED.role
         WHERE users.is_test
       RETURNING id`,
      [email, displayName, hash, role === 'admin' ? 'admin' : 'user'],
    );
    // No row: someone registered with this email since the check above.
    if (!saved.rows.length) throw new Error(`${envName(key, 'EMAIL')} was taken by a real account`);
    account.id = saved.rows[0].id;
  }
}

async function seedCourse(client, accounts) {
  const { rows } = await client.query(
    `INSERT INTO courses (name, is_test) VALUES ($1, true)
     ON CONFLICT (is_test) WHERE is_test DO UPDATE SET name = EXCLUDED.name
     RETURNING id`,
    [COURSE_NAME],
  );
  const courseId = rows[0].id;
  for (const [position, name] of FOLDERS.entries()) {
    await client.query(
      `INSERT INTO folders (course_id, name, position) VALUES ($1, $2, $3)
       ON CONFLICT (course_id, name) DO UPDATE SET position = EXCLUDED.position`,
      [courseId, name, position],
    );
  }
  const members = {};
  for (const { key, id, role } of accounts) {
    if (role === 'admin') continue;
    await client.query(
      `INSERT INTO course_members (course_id, user_id, role) VALUES ($1, $2, $3)
       ON CONFLICT (course_id, user_id) DO UPDATE SET role = EXCLUDED.role`,
      [courseId, id, role],
    );
    members[key] = { id, role };
  }
  return seedQuestions(client, courseId, members);
}

async function seed(env) {
  const { vars, accounts: chosen } = readEnv(env);
  const accounts = chosen.map((account) => ({
    ...account,
    email: vars[envName(account.key, 'EMAIL')].toLowerCase(),
    password: vars[envName(account.key, 'PASSWORD')],
  }));
  let added;
  const pool = createPool(vars.DATABASE_URL);
  try {
    const client = await pool.connect();
    try {
      // All or nothing: a seed that stops half-way changes nothing.
      await client.query('BEGIN');
      await seedAccounts(client, accounts);
      added = await seedCourse(client, accounts);
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
    console.log(`Seeded the test course, ${accounts.length} test accounts and ${added} new example questions`);
  } finally {
    await pool.end();
  }
}

seed(process.env).catch((err) => {
  console.error(`Seed failed: ${err.message}`);
  process.exitCode = 1;
});
