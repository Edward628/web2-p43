import { Router } from 'express';
import { parseId } from '../auth/require-member.js';
import { describeAuthors } from '../authorship.js';
import { viewerOf } from '../posts.js';
import { listAnswers } from './answers.js';
import { listComments } from './comments.js';
import { QUESTION_COLUMNS, toQuestion } from './questions.js';

const MERGE = '/api/courses/:courseId/questions/:questionId/merge';
const notFound = (res) => res.status(404).json({ error: 'not_found' });

function requireStaff(req, res, next) {
  if (req.member.role === 'student') return res.status(403).json({ error: 'forbidden' });
  next();
}

// Merging duplicates (D-019): only the link merged_into changes. All routes here
// run after requireMember (app.js), and every query is limited to req.course.id.
export function mergeRouter(pool) {
  const router = Router();

  // The earlier question this one was merged into, or the questions merged into
  // this one, with their answers and comments. Each has its own author fields.
  router.get('/api/courses/:courseId/questions/:questionId/duplicates', async (req, res, next) => {
    const id = parseId(req.params.questionId);
    try {
      const { rows: [question] } = await pool.query(
        `SELECT e.id, e.title FROM questions q LEFT JOIN questions e ON e.id = q.merged_into
         WHERE q.course_id = $1 AND q.id = $2`,
        [req.course.id, id],
      );
      if (!question) return notFound(res);
      const { rows } = await pool.query(
        `SELECT ${QUESTION_COLUMNS}, body FROM questions WHERE course_id = $1 AND merged_into = $2 ORDER BY id`,
        [req.course.id, id],
      );
      const viewer = viewerOf(req);
      const authors = await describeAuthors(pool, viewer, rows);
      const duplicates = [];
      for (const [i, row] of rows.entries()) {
        duplicates.push({
          ...toQuestion(row, authors[i]),
          answers: await listAnswers(pool, viewer, row.id),
          comments: await listComments(pool, viewer, row.id),
        });
      }
      res.json({ mergedInto: question.id === null ? null : question, duplicates });
    } catch (err) {
      next(err);
    }
  });

  router.put(MERGE, requireStaff, async (req, res, next) => {
    const id = parseId(req.params.questionId);
    const { into } = req.body ?? {};
    if (!Number.isInteger(into) || parseId(String(into)) === null) return res.status(400).json({ error: 'bad_request' });
    const client = await pool.connect().catch(next);
    if (!client) return;
    try {
      await client.query('BEGIN');
      // One merge at a time in a course, so that two of them cannot make a chain.
      await client.query('SELECT 1 FROM courses WHERE id = $1 FOR NO KEY UPDATE', [req.course.id]);
      const { rows } = await client.query(
        'SELECT id, merged_into FROM questions WHERE course_id = $1 AND id = ANY($2)', [req.course.id, [id, into]],
      );
      const question = rows.find((row) => row.id === id);
      const earlier = rows.find((row) => row.id === into);
      let error = null;
      if (!question) error = [404, 'not_found'];
      else if (!earlier || into >= id) error = [400, 'bad_request'];
      else if (earlier.merged_into !== null || ![null, into].includes(question.merged_into)) error = [409, 'merged'];
      // Its own duplicates follow it.
      else await client.query('UPDATE questions SET merged_into = $2 WHERE id = $1 OR merged_into = $1', [id, into]);
      await client.query('COMMIT');
      if (error) return res.status(error[0]).json({ error: error[1] });
      res.status(204).end();
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      next(err);
    } finally {
      client.release();
    }
  });

  // Separates one duplicate; doing it twice changes nothing more.
  router.delete(MERGE, requireStaff, async (req, res, next) => {
    try {
      const { rowCount } = await pool.query(
        'UPDATE questions SET merged_into = NULL WHERE course_id = $1 AND id = $2',
        [req.course.id, parseId(req.params.questionId)],
      );
      if (!rowCount) return notFound(res);
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  });

  return router;
}
