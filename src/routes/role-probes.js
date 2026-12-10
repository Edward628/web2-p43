// TEMPORARY probe routes that prove the role checks (Lab 2 · A) until real
// routes exist. Q-011: the courses plan deletes this file and its tests.
import { Router } from 'express';
import { requireRole } from '../auth/require-role.js';

export function roleProbesRouter() {
  const router = Router();
  const ok = (req, res) => res.json({ ok: true });
  router.get('/api/admin/ping', requireRole('admin'), ok);
  router.get('/api/staff/ping', requireRole('assistant', 'professor'), ok);
  router.get('/api/professor/ping', requireRole('professor'), ok);
  return router;
}
