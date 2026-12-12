import { Router } from 'express';
import { hashInviteToken } from '../auth/invite-token.js';
import { hashPassword } from '../auth/password.js';
import { startSession } from './auth.js';

const MIN_PASSWORD = 10;
const MAX_NAME = 100;
const MAX_EMAIL = 254;

const VALID_INVITE = 'token_hash = $1 AND revoked_at IS NULL AND expires_at > now() AND uses < max_uses';

// The fields of the form, cleaned, or null when one is missing or malformed.
// Anything else in the body (e.g. a role) is ignored.
function readForm(body) {
  const { token, displayName, email, password } = body ?? {};
  if (![token, displayName, email, password].every((v) => typeof v === 'string')) return null;
  // One line, without invisible characters (a name made only of those looks empty).
  const name = displayName.replace(/\s+/g, ' ').replace(/\p{C}/gu, '').trim();
  const address = email.trim().toLowerCase();
  if (!name || name.length > MAX_NAME) return null;
  if (address.length > MAX_EMAIL || !/^[^\s@\0]+@[^\s@\0]+$/.test(address)) return null;
  return { tokenHash: hashInviteToken(token), name, email: address, password };
}

// Takes one place on the invite and creates the account and its membership,
// all or nothing. The UPDATE locks the invite, so people racing for the last
// place take turns. Resolves to { user } or { error }.
async function createAccount(pool, { tokenHash, name, email }, passwordHash) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const invite = await client.query(
      `UPDATE course_invites SET uses = uses + 1 WHERE ${VALID_INVITE} RETURNING course_id, role`,
      [tokenHash],
    );
    const user = invite.rows.length && await client.query(
      `INSERT INTO users (email, display_name, password_hash, role) VALUES ($1, $2, $3, 'user')
       ON CONFLICT (email) DO NOTHING
       RETURNING id, email, display_name, role`,
      [email, name, passwordHash],
    );
    if (!user || !user.rows.length) {
      await client.query('ROLLBACK');
      return { error: user ? 'email_taken' : 'invalid_invite' };
    }
    await client.query(
      'INSERT INTO course_members (course_id, user_id, role) VALUES ($1, $2, $3)',
      [invite.rows[0].course_id, user.rows[0].id, invite.rows[0].role],
    );
    await client.query('COMMIT');
    return { user: user.rows[0] };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {}); // the first error is the one to report
    throw err;
  } finally {
    client.release();
  }
}

const STATUS = { invalid_invite: 404, email_taken: 409 };

export function registerRouter(pool) {
  const router = Router();

  router.post('/api/register', async (req, res, next) => {
    const form = readForm(req.body);
    if (!form) return res.status(400).json({ error: 'bad_request' });
    const refuse = (error) => res.status(STATUS[error]).json({ error });
    try {
      // Checked before the slow password hash, so a stranger without a valid
      // link cannot keep the server busy. createAccount checks both again.
      const invite = await pool.query(`SELECT 1 FROM course_invites WHERE ${VALID_INVITE}`, [form.tokenHash]);
      if (!invite.rows.length) return refuse('invalid_invite');
      if (form.password.length < MIN_PASSWORD) return res.status(400).json({ error: 'password_too_short' });
      const taken = await pool.query('SELECT 1 FROM users WHERE email = $1', [form.email]);
      if (taken.rows.length) return refuse('email_taken');

      const { user, error } = await createAccount(pool, form, await hashPassword(form.password));
      if (error) return refuse(error);
      startSession(req, res, next, 201, user);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
