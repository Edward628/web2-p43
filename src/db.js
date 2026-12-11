import pg from 'pg';

// D-011: every connection to a database that is not on this machine uses TLS
// with certificate verification, whatever the URL says about sslmode and
// whatever NODE_ENV is. Neon refuses plain connections, and a URL that lost its
// `?sslmode=...` while being copied must not break the deploy. Only a local
// database (Docker, CI: localhost) connects without forced TLS.
const UNSAFE_SSLMODES = new Set(['disable', 'no-verify']);
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

export function connectionOptions(databaseUrl, env = process.env) {
  const options = { connectionString: databaseUrl };

  let url = null;
  try {
    url = new URL(databaseUrl);
  } catch {
    // Not parseable: fall through to TLS (safe default); pg reports the real problem.
  }
  const isLocal = url !== null && LOCAL_HOSTS.has(url.hostname);
  const isProduction = (env.NODE_ENV ?? '').trim() === 'production';
  if (isLocal && !isProduction) return options;

  const sslmode = url?.searchParams.get('sslmode');
  if (sslmode && UNSAFE_SSLMODES.has(sslmode)) {
    throw new Error(`DATABASE_URL has sslmode=${sslmode}; a remote database requires TLS with verification`);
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
