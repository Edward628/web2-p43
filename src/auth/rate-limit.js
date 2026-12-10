// Login rate limit, kept in Postgres so it survives restarts: at most
// MAX_FAILURES failed logins per (lower-cased email, IP) in a sliding window.
// A successful login does not reset the count.

const WINDOW_SECONDS = 60;
const MAX_FAILURES = 10;

export async function isLoginBlocked(pool, email, ip) {
  await pool.query(
    `DELETE FROM login_attempts WHERE attempted_at < now() - make_interval(secs => $1)`,
    [WINDOW_SECONDS],
  );
  const { rows } = await pool.query(
    `SELECT count(*)::int AS failures FROM login_attempts
     WHERE email = $1 AND ip = $2 AND attempted_at >= now() - make_interval(secs => $3)`,
    [email, ip, WINDOW_SECONDS],
  );
  return rows[0].failures >= MAX_FAILURES;
}

export async function recordLoginFailure(pool, email, ip) {
  await pool.query('INSERT INTO login_attempts (email, ip) VALUES ($1, $2)', [email, ip]);
}
