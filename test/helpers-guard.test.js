// The tests wipe TEST_DATABASE_URL, so the helpers refuse a database that is
// not on this machine, before they connect to it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);
const load = (url) => run(process.execPath, ['--input-type=module', '-e', "await import('./test/helpers.js')"], {
  env: { PATH: process.env.PATH, TEST_DATABASE_URL: url },
});

test('the test helpers refuse a remote database', async () => {
  await assert.rejects(load('postgres://u@db.example.test/p43?sslmode=verify-full'), (err) => {
    assert.match(err.stderr, /not a local database/);
    return true;
  });
});

test('the test helpers accept a local database', async () => {
  await load('postgres://u@localhost:5432/p43_test');
});
