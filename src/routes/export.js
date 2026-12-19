import { Router } from 'express';
import { ANSWER_COLUMNS, toAnswer } from './answers.js';
import { toAttachment } from './attachments.js';
import { toComment } from './comments.js';
import { QUESTION_COLUMNS, toQuestion } from './questions.js';
import { describeAuthors } from '../authorship.js';
import { viewerOf } from '../posts.js';

// The course export (W-04, D-033): the professor only, one JSON file. Runs after
// requireMember (app.js), so a non-member gets 404 before this. Every post is
// built by the same functions as the routes that show it, and every author
// field comes from one describeAuthors call with the professor as the viewer, so
// the file never holds more than the professor sees in the app (D-010).
// Attachments by their generic names only, never the files (D-029).

const QUESTIONS = `SELECT ${QUESTION_COLUMNS}, body, merged_into FROM questions WHERE course_id = $1 ORDER BY created_at, id`;
const ANSWERS = `
  SELECT ${ANSWER_COLUMNS.split(', ').map((column) => `a.${column}`).join(', ')}, a.question_id
  FROM answers a JOIN questions q ON q.id = a.question_id
  WHERE q.course_id = $1 ORDER BY a.created_at, a.id`;
const COMMENTS = `
  SELECT c.id, c.answer_id, c.author_id, c.anonymity, c.body, c.created_at
  FROM comments c JOIN answers a ON a.id = c.answer_id JOIN questions q ON q.id = a.question_id
  WHERE q.course_id = $1 ORDER BY c.created_at, c.id`;
const ATTACHMENTS = `
  SELECT t.question_id, t.number, t.mime, octet_length(t.data) AS size
  FROM attachments t JOIN questions q ON q.id = t.question_id
  WHERE q.course_id = $1 ORDER BY t.number`;
const FOLDERS = 'SELECT id, name FROM folders WHERE course_id = $1 ORDER BY position, id';

// rows grouped by one of their columns, in their order.
function groupBy(rows, column, toItem) {
  const groups = new Map();
  for (const row of rows) {
    if (!groups.has(row[column])) groups.set(row[column], []);
    groups.get(row[column]).push(toItem(row));
  }
  return (key) => groups.get(key) ?? [];
}

export function exportRouter(pool) {
  const router = Router();

  router.get('/api/courses/:courseId/export', async (req, res, next) => {
    if (req.member.role !== 'professor') return res.status(403).json({ error: 'forbidden' });
    try {
      const [questions, answers, comments, attachments, folders] = await Promise.all(
        [QUESTIONS, ANSWERS, COMMENTS, ATTACHMENTS, FOLDERS].map(async (sql) => (await pool.query(sql, [req.course.id])).rows),
      );
      const authors = await describeAuthors(pool, viewerOf(req), [...questions, ...answers, ...comments]);
      const authorOf = new Map([...questions, ...answers, ...comments].map((row, i) => [row, authors[i]]));

      const commentsOf = groupBy(comments, 'answer_id', (row) => toComment(row, authorOf.get(row)));
      const answersOf = groupBy(answers, 'question_id', (row) => ({ ...toAnswer(row, authorOf.get(row)), comments: commentsOf(row.id) }));
      const attachmentsOf = groupBy(attachments, 'question_id', toAttachment);

      const exportedAt = new Date();
      res.set({
        'Content-Disposition': `attachment; filename="curs-${req.course.id}-export-${exportedAt.toISOString().slice(0, 10)}.json"`,
        'Cache-Control': 'private, no-store',
      });
      res.json({
        exportedAt: exportedAt.toISOString(),
        course: { ...req.course, folders },
        questions: questions.map((row) => ({
          ...toQuestion(row, authorOf.get(row)),
          mergedInto: row.merged_into,
          attachments: attachmentsOf(row.id),
          answers: answersOf(row.id),
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
