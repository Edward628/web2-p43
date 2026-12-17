import { Router } from 'express';
import { parseId } from '../auth/require-member.js';
import { describeAuthors } from '../authorship.js';
import { renderMarkdown } from '../markdown.js';
import { isBody, viewerOf } from '../posts.js';

// Announcements (D-031): the professor and the assistants post to their course,
// always named (D-013), and only an announcement's own author edits or deletes
// it. No email is sent (D-009). All routes here run after requireMember
// (app.js), and every query is limited to req.course.id.
const ANNOUNCEMENTS = '/api/courses/:courseId/announcements';
const ONE = `${ANNOUNCEMENTS}/:announcementId`;
const notFound = (res) => res.status(404).json({ error: 'not_found' });

export function announcementsRouter(pool) {
  const router = Router();

  // Newest first; the page shows the latest 3 and the rest on demand.
  router.get(ANNOUNCEMENTS, async (req, res, next) => {
    try {
      const { rows } = await pool.query(
        `SELECT id, author_id, author_role, 'public' AS anonymity, body, created_at
         FROM announcements WHERE course_id = $1 ORDER BY created_at DESC, id DESC`,
        [req.course.id],
      );
      const authors = await describeAuthors(pool, viewerOf(req), rows);
      res.json({
        announcements: rows.map((row, i) => ({
          id: row.id,
          createdAt: row.created_at,
          authorRole: row.author_role,
          ...authors[i],
          body: renderMarkdown(row.body),
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post(ANNOUNCEMENTS, async (req, res, next) => {
    if (req.member.role === 'student') return res.status(403).json({ error: 'staff_only' });
    const body = req.body?.body;
    if (!isBody(body)) return res.status(400).json({ error: 'bad_request' });
    try {
      const { rows: [saved] } = await pool.query(
        'INSERT INTO announcements (course_id, author_id, author_role, body) VALUES ($1, $2, $3, $4) RETURNING id',
        [req.course.id, req.user.id, req.member.role, body],
      );
      res.status(201).json({ announcement: { id: saved.id } });
    } catch (err) {
      next(err);
    }
  });

  // The markdown, for the edit form; only for the author.
  router.get(`${ONE}/source`, async (req, res, next) => {
    try {
      const { rows } = await pool.query(
        'SELECT body AS source FROM announcements WHERE course_id = $1 AND id = $2 AND author_id = $3',
        [req.course.id, parseId(req.params.announcementId), req.user.id],
      );
      if (!rows.length) return notFound(res);
      res.json(rows[0]);
    } catch (err) {
      next(err);
    }
  });

  router.put(ONE, (req, res, next) => {
    const body = req.body?.body;
    if (!isBody(body)) return res.status(400).json({ error: 'bad_request' });
    return byAuthor(req, res, next, (id) => pool.query('UPDATE announcements SET body = $2, edited_at = now() WHERE id = $1', [id, body]));
  });

  router.delete(ONE, (req, res, next) => (
    byAuthor(req, res, next, (id) => pool.query('DELETE FROM announcements WHERE id = $1', [id]))
  ));

  // change(id) runs only for the announcement's own author.
  async function byAuthor(req, res, next, change) {
    try {
      const { rows: [found] } = await pool.query(
        'SELECT id, author_id FROM announcements WHERE course_id = $1 AND id = $2',
        [req.course.id, parseId(req.params.announcementId)],
      );
      if (!found) return notFound(res);
      if (found.author_id !== req.user.id) return res.status(403).json({ error: 'not_author' });
      await change(found.id);
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  }

  return router;
}
