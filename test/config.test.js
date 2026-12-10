import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../src/config.js';

// 3. config throws naming each missing required var; no default secret
test('config throws naming each missing required variable, with no default secret', () => {
  assert.throws(() => loadConfig({}), (err) => {
    assert.match(err.message, /DATABASE_URL/);
    assert.match(err.message, /SESSION_SECRET/);
    return true;
  });
  assert.throws(() => loadConfig({ DATABASE_URL: 'postgres://x@localhost/x' }), /SESSION_SECRET/);
  assert.throws(() => loadConfig({ SESSION_SECRET: 'a-secret-value' }), /DATABASE_URL/);
  assert.throws(
    () => loadConfig({ DATABASE_URL: 'postgres://x@localhost/x', SESSION_SECRET: '' }),
    /SESSION_SECRET/,
  );

  const config = loadConfig({ DATABASE_URL: 'postgres://x@localhost/x', SESSION_SECRET: 'a-secret-value' });
  assert.equal(config.databaseUrl, 'postgres://x@localhost/x');
  assert.equal(config.sessionSecret, 'a-secret-value');
});
