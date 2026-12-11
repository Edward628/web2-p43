import { test } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { connectionOptions } from '../src/db.js';

// D-011: in production every connection (app, seed, migrations) uses TLS with
// certificate verification, even when DATABASE_URL has no sslmode. Neon refuses
// plain connections ("connection is insecure").
const NEON_URL = 'postgresql://u:p@ep-x.eu-central-1.aws.neon.tech/neondb';
const PROD = { NODE_ENV: 'production' };

test('production forces verified TLS when the URL has no sslmode', () => {
  const options = connectionOptions(NEON_URL, PROD);
  assert.deepEqual(options.ssl, { rejectUnauthorized: true });
  // What pg actually uses after merging the URL into the options:
  const client = new pg.Client(options);
  assert.deepEqual(client.connectionParameters.ssl, { rejectUnauthorized: true });
});

test('production keeps TLS when the URL already asks for verify-full', () => {
  const client = new pg.Client(connectionOptions(`${NEON_URL}?sslmode=verify-full`, PROD));
  assert.ok(client.connectionParameters.ssl, 'ssl must be on');
  assert.notEqual(client.connectionParameters.ssl.rejectUnauthorized, false);
});

test('production refuses a URL that turns TLS off or skips verification', () => {
  for (const mode of ['disable', 'no-verify']) {
    assert.throws(
      () => connectionOptions(`${NEON_URL}?sslmode=${mode}`, PROD),
      /sslmode/,
      `sslmode=${mode} must be refused in production`,
    );
  }
});

test('outside production nothing is forced (local Docker Postgres has no TLS)', () => {
  const options = connectionOptions('postgres://x@localhost:5432/x', {});
  assert.equal(options.ssl, undefined);
  assert.equal(options.connectionString, 'postgres://x@localhost:5432/x');
});
