// Runs the pending migrations (`npm run migrate`). It uses the same connection
// options as the app, so in production the migrations also run over verified
// TLS (D-011), even when DATABASE_URL has no sslmode.
import { runner } from 'node-pg-migrate';
import { requireEnv } from '../src/config.js';
import { connectionOptions } from '../src/db.js';

const { DATABASE_URL } = requireEnv(process.env, ['DATABASE_URL']);

await runner({
  databaseUrl: connectionOptions(DATABASE_URL),
  dir: 'migrations',
  direction: 'up',
  migrationsTable: 'pgmigrations',
});
console.log('Migrations complete!');
