import { Router } from 'express';
import { parseId } from '../auth/require-member.js';
import { describeAuthors } from '../authorship.js';
import { renderMarkdown } from '../markdown.js';
import { isBody, readAnonymity, readEditedAnonymity, viewerOf } from '../posts.js';

const MAX_TITLE = 150;

// All routes here run after requireMember (app.js), and every query is limited
// to req.course.id, so a question is reachable only through its own course.
const COLUMNS = 'id, folder_id, author_id, anonymity, title, created_at';

// What every member may know about a question; the author fields come only from
// describeAuthors.
function toSummary(row, author) {
  return { id: row.id, title: row.title, folderId: row.folder_id, createdAt: row.created_at, ...author };
}

// The cleaned fields, or null when one is missing or malformed. Postgres text
// cannot hold a NUL character.
function readQuestion(body) {
  const { title, body: source, folderId } = body ?? {};
  if (typeof title !== 'string' || !isBody(source) || !Number.isInteger(folderId)) return null;
  const cleanTitle = title.replace(/\s+/g, ' ').trim();
  if (!cleanTitle || cleanTitle.length > MAX_TITLE || cleanTitle.includes('\0')) return null;
  if (parseId(String(folderId)) === null) return null;
  return { title: cleanTitle, source, folderId };
}

export function questionsRouter(pool) {
  const router = Router();

  // Newest first; ?folder=<id> keeps one folder.
  router.get('/api/courses/:courseId/questions', async (req, res, next) => {
    const { folder } = req.query;
    const folderId = typeof folder === 'string' ? parseId(folder) : null;
    if (folder !== undefined && folderId === null) return res.status(400).json({ error: 'bad_request' });
    try {
      const { rows } = await pool.query(
        `SELECT ${COLUMNS} FROM questions
         WHERE course_id = $1 AND ($2::integer IS NULL OR folder_id = $2)
         ORDER BY created_at DESC, id DESC`,
        [req.course.id, folderId],
      );
      const authors = await describeAuthors(pool, viewerOf(req), rows);
      res.json({ questions: rows.map((row, i) => toSummary(row, authors[i])) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/api/courses/:courseId/questions', async (req, res, next) => {
    const question = readQuestion(req.body);
    if (!question) return res.status(400).json({ error: 'bad_request' });
    const { anonymity, error } = readAnonymity(req.member.role, req.body.anonymity);
    if (error) return res.status(400).json({ error });
    try {
      // Inserts nothing when the folder is not one of this course's.
      const { rows } = await pool.query(
        `INSERT INTO questions (course_id, folder_id, author_id, anonymity, title, body)
         SELECT course_id, id, $3, $4, $5, $6 FROM folders WHERE course_id = $1 AND id = $2
         RETURNING id`,
        [req.course.id, question.folderId, req.user.id, anonymity, question.title, question.source],
      );
      if (!rows.length) return res.status(400).json({ error: 'bad_request' });
      res.status(201).json({ question: { id: rows[0].id } });
    } catch (err) {
      next(err);
    }
  });

  router.get('/api/courses/:courseId/questions/:questionId', async (req, res, next) => {
    const id = parseId(req.params.questionId);
    try {
      const { rows } = await pool.query(
        `SELECT ${COLUMNS}, body FROM questions WHERE course_id = $1 AND id = $2`,
        [req.course.id, id],
      );
      if (!rows.length) return res.status(404).json({ error: 'not_found' });
      const [author] = await describeAuthors(pool, viewerOf(req), rows);
      res.json({ question: { ...toSummary(rows[0], author), body: renderMarkdown(rows[0].body) } });
    } catch (err) {
      next(err);
    }
  });

  // The markdown, for the edit form; only for the author.
  router.get('/api/courses/:courseId/questions/:questionId/source', async (req, res, next) => {
    try {
      const { rows } = await pool.query(
        'SELECT body AS source FROM questions WHERE course_id = $1 AND id = $2 AND author_id = $3',
        [req.course.id, parseId(req.params.questionId), req.user.id],
      );
      if (!rows.length) return res.status(404).json({ error: 'not_found' });
      res.json(rows[0]);
    } catch (err) {
      next(err);
    }
  });

  // The author edits their question. Nothing says that it was edited.
  router.put('/api/courses/:courseId/questions/:questionId', async (req, res, next) => {
    const question = readQuestion(req.body);
    if (!question) return res.status(400).json({ error: 'bad_request' });
    const id = parseId(req.params.questionId);
    try {
      const { rows: [old] } = await pool.query(
        'SELECT author_id, anonymity FROM questions WHERE course_id = $1 AND id = $2', [req.course.id, id],
      );
      if (!old) return res.status(404).json({ error: 'not_found' });
      if (old.author_id !== req.user.id) return res.status(403).json({ error: 'not_author' });
      const { anonymity, error } = readEditedAnonymity(req.member.role, req.body.anonymity, old.anonymity);
      if (error) return res.status(400).json({ error });
      // Changes nothing when the folder is not one of this course's.
      const { rowCount } = await pool.query(
        `UPDATE questions q SET folder_id = f.id, title = $4, body = $5, anonymity = coalesce($6, q.anonymity)
         FROM folders f WHERE q.id = $1 AND f.id = $2 AND f.course_id = $3`,
        [id, question.folderId, req.course.id, question.title, question.source, anonymity],
      );
      if (!rowCount) return res.status(400).json({ error: 'bad_request' });
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  });

  return router;
}
