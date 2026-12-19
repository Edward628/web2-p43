import express, { Router } from 'express';
import { parseId } from '../auth/require-member.js';
import { cleanFile, MAX_FILE_SIZE } from '../files.js';

// Attachments on questions (M-02, D-029). The question's author adds and deletes
// them; every member downloads them. A file is named atasament-<number>.<ext>
// and keeps no metadata (src/files.js). All routes here run after requireMember
// (app.js), and every query is limited to req.course.id.
const FILES = '/api/courses/:courseId/questions/:questionId/attachments';
const MAX_FILES = 3;
const EXTENSIONS = {
  'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'application/pdf': 'pdf',
};
const ERRORS = { unsupported_type: 415, malformed: 422, pdf_author: 422 };

const fileName = (number, mime) => `atasament-${number}.${EXTENSIONS[mime]}`;

// What every member may know about an attachment: nothing about who sent it.
export const toAttachment = ({ number, mime, size }) => ({ number, name: fileName(number, mime), mime, size });

// A question's attachments, for its page.
export async function listAttachments(db, questionId) {
  const { rows } = await db.query(
    'SELECT number, mime, octet_length(data) AS size FROM attachments WHERE question_id = $1 ORDER BY number',
    [questionId],
  );
  return rows.map(toAttachment);
}

// The number in a URL: 1, 2 or 3.
const parseNumber = (text) => (/^[1-3]$/.test(text) ? Number(text) : null);

export function attachmentsRouter(pool) {
  const router = Router();

  // The file is the whole body; its type comes from its bytes, never from the header.
  router.post(FILES, express.raw({ type: () => true, limit: MAX_FILE_SIZE }), async (req, res, next) => {
    const questionId = parseId(req.params.questionId);
    const client = await pool.connect().catch(next);
    if (!client) return;
    try {
      await client.query('BEGIN');
      // Locked, so uploads sent at the same time are counted one after another.
      const { rows: [question] } = await client.query(
        'SELECT author_id, merged_into FROM questions WHERE course_id = $1 AND id = $2 FOR UPDATE',
        [req.course.id, questionId],
      );
      const refuse = async (status, error) => {
        await client.query('ROLLBACK');
        res.status(status).json({ error });
      };
      if (!question) return await refuse(404, 'not_found');
      if (question.author_id !== req.user.id) return await refuse(403, 'not_author');
      // A duplicate's place is the earlier question (D-019).
      if (question.merged_into !== null) return await refuse(409, 'merged');
      const { rows: taken } = await client.query('SELECT number FROM attachments WHERE question_id = $1', [questionId]);
      if (taken.length >= MAX_FILES) return await refuse(409, 'too_many');
      const file = cleanFile(Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0));
      if (file.error) return await refuse(ERRORS[file.error], file.error);
      const used = new Set(taken.map((row) => row.number));
      const number = [1, 2, 3].find((n) => !used.has(n));
      const { rows: [row] } = await client.query(
        `INSERT INTO attachments (question_id, number, mime, data) VALUES ($1, $2, $3, $4)
         RETURNING number, mime, octet_length(data) AS size`,
        [questionId, number, file.type.mime, file.data],
      );
      await client.query('COMMIT');
      res.status(201).json({ attachment: toAttachment(row) });
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      next(err);
    } finally {
      client.release();
    }
  });

  // Images are shown in the page; a PDF is downloaded, never opened in it.
  router.get(`${FILES}/:number`, async (req, res, next) => {
    const number = parseNumber(req.params.number);
    try {
      const { rows: [file] } = number === null ? { rows: [] } : await pool.query(
        `SELECT a.mime, a.data FROM attachments a JOIN questions q ON q.id = a.question_id
         WHERE q.course_id = $1 AND q.id = $2 AND a.number = $3`,
        [req.course.id, parseId(req.params.questionId), number],
      );
      if (!file) return res.status(404).json({ error: 'not_found' });
      const disposition = file.mime === 'application/pdf' ? 'attachment' : 'inline';
      res.set({
        'Content-Type': file.mime,
        'Content-Disposition': `${disposition}; filename="${fileName(number, file.mime)}"`,
        // A number can be reused after a delete, so the browser asks again each time.
        'Cache-Control': 'private, no-cache',
      });
      res.send(file.data);
    } catch (err) {
      next(err);
    }
  });

  router.delete(`${FILES}/:number`, async (req, res, next) => {
    const number = parseNumber(req.params.number);
    try {
      const { rows: [question] } = await pool.query(
        'SELECT author_id FROM questions WHERE course_id = $1 AND id = $2', [req.course.id, parseId(req.params.questionId)],
      );
      if (!question) return res.status(404).json({ error: 'not_found' });
      if (question.author_id !== req.user.id) return res.status(403).json({ error: 'not_author' });
      const { rowCount } = number === null ? { rowCount: 0 } : await pool.query(
        'DELETE FROM attachments WHERE question_id = $1 AND number = $2', [parseId(req.params.questionId), number],
      );
      if (!rowCount) return res.status(404).json({ error: 'not_found' });
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  });

  return router;
}
