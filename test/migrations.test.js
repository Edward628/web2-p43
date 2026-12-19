import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { migrate, createPool } from './helpers.js';

const pool = createPool();
after(() => pool.end());

const TABLES = ['announcements', 'answers', 'attachments', 'comments', 'course_invites', 'course_members', 'courses', 'digest_log', 'email_outbox', 'folders', 'login_attempts', 'notification_settings', 'oh_sessions', 'pgmigrations', 'question_follows', 'question_votes', 'questions', 'queue_entries', 'session', 'users'];

async function tables() {
  const { rows } = await pool.query(
    "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name",
  );
  return rows.map((r) => r.table_name);
}

// 13. migrations go up on an empty DB and down cleanly
test('migrations go up on an empty database and down cleanly', async () => {
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  assert.deepEqual(await tables(), []);

  await migrate('up');
  assert.deepEqual(await tables(), TABLES);

  await migrate('down');
  assert.deepEqual(await tables(), ['pgmigrations']);
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM pgmigrations')).rows[0].n, 0);

  // Up again from the down state, and leave the test database migrated.
  await migrate('up');
  assert.deepEqual(await tables(), TABLES);
});

test('users.role only accepts the four roles', async () => {
  await assert.rejects(
    pool.query(
      "INSERT INTO users (email, display_name, password_hash, role) VALUES ('x@example.test', 'X', 'h', 'superuser')",
    ),
    /check constraint/,
  );
});

// The live database holds real data: going up from the first schema keeps every
// row. Accounts that exist at that point are the seeded test accounts (D-014).
test('the courses migration keeps existing accounts and marks them as test accounts', async () => {
  await migrate('down');
  await migrate('up', { count: 1 });
  await pool.query(
    `INSERT INTO users (email, display_name, password_hash, role)
     VALUES ('s@example.test', 'S', 'hash-s', 'student'), ('a@example.test', 'A', 'hash-a', 'admin')`,
  );
  const before = (await pool.query('SELECT id, email, display_name, password_hash, role, created_at FROM users ORDER BY id')).rows;
  await migrate('up');
  const { rows } = await pool.query('SELECT * FROM users ORDER BY id');
  assert.deepEqual(rows.map(({ is_test: isTest, ...row }) => [isTest, row]), before.map((row) => [true, row]));

  // A new account is not a test account unless it says so.
  await pool.query("INSERT INTO users (email, display_name, password_hash, role) VALUES ('n@example.test', 'N', 'h', 'user')");
  assert.equal((await pool.query("SELECT is_test FROM users WHERE email = 'n@example.test'")).rows[0].is_test, false);
  await pool.query('TRUNCATE users CASCADE');
});
