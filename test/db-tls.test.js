import { test } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { connectionOptions } from '../src/db.js';

// D-011: every connection to a database that is not on this machine uses TLS
// with certificate verification, whatever the URL says about sslmode and
// whatever NODE_ENV is. Neon refuses plain connections ("connection is
// insecure"), and on the first deploys the URL had lost its sslmode.
const NEON_URL = 'postgresql://u:p@ep-x.eu-central-1.aws.neon.tech/neondb';
const VERIFIED = { rejectUnauthorized: true };

function sslUsedByPg(url, env) {
  return new pg.Client(connectionOptions(url, env)).connectionParameters.ssl;
}

test('a remote database gets verified TLS when the URL has no sslmode', () => {
  assert.deepEqual(connectionOptions(NEON_URL, { NODE_ENV: 'production' }).ssl, VERIFIED);
  assert.deepEqual(sslUsedByPg(NEON_URL, { NODE_ENV: 'production' }), VERIFIED);
});

test('a remote database gets verified TLS even when NODE_ENV is not production', () => {
  for (const env of [{}, { NODE_ENV: 'development' }, { NODE_ENV: 'production ' }]) {
    assert.deepEqual(sslUsedByPg(NEON_URL, env), VERIFIED, `NODE_ENV=${JSON.stringify(env.NODE_ENV)}`);
  }
});

test('a remote database keeps TLS when the URL already asks for verify-full', () => {
  const ssl = sslUsedByPg(`${NEON_URL}?sslmode=verify-full`, {});
  assert.ok(ssl, 'ssl must be on');
  assert.notEqual(ssl.rejectUnauthorized, false);
});

test('a remote database with sslmode=disable or no-verify is refused', () => {
  for (const mode of ['disable', 'no-verify']) {
    assert.throws(() => connectionOptions(`${NEON_URL}?sslmode=${mode}`, {}), /sslmode/, mode);
  }
});

test('a URL that cannot be parsed still gets TLS (safe default)', () => {
  assert.deepEqual(connectionOptions('not a url', {}).ssl, VERIFIED);
});

test('a local database (Docker, CI) gets no forced TLS', () => {
  for (const url of [
    'postgres://x@localhost:5432/x',
    'postgres://x@127.0.0.1:5432/x',
    'postgres://x@[::1]:5432/x',
  ]) {
    const options = connectionOptions(url, {});
    assert.equal(options.ssl, undefined, url);
    assert.equal(options.connectionString, url);
  }
});

test('production with a local database still forces TLS', () => {
  assert.deepEqual(connectionOptions('postgres://x@localhost:5432/x', { NODE_ENV: 'production' }).ssl, VERIFIED);
});
