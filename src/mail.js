// Email (D-027). Every email is a row of email_outbox first; send() delivers the
// pending ones with fetch: Brevo's HTTPS API in production (Render Free blocks
// SMTP), Mailpit's send API locally, a fake in tests. A failed send stays
// pending and is tried again; a row is sent at most once (the rows are locked
// while they are sent).
import { answerEmail, answerRows } from './notify.js';
import { digestEmail } from './digest.js';

const SENDER_NAME = 'Q&A de curs';

// RFC 2606 / 6761: these never reach a real inbox, so they are never sent to.
const RESERVED = ['test', 'example', 'invalid', 'localhost'];
export function isReservedAddress(email) {
  const domain = email.split('@').pop().toLowerCase();
  return RESERVED.some((tld) => domain === tld || domain.endsWith(`.${tld}`));
}

async function post(fetchFn, name, url, headers, body) {
  const res = await fetchFn(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json', ...headers },
    body: JSON.stringify(body),
  });
  // The status only: the answer may echo what was sent.
  if (!res.ok) throw new Error(`${name}: ${res.status}`);
}

export const brevoTransport = ({ apiKey, fetch: fetchFn = fetch }) => ({
  send: ({ from, to, subject, text }) => post(fetchFn, 'brevo', 'https://api.brevo.com/v3/smtp/email', { 'api-key': apiKey }, {
    sender: { email: from, name: SENDER_NAME }, to: [{ email: to }], subject, textContent: text,
  }),
});

export const mailpitTransport = ({ url, fetch: fetchFn = fetch }) => ({
  send: ({ from, to, subject, text }) => post(fetchFn, 'mailpit', `${url.replace(/\/+$/, '')}/api/v1/send`, {}, {
    From: { Email: from, Name: SENDER_NAME }, To: [{ Email: to }], Subject: subject, Text: text,
  }),
});

export function transportFor(mail) {
  if (mail.brevoApiKey) return brevoTransport({ apiKey: mail.brevoApiKey });
  if (mail.mailpitUrl) return mailpitTransport({ url: mail.mailpitUrl });
  return null;
}

// ready: false while a setting is missing; the emails then wait in the outbox.
export function createMailer(pool, { transport, from, appUrl }) {
  const ready = Boolean(transport && from && appUrl);
  const inFlight = new Set();

  async function sendPending(userId = null) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const { rows } = await client.query(
        `SELECT o.id, o.user_id, o.kind, o.answer_id, o.digest_id, u.email
         FROM email_outbox o
         JOIN users u ON u.id = o.user_id
         WHERE o.status = 'pending' AND ($1::int IS NULL OR o.user_id = $1)
         ORDER BY o.user_id, o.id
         FOR UPDATE OF o SKIP LOCKED`,
        [userId],
      );
      // Per person: one email for all their pending answers, one per digest.
      for (const userRows of Map.groupBy(rows, (row) => row.user_id).values()) {
        const to = userRows[0].email;
        const answers = userRows.filter((row) => row.kind === 'answer');
        const emails = [
          ...(answers.length ? [{ rows: answers, make: async () => answerEmail(appUrl, await answerRows(client, answers.map((row) => row.answer_id))) }] : []),
          ...userRows.filter((row) => row.kind === 'digest').map((row) => ({ rows: [row], make: () => digestEmail(client, appUrl, row.digest_id) })),
        ];
        for (const email of emails) {
          const ids = email.rows.map((row) => row.id);
          if (isReservedAddress(to)) {
            await client.query("UPDATE email_outbox SET status = 'skipped' WHERE id = ANY($1)", [ids]);
            continue;
          }
          try {
            await transport.send({ from, to, ...await email.make() });
            await client.query("UPDATE email_outbox SET status = 'sent', sent_at = now(), attempts = attempts + 1, last_error = NULL WHERE id = ANY($1)", [ids]);
          } catch (err) {
            await client.query('UPDATE email_outbox SET attempts = attempts + 1, last_error = $2 WHERE id = ANY($1)', [ids, String(err.message).slice(0, 200)]);
          }
        }
      }
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  return {
    ready,
    // Sends a user's pending emails in the background; never throws.
    flush(userId) {
      if (!ready) return;
      const job = sendPending(userId).catch((err) => console.error('email:', err.message));
      inFlight.add(job);
      job.finally(() => inFlight.delete(job));
    },
    // Sends every pending email now (the digest job); a failed send stays pending.
    sendAll: () => (ready ? sendPending() : Promise.resolve()),
    idle: async () => { while (inFlight.size) await Promise.all(inFlight); },
  };
}
