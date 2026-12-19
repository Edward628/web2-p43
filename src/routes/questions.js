import { Router } from 'express';
import { listAttachments } from './attachments.js';
import { isFollowing } from './follows.js';
import { parseId } from '../auth/require-member.js';
import { describeAuthors } from '../authorship.js';
import { renderMarkdown } from '../markdown.js';
import { cleanTitle, isBody, readAnonymity, readEditedAnonymity, viewerOf } from '../posts.js';
import { unanswered, validated } from '../unanswered.js';

// All routes here run after requireMember (app.js), and every query is limited
// to req.course.id, so a question is reachable only through its own course.
export const QUESTION_COLUMNS = 'id, folder_id, author_id, anonymity, title, created_at';

// What every member may know about a question; the author fields come only from
// describeAuthors.
function toSummary(row, author) {
  return { id: row.id, title: row.title, folderId: row.folder_id, createdAt: row.created_at, ...author };
}

// With the text, for its page.
export function toQuestion(row, author) {
  return { ...toSummary(row, author), body: renderMarkdown(row.body) };
}

// The cleaned fields, or null when one is missing or malformed.
function readQuestion(body) {
  const { body: source, folderId } = body ?? {};
  const title = cleanTitle(body?.title);
  if (title === null || !isBody(source) || !Number.isInteger(folderId)) return null;
  if (parseId(String(folderId)) === null) return null;
  return { title, source, folderId };
}

// The filters of the question list (D-025), or null when one is malformed.
const STATES = { unanswered, validated };
const MAX_SEARCH = 200;
function readFilters({ folder, state, q }) {
  const folderId = typeof folder === 'string' ? parseId(folder) : null;
  if (folder !== undefined && folderId === null) return null;
  if (state !== undefined && !(typeof state === 'string' && Object.hasOwn(STATES, state))) return null;
  if (q !== undefined && (typeof q !== 'string' || q.length > MAX_SEARCH)) return null;
  return { folderId, state: state ?? null, search: q?.trim() || null };
}

// Full-text search (D-025): Romanian, without diacritics on either side.
const words = (text) => `to_tsvector('romanian', unaccent(${text}))`;

// The words of a search found in a question with any of them (D-025): each counts
// 2 in a title, 1 in a text or an answer; a duplicate counts for its earlier question.
// Words of 1–2 letters („nu”, „de”) are left out, unless the search has nothing else.
const SOME_WORDS = `
  WITH every AS (SELECT unnest(tsvector_to_array(${words('$3')})) AS lexeme),
  sought AS (
    SELECT lexeme FROM every
    WHERE length(lexeme) > 2 OR NOT EXISTS (SELECT 1 FROM every WHERE length(lexeme) > 2)
  ),
  docs AS (
    SELECT coalesce(q.merged_into, q.id) AS id, tsvector_to_array(${words('q.title')}) AS title,
           tsvector_to_array(${words('q.body')}) AS text, true AS in_question
    FROM questions q WHERE q.course_id = $1
    UNION ALL
    SELECT coalesce(q.merged_into, q.id), '{}', tsvector_to_array(${words('a.body')}), false
    FROM answers a JOIN questions q ON q.id = a.question_id WHERE q.course_id = $1
  )
  SELECT d.id, s.lexeme, bool_or(s.lexeme = ANY(d.title)) AS in_title, bool_or(d.in_question) AS in_question
  FROM docs d JOIN sought s ON s.lexeme = ANY(d.title) OR s.lexeme = ANY(d.text)
  GROUP BY d.id, s.lexeme`;

// The questions of a course, without the duplicates (D-019), filtered; with a
// search also words: 'all' when the results have every word, 'some' when none had
// them all and these have some of them (D-025). With every word: the best match
// first; with some: the most words first. inQuestion is false when only an answer
// matched; a matching duplicate counts for its earlier question. Without a
// search: newest first.
async function findQuestions(pool, courseId, { folderId, state, search }) {
  const columns = QUESTION_COLUMNS.split(', ').map((column) => `shown.${column}`).join(', ');
  const where = `shown.course_id = $1 AND shown.merged_into IS NULL AND ($2::integer IS NULL OR shown.folder_id = $2)${
    state ? ` AND ${STATES[state]('shown')}` : ''}`;
  if (search) {
    const { rows: [{ any }] } = await pool.query(
      "SELECT numnode(websearch_to_tsquery('romanian', unaccent($1))) > 0 AS any", [search],
    );
    if (!any) search = null; // no word in it: the whole list
  }
  if (!search) {
    const { rows } = await pool.query(
      `SELECT ${columns} FROM questions shown WHERE ${where} ORDER BY shown.created_at DESC, shown.id DESC`,
      [courseId, folderId],
    );
    return { rows };
  }
  const { rows: all } = await pool.query(
    `WITH query AS (SELECT websearch_to_tsquery('romanian', unaccent($3)) AS sought),
     hits AS (
       SELECT coalesce(q.merged_into, q.id) AS id, true AS in_question,
              ts_rank(setweight(${words('q.title')}, 'A') || setweight(${words('q.body')}, 'B'), sought) AS rank
       FROM questions q, query WHERE q.course_id = $1 AND (${words('q.title')} || ${words('q.body')}) @@ sought
       UNION ALL
       SELECT coalesce(q.merged_into, q.id), false, ts_rank(setweight(${words('a.body')}, 'C'), sought)
       FROM answers a JOIN questions q ON q.id = a.question_id, query
       WHERE q.course_id = $1 AND ${words('a.body')} @@ sought
     )
     SELECT ${columns}, bool_or(hits.in_question) AS "inQuestion"
     FROM hits JOIN questions shown ON shown.id = hits.id
     WHERE ${where}
     GROUP BY shown.id ORDER BY max(hits.rank) DESC, shown.created_at DESC, shown.id DESC`,
    [courseId, folderId, search],
  );
  if (all.length) return { rows: all, words: 'all' };
  const { rows: some } = await pool.query(
    `WITH hits AS (${SOME_WORDS})
     SELECT ${columns}, bool_or(hits.in_question) AS "inQuestion"
     FROM hits JOIN questions shown ON shown.id = hits.id
     WHERE ${where}
     GROUP BY shown.id
     ORDER BY sum(CASE WHEN hits.in_title THEN 2 ELSE 1 END) DESC, shown.created_at DESC, shown.id DESC`,
    [courseId, folderId, search],
  );
  return some.length ? { rows: some, words: 'some' } : { rows: [], words: 'all' };
}

export function questionsRouter(pool) {
  const router = Router();

  // ?folder=<id>, ?state=unanswered|validated, ?q=<search> (D-025).
  router.get('/api/courses/:courseId/questions', async (req, res, next) => {
    const filters = readFilters(req.query);
    if (!filters) return res.status(400).json({ error: 'bad_request' });
    try {
      const { rows, words: found } = await findQuestions(pool, req.course.id, filters);
      const authors = await describeAuthors(pool, viewerOf(req), rows);
      res.json({
        questions: rows.map((row, i) => (
          'inQuestion' in row ? { ...toSummary(row, authors[i]), foundInAnswer: !row.inQuestion } : toSummary(row, authors[i])
        )),
        ...(found ? { words: found } : {}),
      });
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
        `SELECT ${QUESTION_COLUMNS}, body FROM questions WHERE course_id = $1 AND id = $2`,
        [req.course.id, id],
      );
      if (!rows.length) return res.status(404).json({ error: 'not_found' });
      const [author] = await describeAuthors(pool, viewerOf(req), rows);
      // Only whether the viewer follows (D-030).
      const following = await isFollowing(pool, id, req.user.id);
      res.json({ question: toQuestion(rows[0], author), following, attachments: await listAttachments(pool, id) });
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
