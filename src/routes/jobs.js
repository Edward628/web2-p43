// The digest job's route (D-004): a scheduled GitHub Actions workflow calls it
// with a secret; the work runs here (src/digest.js). It answers with counts only.
import { createHash, timingSafeEqual } from 'node:crypto';
import { Router } from 'express';
import { runDigest } from '../digest.js';

const digestOf = (text) => createHash('sha256').update(text).digest();
// Compared as hashes, so the time taken says nothing about the secret.
const sameSecret = (given, secret) => timingSafeEqual(digestOf(given), digestOf(secret));

export function jobsRouter(pool, mailer, secret) {
  const router = Router();

  router.post('/api/jobs/digest', async (req, res, next) => {
    if (!secret) return res.status(503).json({ error: 'not_configured' });
    const given = /^Bearer (.+)$/.exec(req.get('authorization') ?? '')?.[1];
    if (!given || !sameSecret(given, secret)) return res.status(401).json({ error: 'unauthorized' });
    try {
      res.json(await runDigest(pool, mailer));
    } catch (err) {
      next(err);
    }
  });

  return router;
}
