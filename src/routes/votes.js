import { Router } from 'express';
import { parseId } from '../auth/require-member.js';

const VOTE = '/api/courses/:courseId/questions/:questionId/vote';

// "Și eu vreau să știu" votes on questions. The answers say how many voted and
// whether the viewer did, never who. All routes here run after requireMember
// (app.js), and every query is limited to req.course.id.
export function votesRouter(pool) {
  const router = Router();

  // Questions without votes are left out.
  router.get('/api/courses/:courseId/vote-counts', async (req, res, next) => {
    try {
      const { rows } = await pool.query(
        `SELECT q.id AS "questionId", count(*)::int AS count, bool_or(v.user_id = $2) AS mine
         FROM question_votes v JOIN questions q ON q.id = v.question_id
         WHERE q.course_id = $1
         GROUP BY q.id ORDER BY q.id`,
        [req.course.id, req.user.id],
      );
      res.json({ voteCounts: rows });
    } catch (err) {
      next(err);
    }
  });

  // change: the query that adds or removes the viewer's vote; doing it twice
  // changes nothing more.
  const vote = (change, mine) => async (req, res, next) => {
    const questionId = parseId(req.params.questionId);
    try {
      const { rows } = await pool.query(
        'SELECT author_id = $3 AS own FROM questions WHERE course_id = $1 AND id = $2',
        [req.course.id, questionId, req.user.id],
      );
      if (!rows.length) return res.status(404).json({ error: 'not_found' });
      if (rows[0].own) return res.status(403).json({ error: 'own_question' });
      await pool.query(change, [questionId, req.user.id]);
      const { rows: [{ count }] } = await pool.query(
        'SELECT count(*)::int AS count FROM question_votes WHERE question_id = $1', [questionId],
      );
      res.json({ vote: { count, mine } });
    } catch (err) {
      next(err);
    }
  };
  router.put(VOTE, vote('INSERT INTO question_votes (question_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', true));
  router.delete(VOTE, vote('DELETE FROM question_votes WHERE question_id = $1 AND user_id = $2', false));

  return router;
}
