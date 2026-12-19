import { Router } from 'express';
import { parseId } from '../auth/require-member.js';
import { describeAuthors } from '../authorship.js';
import { renderMarkdown } from '../markdown.js';
import { countAnswers } from '../merged.js';
import { isBody, readAnonymity, readEditedAnonymity, viewerOf } from '../posts.js';
import { queueAnswerEmail } from '../notify.js';

// All routes here run after requireMember (app.js), and every query is limited
// to req.course.id, so an answer is reachable only through its own question and
// course.
const ANSWERS = '/api/courses/:courseId/questions/:questionId/answers';
const notFound = (res) => res.status(404).json({ error: 'not_found' });

export const ANSWER_COLUMNS = 'id, author_id, author_role, anonymity, body, created_at, validated_at';

// One answer as every route gives it; the author fields come only from describeAuthors.
export function toAnswer(row, author) {
  return {
    id: row.id,
    createdAt: row.created_at,
    authorRole: row.author_role,
    validated: row.validated_at !== null,
    ...author,
    body: renderMarkdown(row.body),
  };
}

// The answers of a question, oldest first.
export async function listAnswers(pool, viewer, questionId) {
  const { rows } = await pool.query(
    `SELECT ${ANSWER_COLUMNS} FROM answers WHERE question_id = $1 ORDER BY created_at, id`,
    [questionId],
  );
  const authors = await describeAuthors(pool, viewer, rows);
  return rows.map((row, i) => toAnswer(row, authors[i]));
}

export function answersRouter(pool, mailer) {
  const router = Router();

  // For the question list: how many answers, and whether one is validated.
  // Questions without answers are left out.
  router.get('/api/courses/:courseId/answer-counts', async (req, res, next) => {
    try {
      res.json({ answerCounts: await countAnswers(pool, req.course.id) });
    } catch (err) {
      next(err);
    }
  });

  router.get(ANSWERS, async (req, res, next) => {
    const questionId = parseId(req.params.questionId);
    try {
      const question = await pool.query('SELECT 1 FROM questions WHERE course_id = $1 AND id = $2', [req.course.id, questionId]);
      if (!question.rows.length) return notFound(res);
      res.json({ answers: await listAnswers(pool, viewerOf(req), questionId) });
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
      const { rows: [question] } = await pool.query(
        'SELECT id, merged_into FROM questions WHERE course_id = $1 AND id = $2',
        [req.course.id, parseId(req.params.questionId)],
      );
      if (!question) return notFound(res);
      // The answers to a duplicate go to the earlier question (D-019).
      if (question.merged_into !== null) return res.status(409).json({ error: 'merged' });
      // The answer and its emails to the asker and the followers (D-028) are saved
      // in one statement.
      const { rows: [saved] } = await pool.query(
        `WITH answer AS (
           INSERT INTO answers (question_id, author_id, author_role, anonymity, body) VALUES ($2, $1, $3, $4, $5) RETURNING id
         ), queued AS (${queueAnswerEmail('(SELECT id FROM answer)', '$1', '$2')})
         SELECT (SELECT id FROM answer) AS id, ARRAY(SELECT user_id FROM queued) AS notified`,
        [req.user.id, question.id, req.member.role, anonymity, body],
      );
      res.status(201).json({ answer: { id: saved.id } });
      for (const userId of saved.notified) mailer.flush(userId);
    } catch (err) {
      next(err);
    }
  });

  // The markdown, for the edit form; only for the author.
  router.get(`${ANSWERS}/:answerId/source`, async (req, res, next) => {
    try {
      const { rows } = await pool.query(
        `SELECT a.body AS source FROM answers a JOIN questions q ON q.id = a.question_id
         WHERE q.course_id = $1 AND q.id = $2 AND a.id = $3 AND a.author_id = $4`,
        [req.course.id, parseId(req.params.questionId), parseId(req.params.answerId), req.user.id],
      );
      if (!rows.length) return notFound(res);
      res.json(rows[0]);
    } catch (err) {
      next(err);
    }
  });

  // The author edits their answer. Nothing says that it was edited, but a new
  // text loses the validation, which was for the old one (D-017).
  router.put(`${ANSWERS}/:answerId`, async (req, res, next) => {
    const { body, anonymity: level } = req.body ?? {};
    if (!isBody(body)) return res.status(400).json({ error: 'bad_request' });
    const id = parseId(req.params.answerId);
    try {
      const { rows: [old] } = await pool.query(
        `SELECT a.author_id, a.author_role, a.anonymity FROM answers a JOIN questions q ON q.id = a.question_id
         WHERE q.course_id = $1 AND q.id = $2 AND a.id = $3`,
        [req.course.id, parseId(req.params.questionId), id],
      );
      if (!old) return notFound(res);
      if (old.author_id !== req.user.id) return res.status(403).json({ error: 'not_author' });
      // An answer written as staff stays a staff answer (D-016), so it stays named.
      const role = old.author_role === 'student' ? req.member.role : old.author_role;
      const { anonymity, error } = readEditedAnonymity(role, level, old.anonymity);
      if (error) return res.status(400).json({ error });
      await pool.query(
        `UPDATE answers SET body = $2, anonymity = coalesce($3, anonymity),
                validated_at = CASE WHEN body = $2 THEN validated_at END
         WHERE id = $1`,
        [id, body, anonymity],
      );
      res.status(204).end();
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
