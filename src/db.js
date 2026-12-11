import pg from 'pg';

// D-011: in production every connection uses TLS with certificate verification,
// whatever the URL says about sslmode. Neon refuses plain connections, and a URL
// that lost its `?sslmode=...` while being copied must not break the deploy.
// Outside production nothing is forced: the local Docker Postgres has no TLS.
const UNSAFE_SSLMODES = new Set(['disable', 'no-verify']);

export function connectionOptions(databaseUrl, env = process.env) {
  const options = { connectionString: databaseUrl };
  if (env.NODE_ENV !== 'production') return options;

  let sslmode = null;
  try {
    sslmode = new URL(databaseUrl).searchParams.get('sslmode');
  } catch {
    // Not parseable as a URL: pg reports the real problem when it connects.
  }
  if (sslmode && UNSAFE_SSLMODES.has(sslmode)) {
    throw new Error(`DATABASE_URL has sslmode=${sslmode}; production requires TLS with verification`);
  }
  options.ssl = { rejectUnauthorized: true };
  return options;
}

export function createPool(databaseUrl, env = process.env) {
  const pool = new pg.Pool({
    ...connectionOptions(databaseUrl, env),
    // Fail fast instead of hanging when the database is unreachable (/health → 503).
    connectionTimeoutMillis: 5000,
  });
  // Neon closes idle connections; an error on an idle client must not crash the process.
  pool.on('error', (err) => console.error('Postgres pool error:', err.message));
  return pool;
}
