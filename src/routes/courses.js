import { Router } from 'express';
import { requireUser } from '../auth/require-role.js';

// The routes under /api/courses/:courseId run after requireMember (app.js).
export function coursesRouter(pool) {
  const router = Router();

  router.get('/api/courses', requireUser, async (req, res, next) => {
    try {
      const { rows } = await pool.query(
        `SELECT c.id, c.name, m.role
         FROM course_members m JOIN courses c ON c.id = m.course_id
         WHERE m.user_id = $1
         ORDER BY c.name, c.id`,
        [req.user.id],
      );
      res.json({ courses: rows });
    } catch (err) {
      next(err);
    }
  });

  router.get('/api/courses/:courseId', async (req, res, next) => {
    try {
      const { rows: folders } = await pool.query(
        'SELECT id, name FROM folders WHERE course_id = $1 ORDER BY position, id',
        [req.course.id],
      );
      res.json({ course: { ...req.course, role: req.member.role, folders } });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
