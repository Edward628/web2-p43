import { Router } from 'express';
import { describeAuthors } from '../authorship.js';
import { viewerOf } from '../posts.js';
import { SLA_HOURS, unanswered } from '../unanswered.js';
import { QUESTION_COLUMNS } from './questions.js';

// The page of unanswered questions (M-05, D-024), for staff only. Runs after
// requireMember (app.js), so a non-member gets 404 before this.
export function unansweredRouter(pool) {
  const router = Router();

  // Oldest first. The server says when each one is due and whether it is past
  // the SLA, so the page does not depend on the computer's clock: dueInMinutes is
  // the minutes left, rounded, negative once past; overdue alone decides which.
  router.get('/api/courses/:courseId/unanswered', async (req, res, next) => {
    if (req.member.role === 'student') return res.status(403).json({ error: 'forbidden' });
    const columns = QUESTION_COLUMNS.split(', ').map((column) => `shown.${column}`).join(', ');
    try {
      const { rows } = await pool.query(
        `SELECT ${columns}, due.at AS due_at, due.at <= now() AS overdue,
                round(extract(epoch FROM due.at - now()) / 60)::int AS due_in_minutes
         FROM questions shown, LATERAL (SELECT shown.created_at + make_interval(hours => $2) AS at) due
         WHERE shown.course_id = $1 AND shown.merged_into IS NULL AND ${unanswered('shown')}
         ORDER BY shown.created_at, shown.id`,
        [req.course.id, SLA_HOURS],
      );
      const authors = await describeAuthors(pool, viewerOf(req), rows);
      res.json({
        slaHours: SLA_HOURS,
        questions: rows.map((row, i) => ({
          id: row.id, title: row.title, folderId: row.folder_id, createdAt: row.created_at, ...authors[i],
          dueAt: row.due_at, overdue: row.overdue, dueInMinutes: row.due_in_minutes,
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
