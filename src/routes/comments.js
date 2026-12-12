import { Router } from 'express';
import { parseId } from '../auth/require-member.js';
import { describeAuthors } from '../authorship.js';
import { isBody, readAnonymity, viewerOf } from '../posts.js';

const MAX_COMMENT = 1000;

// Comments on answers, as plain text. All routes here run after requireMember
// (app.js), and every query is limited to req.course.id.
export function commentsRouter(pool) {
  const router = Router();

  // The comments of all the answers of a question, oldest first.
  router.get('/api/courses/:courseId/questions/:questionId/comments', async (req, res, next) => {
    const questionId = parseId(req.params.questionId);
    try {
      const question = await pool.query('SELECT 1 FROM questions WHERE course_id = $1 AND id = $2', [req.course.id, questionId]);
      if (!question.rows.length) return res.status(404).json({ error: 'not_found' });
      const { rows } = await pool.query(
        `SELECT c.id, c.answer_id, c.author_id, c.anonymity, c.body, c.created_at
         FROM comments c JOIN answers a ON a.id = c.answer_id
         WHERE a.question_id = $1 ORDER BY c.created_at, c.id`,
        [questionId],
      );
      const authors = await describeAuthors(pool, viewerOf(req), rows);
      res.json({
        comments: rows.map((row, i) => ({
          id: row.id, answerId: row.answer_id, createdAt: row.created_at, ...authors[i], body: row.body,
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/api/courses/:courseId/questions/:questionId/answers/:answerId/comments', async (req, res, next) => {
    const { body, anonymity: level } = req.body ?? {};
    if (!isBody(body, MAX_COMMENT)) return res.status(400).json({ error: 'bad_request' });
    const { anonymity, error } = readAnonymity(req.member.role, level);
    if (error) return res.status(400).json({ error });
    try {
      // Inserts nothing when the answer is not one of this question and course.
      const { rows } = await pool.query(
        `INSERT INTO comments (answer_id, author_id, anonymity, body)
         SELECT a.id, $4, $5, $6 FROM answers a JOIN questions q ON q.id = a.question_id
         WHERE q.course_id = $1 AND q.id = $2 AND a.id = $3
         RETURNING id`,
        [req.course.id, parseId(req.params.questionId), parseId(req.params.answerId), req.user.id, anonymity, body],
      );
      if (!rows.length) return res.status(404).json({ error: 'not_found' });
      res.status(201).json({ comment: { id: rows[0].id } });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
