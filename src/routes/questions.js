import { Router } from 'express';
import { parseId } from '../auth/require-member.js';
import { ANONYMITY_LEVELS, describeAuthors } from '../authorship.js';
import { renderMarkdown } from '../markdown.js';

const MAX_TITLE = 150;
const MAX_BODY = 10_000;

// All routes here run after requireMember (app.js), and every query is limited
// to req.course.id, so a question is reachable only through its own course.
const COLUMNS = 'id, folder_id, author_id, anonymity, title, created_at';

// What every member may know about a question; the author fields come only from
// describeAuthors.
function toSummary(row, author) {
  return { id: row.id, title: row.title, folderId: row.folder_id, createdAt: row.created_at, ...author };
}

const viewerOf = (req) => ({ id: req.user.id, role: req.member.role });

// The post's anonymity level, or an error code. A student always chooses one;
// staff posts are always public, and an anonymous one is refused rather than
// published under the name (D-013).
function readAnonymity(role, anonymity) {
  if (role === 'student') {
    return ANONYMITY_LEVELS.includes(anonymity) ? { anonymity } : { error: 'bad_request' };
  }
  return anonymity === undefined || anonymity === 'public' ? { anonymity: 'public' } : { error: 'staff_not_anonymous' };
}

// The cleaned fields, or null when one is missing or malformed. Postgres text
// cannot hold a NUL character.
function readQuestion(body) {
  const { title, body: source, folderId } = body ?? {};
  if (typeof title !== 'string' || typeof source !== 'string' || !Number.isInteger(folderId)) return null;
  const cleanTitle = title.replace(/\s+/g, ' ').trim();
  if (!cleanTitle || cleanTitle.length > MAX_TITLE || cleanTitle.includes('\0')) return null;
  if (!source.trim() || source.length > MAX_BODY || source.includes('\0')) return null;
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

  return router;
}
