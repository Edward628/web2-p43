// A user's email settings (D-028): emails about answers to their questions,
// and the digest (off, daily or weekly). Only their own, only with a session.
import { Router } from 'express';
import { requireUser } from '../auth/require-role.js';

const DIGESTS = ['off', 'daily', 'weekly'];
const PATH = '/api/me/notifications';
const DEFAULTS = { notifyAnswers: true, digest: 'off' }; // also the columns' defaults

export function notificationsRouter(pool) {
  const router = Router();

  router.get(PATH, requireUser, async (req, res, next) => {
    try {
      const { rows: [row] } = await pool.query('SELECT notify_answers, digest FROM notification_settings WHERE user_id = $1', [req.user.id]);
      res.json(row ? { notifyAnswers: row.notify_answers, digest: row.digest } : DEFAULTS);
    } catch (err) {
      next(err);
    }
  });

  router.put(PATH, requireUser, async (req, res, next) => {
    const { notifyAnswers, digest } = req.body ?? {};
    if (typeof notifyAnswers !== 'boolean' || !DIGESTS.includes(digest)) return res.status(400).json({ error: 'bad_request' });
    try {
      await pool.query(
        `INSERT INTO notification_settings (user_id, notify_answers, digest) VALUES ($1, $2, $3)
         ON CONFLICT (user_id) DO UPDATE SET notify_answers = excluded.notify_answers, digest = excluded.digest`,
        [req.user.id, notifyAnswers, digest],
      );
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  });

  return router;
}
