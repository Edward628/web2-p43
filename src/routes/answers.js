import { Router } from 'express';
import { parseId } from '../auth/require-member.js';
import { describeAuthors } from '../authorship.js';
import { renderMarkdown } from '../markdown.js';
import { isBody, readAnonymity, viewerOf } from '../posts.js';

// All routes here run after requireMember (app.js), and every query is limited
// to req.course.id, so an answer is reachable only through its own question and
// course.
const ANSWERS = '/api/courses/:courseId/questions/:questionId/answers';
const notFound = (res) => res.status(404).json({ error: 'not_found' });

export function answersRouter(pool) {
  const router = Router();

  // For the question list: how many answers, and whether one is validated.
  // Questions without answers are left out.
  router.get('/api/courses/:courseId/answer-counts', async (req, res, next) => {
    try {
      const { rows } = await pool.query(
        `SELECT q.id AS "questionId", count(*)::int AS count, bool_or(a.validated_at IS NOT NULL) AS validated
         FROM answers a JOIN questions q ON q.id = a.question_id
         WHERE q.course_id = $1
         GROUP BY q.id ORDER BY q.id`,
        [req.course.id],
      );
      res.json({ answerCounts: rows });
    } catch (err) {
      next(err);
    }
  });

  // Oldest first.
  router.get(ANSWERS, async (req, res, next) => {
    const questionId = parseId(req.params.questionId);
    try {
      const question = await pool.query('SELECT 1 FROM questions WHERE course_id = $1 AND id = $2', [req.course.id, questionId]);
      if (!question.rows.length) return notFound(res);
      const { rows } = await pool.query(
        `SELECT id, author_id, author_role, anonymity, body, created_at, validated_at
         FROM answers WHERE question_id = $1 ORDER BY created_at, id`,
        [questionId],
      );
      const authors = await describeAuthors(pool, viewerOf(req), rows);
      res.json({
        answers: rows.map((row, i) => ({
          id: row.id,
          createdAt: row.created_at,
          authorRole: row.author_role,
          validated: row.validated_at !== null,
          ...authors[i],
          body: renderMarkdown(row.body),
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post(ANSWERS, async (req, res, next) => {
    const { body, anonymity: level } = req.body ?? {};
    if (!isBody(body)) return res.status(400).json({ error: 'bad_request' });
    const { anonymity, error } = readAnonymity(req.member.role, level);
    if (error) return res.status(400).json({ error });
    try {
      // Inserts nothing when the question is not one of this course's.
      const { rows } = await pool.query(
        `INSERT INTO answers (question_id, author_id, author_role, anonymity, body)
         SELECT id, $3, $4, $5, $6 FROM questions WHERE course_id = $1 AND id = $2
         RETURNING id`,
        [req.course.id, parseId(req.params.questionId), req.user.id, req.member.role, anonymity, body],
      );
      if (!rows.length) return notFound(res);
      res.status(201).json({ answer: { id: rows[0].id } });
    } catch (err) {
      next(err);
    }
  });

  // PUT validates, DELETE takes it back; doing it twice changes nothing more.
  const setValidated = (validated) => async (req, res, next) => {
    if (req.member.role !== 'professor') return res.status(403).json({ error: 'forbidden' });
    try {
      const { rowCount } = await pool.query(
        `UPDATE answers a SET validated_at = CASE WHEN $4 THEN coalesce(a.validated_at, now()) END
         FROM questions q
         WHERE q.course_id = $1 AND q.id = $2 AND a.question_id = q.id AND a.id = $3`,
        [req.course.id, parseId(req.params.questionId), parseId(req.params.answerId), validated],
      );
      if (!rowCount) return notFound(res);
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  };
  router.put(`${ANSWERS}/:answerId/validation`, setValidated(true));
  router.delete(`${ANSWERS}/:answerId/validation`, setValidated(false));

  return router;
}
