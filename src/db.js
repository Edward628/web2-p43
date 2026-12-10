import pg from 'pg';

export function createPool(databaseUrl) {
  const pool = new pg.Pool({
    connectionString: databaseUrl,
    // Fail fast instead of hanging when the database is unreachable (/health → 503).
    connectionTimeoutMillis: 5000,
  });
  // Neon closes idle connections; an error on an idle client must not crash the process.
  pool.on('error', (err) => console.error('Postgres pool error:', err.message));
  return pool;
}
