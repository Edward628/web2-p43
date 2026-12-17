// The email transports (D-027): what each one sends, and the reserved test
// domains that are never sent to. fetch is a stub; nothing leaves the machine.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const load = () => import('../src/mail.js');
const MESSAGE = { from: 'p43@pilot-mail.ro', to: 'ana@studenti.ro', subject: 'Subiect', text: 'Text' };

function stubFetch(status = 201) {
  const calls = [];
  const fetch = async (url, init) => {
    calls.push({ url, ...init, body: JSON.parse(init.body) });
    return new Response(JSON.stringify({ messageId: 'x' }), { status });
  };
  return { calls, fetch };
}

test('Brevo: one POST to its HTTPS API, with the key in a header', async () => {
  const { brevoTransport } = await load();
  const { calls, fetch } = stubFetch();
  await brevoTransport({ apiKey: 'secret-key', fetch }).send(MESSAGE);
  assert.equal(calls.length, 1);
  const [call] = calls;
  assert.equal(call.url, 'https://api.brevo.com/v3/smtp/email');
  assert.equal(call.method, 'POST');
  assert.equal(call.headers['api-key'], 'secret-key');
  assert.deepEqual(call.body, { sender: { email: MESSAGE.from, name: 'Q&A de curs' }, to: [{ email: MESSAGE.to }], subject: 'Subiect', textContent: 'Text' });
});

test('Brevo: an answer other than 2xx is an error that names the status, never the key', async () => {
  const { brevoTransport } = await load();
  const { fetch } = stubFetch(401);
  await assert.rejects(brevoTransport({ apiKey: 'secret-key', fetch }).send(MESSAGE), (err) => {
    assert.equal(err.message, 'brevo: 401');
    return true;
  });
});

test('Mailpit: one POST to its send API', async () => {
  const { mailpitTransport } = await load();
  const { calls, fetch } = stubFetch(200);
  await mailpitTransport({ url: 'http://127.0.0.1:8025/', fetch }).send(MESSAGE);
  assert.equal(calls[0].url, 'http://127.0.0.1:8025/api/v1/send');
  assert.deepEqual(calls[0].body, { From: { Email: MESSAGE.from, Name: 'Q&A de curs' }, To: [{ Email: MESSAGE.to }], Subject: 'Subiect', Text: 'Text' });
  await assert.rejects(mailpitTransport({ url: 'http://x', fetch: stubFetch(500).fetch }).send(MESSAGE), /mailpit: 500/);
});

test('reserved test domains are recognised, real ones are not', async () => {
  const { isReservedAddress } = await load();
  for (const email of ['a@b.test', 'a@x.example', 'a@example', 'a@y.invalid', 'a@localhost', 'a@z.localhost', 'A@B.TEST']) {
    assert.ok(isReservedAddress(email), email);
  }
  for (const email of ['a@gmail.com', 'a@ulbs.ro', 'a@test.ro', 'a@example.com', 'a@contest']) {
    assert.ok(!isReservedAddress(email), email);
  }
});

// mail.js may read the users table (authorship.test.js) only for the address
// of each outbox row's own recipient: one join, on o.user_id, and u.email alone.
test('the outbox query reads only the email of the row\'s own user', async () => {
  const { readFile } = await import('node:fs/promises');
  const code = (await readFile(new URL('../src/mail.js', import.meta.url), 'utf8')).replace(/\/\/.*$/gm, '');
  assert.deepEqual(code.match(/\busers\b[^\n]*/g), ['users u ON u.id = o.user_id']);
  assert.deepEqual([...new Set(code.match(/\bu\.\w+/g))].sort(), ['u.email', 'u.id']);
  assert.doesNotMatch(code, /display_?name|password|is_test/i);
});
