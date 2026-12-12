import { Router } from 'express';
import { cleanTitle } from '../posts.js';
import { findSimilar } from '../similar.js';

// Runs after requireMember (app.js), and looks only in req.course.id.
export function similarRouter(pool) {
  const router = Router();

  // The questions like the one being written. A POST, so that the draft title is
  // in no URL and no log; it is not stored. Nothing here is about the authors.
  router.post('/api/courses/:courseId/questions/similar', async (req, res, next) => {
    const title = cleanTitle(req.body?.title);
    if (title === null) return res.status(400).json({ error: 'bad_request' });
    try {
      const similar = await findSimilar(pool, req.course.id, title);
      const { rows } = await pool.query(
        `SELECT question_id, count(*)::int AS count, bool_or(validated_at IS NOT NULL) AS validated
         FROM answers WHERE question_id = ANY($1) GROUP BY question_id`,
        [similar.map(({ id }) => id)],
      );
      const answers = new Map(rows.map((row) => [row.question_id, row]));
      res.json({
        questions: similar.map(({ id, title: found }) => ({
          id, title: found, answerCount: answers.get(id)?.count ?? 0, validated: answers.get(id)?.validated ?? false,
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
