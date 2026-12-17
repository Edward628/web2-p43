import { Router } from 'express';
import { parseId } from '../auth/require-member.js';

const FOLLOW = '/api/courses/:courseId/questions/:questionId/follow';

// Following a question (D-030): a student gets its answer emails (D-028). The
// answers say only whether the viewer follows, never who else does or how many.
// All routes here run after requireMember (app.js), and every query is limited
// to req.course.id.
export function followsRouter(pool) {
  const router = Router();

  router.put(FOLLOW, (req, res, next) => changeFollow(req, res, next, async ({ id, merged_into: earlier }) => {
    // A duplicate's answers are on the earlier question (D-019).
    if (earlier !== null) return 'merged';
    await pool.query('INSERT INTO question_follows (question_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [id, req.user.id]);
  }));

  router.delete(FOLLOW, (req, res, next) => changeFollow(req, res, next, async ({ id }) => {
    await pool.query('DELETE FROM question_follows WHERE question_id = $1 AND user_id = $2', [id, req.user.id]);
  }));

  // change(question) may give an error code, for a 409. Doing it twice changes
  // nothing more.
  async function changeFollow(req, res, next, change) {
    const questionId = parseId(req.params.questionId);
    try {
      const { rows: [question] } = await pool.query(
        'SELECT id, merged_into, author_id = $3 AS own FROM questions WHERE course_id = $1 AND id = $2',
        [req.course.id, questionId, req.user.id],
      );
      if (!question) return res.status(404).json({ error: 'not_found' });
      // Staff see every waiting question on the page of unanswered questions.
      if (req.member.role !== 'student') return res.status(403).json({ error: 'students_only' });
      if (question.own) return res.status(403).json({ error: 'own_question' });
      const error = await change(question);
      if (error) return res.status(409).json({ error });
      res.json({ following: await isFollowing(pool, question.id, req.user.id) });
    } catch (err) {
      next(err);
    }
  }

  return router;
}

export async function isFollowing(db, questionId, userId) {
  const { rows } = await db.query('SELECT 1 FROM question_follows WHERE question_id = $1 AND user_id = $2', [questionId, userId]);
  return rows.length > 0;
}
