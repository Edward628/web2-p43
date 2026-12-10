import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { migrate, createPool } from './helpers.js';

const pool = createPool();
after(() => pool.end());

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
  assert.deepEqual(await tables(), ['login_attempts', 'pgmigrations', 'session', 'users']);

  await migrate('down');
  assert.deepEqual(await tables(), ['pgmigrations']);
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM pgmigrations')).rows[0].n, 0);

  // Up again from the down state, and leave the test database migrated.
  await migrate('up');
  assert.deepEqual(await tables(), ['login_attempts', 'pgmigrations', 'session', 'users']);
});

test('users.role only accepts the four roles', async () => {
  await assert.rejects(
    pool.query(
      "INSERT INTO users (email, display_name, password_hash, role) VALUES ('x@example.test', 'X', 'h', 'superuser')",
    ),
    /check constraint/,
  );
});
