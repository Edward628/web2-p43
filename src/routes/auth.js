import { Router } from 'express';
import { hashPassword, verifyPassword } from '../auth/password.js';
import { isLoginBlocked, recordLoginFailure } from '../auth/rate-limit.js';
import { requireUser, toPublicUser } from '../auth/require-role.js';

export const SESSION_COOKIE = 'sid';
export const SESSION_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'strict',
  maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days, renewed on every request (rolling)
};

// Verified when the email is unknown, so both failures take about the same time.
const dummyHash = hashPassword('not-a-real-password');

// Signs the user in and answers with them. A new session id every time (no
// session fixation).
export function startSession(req, res, next, status, row) {
  req.session.regenerate((err) => {
    if (err) return next(err);
    req.session.userId = row.id;
    res.status(status).json({ user: toPublicUser(row) });
  });
}

export function authRouter(pool) {
  const router = Router();

  router.post('/api/auth/login', async (req, res, next) => {
    // Only email and password are read; anything else in the body (e.g. role) is ignored.
    // Postgres text cannot hold a NUL character.
    const { email, password } = req.body ?? {};
    if (typeof email !== 'string' || typeof password !== 'string' || !email || !password || email.includes('\0')) {
      return res.status(400).json({ error: 'bad_request' });
    }
    const key = email.toLowerCase();
    try {
      if (await isLoginBlocked(pool, key, req.ip)) {
        return res.status(429).json({ error: 'too_many_attempts' });
      }
      const { rows } = await pool.query(
        'SELECT id, email, display_name, role, password_hash FROM users WHERE email = $1',
        [key],
      );
      const row = rows[0];
      const ok = await verifyPassword(row ? row.password_hash : await dummyHash, password);
      if (!row || !ok) {
        await recordLoginFailure(pool, key, req.ip);
        return res.status(401).json({ error: 'invalid_credentials' });
      }
      startSession(req, res, next, 200, row);
    } catch (err) {
      next(err);
    }
  });

  router.post('/api/auth/logout', (req, res, next) => {
    req.session.destroy((err) => {
      if (err) return next(err);
      res.clearCookie(SESSION_COOKIE, SESSION_COOKIE_OPTIONS); // Express 5 ignores maxAge here
      res.status(204).end();
    });
  });

  router.get('/api/me', requireUser, (req, res) => {
    res.json({ user: req.user });
  });

  return router;
}
