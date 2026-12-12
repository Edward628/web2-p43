import { Router } from 'express';
import { parseId } from '../auth/require-member.js';
import { countAnswers } from '../merged.js';
import { cleanTitle } from '../posts.js';
import { findSimilar } from '../similar.js';

// Runs after requireMember (app.js), and looks only in req.course.id.
export function similarRouter(pool) {
  const router = Router();

  // The questions like the one being written. A POST, so that the draft title is
  // in no URL and no log; it is not stored. Nothing here is about the authors.
  // before (optional): only questions earlier than this one, to merge it into.
  router.post('/api/courses/:courseId/questions/similar', async (req, res, next) => {
    const title = cleanTitle(req.body?.title);
    const before = req.body?.before;
    const badBefore = before !== undefined && (!Number.isInteger(before) || parseId(String(before)) === null);
    if (title === null || badBefore) return res.status(400).json({ error: 'bad_request' });
    try {
      const similar = await findSimilar(pool, req.course.id, title, before);
      const answers = new Map((await countAnswers(pool, req.course.id)).map((counts) => [counts.questionId, counts]));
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
