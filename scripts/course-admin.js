// The owner's script for the pilot (D-012): the course and its folders, the
// invite links, and password resets (there is no email provider yet).
//
//   npm run course-admin -- create-course --name <name> --folder <name> [--folder <name> ...]
//   npm run course-admin -- create-invite --course <id> --role student|assistant|professor
//                           --max-uses <n> --days <n> --site <https://...>
//   npm run course-admin -- revoke-invite --invite <id>
//   npm run course-admin -- reset-password --email <email>
//
// It works on DATABASE_URL: the local one from .env, or the live one when it is
// set in the shell (docs/DEPLOY.md). A link and a new password are shown once.
import { randomBytes } from 'node:crypto';
import { parseArgs } from 'node:util';
import { requireEnv } from '../src/config.js';
import { connectionOptions, createPool } from '../src/db.js';
import { hashInviteToken, newInviteToken } from '../src/auth/invite-token.js';
import { hashPassword } from '../src/auth/password.js';

const ROLES = ['student', 'assistant', 'professor'];

function positiveInt(values, name) {
  const n = Number(values[name]);
  if (!/^\d{1,9}$/.test(values[name] ?? '') || n < 1) throw new Error(`--${name} must be a whole number, at least 1`);
  return n;
}

function text(values, name) {
  const value = values[name]?.trim();
  if (!value) throw new Error(`--${name} is required`);
  return value;
}

async function createCourse(client, values) {
  const name = text(values, 'name');
  const folders = values.folder ?? [];
  if (!folders.length) throw new Error('at least one --folder is required: every question has one');
  const same = await client.query('SELECT id FROM courses WHERE name = $1 AND NOT is_test', [name]);
  if (same.rows.length) throw new Error(`a course with this name already exists (course ${same.rows[0].id})`);
  const { rows } = await client.query('INSERT INTO courses (name) VALUES ($1) RETURNING id', [name]);
  for (const [position, folder] of folders.entries()) {
    await client.query('INSERT INTO folders (course_id, name, position) VALUES ($1, $2, $3)', [rows[0].id, folder.trim(), position]);
  }
  return `Created course ${rows[0].id}: ${name} (folders: ${folders.join(', ')})`;
}

async function createInvite(client, values) {
  const role = values.role;
  if (!ROLES.includes(role)) throw new Error(`--role must be one of ${ROLES.join(', ')}`);
  const courseId = positiveInt(values, 'course');
  const maxUses = positiveInt(values, 'max-uses');
  const days = positiveInt(values, 'days');
  const site = new URL(text(values, 'site')).origin;
  if (role !== 'student' && maxUses !== 1) throw new Error('a staff link is single-use: --max-uses 1');

  const course = await client.query('SELECT name, is_test FROM courses WHERE id = $1', [courseId]);
  if (!course.rows.length) throw new Error(`no such course: ${courseId}`);
  // D-014: the test accounts, whose passwords others may have, are in that course.
  if (course.rows[0].is_test) throw new Error(`course ${courseId} is the test course; no one is invited there`);

  const token = newInviteToken();
  const { rows } = await client.query(
    `INSERT INTO course_invites (course_id, role, token_hash, max_uses, expires_at)
     VALUES ($1, $2, $3, $4, now() + make_interval(days => $5)) RETURNING id, expires_at`,
    [courseId, role, hashInviteToken(token), maxUses, days],
  );
  return [
    `Created invite ${rows[0].id}: ${course.rows[0].name}, role ${role}, ${maxUses} use(s), expires ${rows[0].expires_at.toISOString()}`,
    'The link, shown only now:',
    `${site}/join.html#${token}`,
  ].join('\n');
}

async function revokeInvite(client, values) {
  const id = positiveInt(values, 'invite');
  const { rows } = await client.query(
    'UPDATE course_invites SET revoked_at = coalesce(revoked_at, now()) WHERE id = $1 RETURNING uses, max_uses',
    [id],
  );
  if (!rows.length) throw new Error(`no such invite: ${id}`);
  return `Revoked invite ${id} (used ${rows[0].uses} of ${rows[0].max_uses}). Accounts already created stay.`;
}

async function resetPassword(client, values) {
  const email = text(values, 'email').toLowerCase();
  const password = randomBytes(12).toString('base64url');
  const { rows } = await client.query(
    'UPDATE users SET password_hash = $2 WHERE email = $1 RETURNING id',
    [email, await hashPassword(password)],
  );
  if (!rows.length) throw new Error('no such account');
  // Whoever was signed in with the old password is signed out.
  await client.query(`DELETE FROM session WHERE sess->>'userId' = $1`, [String(rows[0].id)]);
  return `New password: ${password}`;
}

const COMMANDS = {
  'create-course': createCourse,
  'create-invite': createInvite,
  'revoke-invite': revokeInvite,
  'reset-password': resetPassword,
};

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      name: { type: 'string' },
      folder: { type: 'string', multiple: true },
      course: { type: 'string' },
      role: { type: 'string' },
      'max-uses': { type: 'string' },
      days: { type: 'string' },
      site: { type: 'string' },
      invite: { type: 'string' },
      email: { type: 'string' },
    },
  });
  const command = positionals.length === 1 && Object.hasOwn(COMMANDS, positionals[0]) && COMMANDS[positionals[0]];
  if (!command) throw new Error(`usage: npm run course-admin -- <${Object.keys(COMMANDS).join(' | ')}> (options: see the top of the script)`);

  const { DATABASE_URL } = requireEnv(process.env, ['DATABASE_URL']);
  console.log(`Database: ${connectionOptions(DATABASE_URL).ssl ? 'REMOTE (live)' : 'local'}`);
  const pool = createPool(DATABASE_URL);
  try {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await command(client, values);
      await client.query('COMMIT');
      console.log(result);
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {}); // the first error is the one to report
      throw err;
    } finally {
      client.release();
    }
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error(`course-admin failed: ${err.message}`);
  process.exitCode = 1;
});
