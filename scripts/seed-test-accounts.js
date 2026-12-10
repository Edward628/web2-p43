// Creates or updates one test account per role from TEST_<ROLE>_EMAIL and
// TEST_<ROLE>_PASSWORD. Idempotent: a second run changes nothing, and a
// password changes only when its env value changed. Refuses to run (exit 1)
// if any variable is missing. Emails and passwords are never printed.
import { requireEnv } from '../src/config.js';
import { createPool } from '../src/db.js';
import { hashPassword, verifyPassword } from '../src/auth/password.js';

const ACCOUNTS = [
  { role: 'student', displayName: 'Student de test' },
  { role: 'assistant', displayName: 'Asistent de test' },
  { role: 'professor', displayName: 'Profesor de test' },
  { role: 'admin', displayName: 'Admin de test' },
];

function readEnv(env) {
  const names = ['DATABASE_URL'];
  for (const { role } of ACCOUNTS) {
    names.push(`TEST_${role.toUpperCase()}_EMAIL`, `TEST_${role.toUpperCase()}_PASSWORD`);
  }
  return requireEnv(env, names);
}

async function seed(env) {
  const vars = readEnv(env);
  const pool = createPool(vars.DATABASE_URL);
  try {
    for (const { role, displayName } of ACCOUNTS) {
      const email = vars[`TEST_${role.toUpperCase()}_EMAIL`].toLowerCase();
      const password = vars[`TEST_${role.toUpperCase()}_PASSWORD`];
      const { rows } = await pool.query('SELECT password_hash FROM users WHERE email = $1', [email]);
      const hash = rows.length && (await verifyPassword(rows[0].password_hash, password))
        ? rows[0].password_hash
        : await hashPassword(password);
      await pool.query(
        `INSERT INTO users (email, display_name, password_hash, role) VALUES ($1, $2, $3, $4)
         ON CONFLICT (email) DO UPDATE
           SET display_name = EXCLUDED.display_name,
               password_hash = EXCLUDED.password_hash,
               role = EXCLUDED.role`,
        [email, displayName, hash, role],
      );
      console.log(`Seeded the ${role} test account`);
    }
  } finally {
    await pool.end();
  }
}

seed(process.env).catch((err) => {
  console.error(`Seed failed: ${err.message}`);
  process.exitCode = 1;
});
