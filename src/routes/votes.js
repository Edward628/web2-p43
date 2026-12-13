import { Router } from 'express';
import { parseId } from '../auth/require-member.js';
import { countVotes } from '../merged.js';

const VOTE = '/api/courses/:courseId/questions/:questionId/vote';

// "Și eu vreau să știu" votes on questions. The answers say how many voted and
// whether the viewer did, never who. All routes here run after requireMember
// (app.js), and every query is limited to req.course.id.
export function votesRouter(pool) {
  const router = Router();

  // Questions without votes are left out.
  router.get('/api/courses/:courseId/vote-counts', async (req, res, next) => {
    try {
      res.json({ voteCounts: await countVotes(pool, req.course.id, req.user.id) });
    } catch (err) {
      next(err);
    }
  });

  router.put(VOTE, (req, res, next) => changeVote(req, res, next, async ({ id, merged_into: earlier }) => {
    // The votes for a duplicate go to the earlier question (D-019).
    if (earlier !== null) return 'merged';
    await pool.query('INSERT INTO question_votes (question_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [id, req.user.id]);
  }));

  // Takes back my votes on its duplicates too: they are shown as one.
  router.delete(VOTE, (req, res, next) => changeVote(req, res, next, async ({ id }) => {
    await pool.query(
      'DELETE FROM question_votes WHERE user_id = $2 AND question_id IN (SELECT id FROM questions WHERE id = $1 OR merged_into = $1)',
      [id, req.user.id],
    );
  }));

  // change(question) may give an error code, for a 409. Doing it twice changes
  // nothing more.
  async function changeVote(req, res, next, change) {
    const questionId = parseId(req.params.questionId);
    try {
      const { rows: [question] } = await pool.query(
        'SELECT id, merged_into, author_id = $3 AS own FROM questions WHERE course_id = $1 AND id = $2',
        [req.course.id, questionId, req.user.id],
      );
      if (!question) return res.status(404).json({ error: 'not_found' });
      if (question.own) return res.status(403).json({ error: 'own_question' });
      const error = await change(question);
      if (error) return res.status(409).json({ error });
      const counts = (await countVotes(pool, req.course.id, req.user.id)).find((c) => c.questionId === questionId);
      res.json({ vote: { count: counts?.count ?? 0, mine: counts?.mine ?? false } });
    } catch (err) {
      next(err);
    }
  }

  return router;
}
