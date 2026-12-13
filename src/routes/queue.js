import { Router } from 'express';
import { parseId } from '../auth/require-member.js';
import { describeQueuers } from '../authorship.js';
import { cleanTitle, viewerOf } from '../posts.js';
import { ETA, perKind, waitFor } from '../eta.js';
import { RULE, orderQueue } from '../queue-rule.js';

const SESSIONS = '/api/courses/:courseId/sessions';
const SESSION = `${SESSIONS}/:sessionId`;
const ENTRY = `${SESSION}/entries/:entryId`;
const KINDS = ['short', 'long'];
const MAX_LINK = 500;

const isStaff = (req) => req.member.role !== 'student';
const refuse = (res, status, error) => res.status(status).json({ error });
const staffOnly = (req, res, next) => (isStaff(req) ? next() : refuse(res, 403, 'forbidden'));
const studentsOnly = (req, res, next) => (isStaff(req) ? refuse(res, 403, 'forbidden') : next());
const isId = (value) => Number.isInteger(value) && parseId(String(value)) !== null;

// The room, or for an online session an https link; null when malformed.
function readPlace(mode, place) {
  if (mode === 'in_person') return cleanTitle(place);
  if (mode !== 'online' || typeof place !== 'string' || place.length > MAX_LINK) return null;
  return /^https:\/\/\S+$/.test(place) && URL.canParse(place) ? place : null;
}

// The entries as orderQueue reads them.
const forRule = (rows) => rows.map((row) => ({
  id: row.id, kind: row.kind, folderId: row.folder_id, status: row.status, joinedAt: row.joined_at,
}));
const orderOf = (session, rows) => orderQueue(forRule(rows), { priorityFolderId: session.priority_folder_id });

// The office-hours queue (M-06, D-021). Staff open and close a session, call
// students and record how long it took; students join with a subject and see
// only their own place (Q-003). All routes here run after requireMember (app.js),
// and every query is limited to req.course.id.
export function queueRouter(pool, hub) {
  const router = Router();
  // After a change is committed: every open page of the course reads its view again.
  const announce = (req) => hub.publish(req.course.id);

  const entriesOf = async (db, sessionId) => (await db.query(
    `SELECT id, user_id, folder_id, subject, kind, status, joined_at, called_at
     FROM queue_entries WHERE session_id = $1 ORDER BY id`,
    [sessionId],
  )).rows;

  // The latest finished consultations of the course, per kind, newest first.
  const durationsOf = async (courseId) => (await pool.query(
    `SELECT kind, minutes FROM (
       SELECT kind, extract(epoch FROM finished_at - called_at) / 60 AS minutes,
              row_number() OVER (PARTITION BY kind ORDER BY finished_at DESC, id DESC) AS latest
       FROM queue_entries WHERE course_id = $1 AND status = 'done' AND finished_at IS NOT NULL
     ) d WHERE latest <= $2 ORDER BY latest`,
    [courseId, ETA.etaWindow],
  )).rows.map((row) => ({ kind: row.kind, minutes: Number(row.minutes) }));

  // Runs change(client, session) with the session locked, so that people
  // joining, leaving and being called take turns. change answers [status, body].
  async function inSession(req, res, next, change) {
    const sessionId = parseId(req.params.sessionId);
    if (sessionId === null) return refuse(res, 404, 'not_found');
    const client = await pool.connect().catch(next);
    if (!client) return;
    try {
      await client.query('BEGIN');
      const { rows: [session] } = await client.query(
        'SELECT id, mode, place, priority_folder_id, closed_at FROM oh_sessions WHERE course_id = $1 AND id = $2 FOR UPDATE',
        [req.course.id, sessionId],
      );
      const [status, body] = session ? await change(client, session) : [404, { error: 'not_found' }];
      await client.query('COMMIT');
      if (status < 300) announce(req);
      if (body === undefined) res.status(status).end();
      else res.status(status).json(body);
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      next(err);
    } finally {
      client.release();
    }
  }

  // The entry of the URL, in the locked session; null if there is none.
  async function entryIn(client, req, session) {
    const id = parseId(req.params.entryId);
    if (id === null) return null;
    const { rows: [entry] } = await client.query(
      'SELECT id, status, called_at <= now() - make_interval(mins => $3) AS absent_long_enough FROM queue_entries WHERE session_id = $1 AND id = $2',
      [session.id, id, RULE.noShowMinutes],
    );
    return entry ?? null;
  }

  // The open session of the course and the viewer's view of it.
  router.get('/api/courses/:courseId/queue', async (req, res, next) => {
    try {
      const { rows: [session] } = await pool.query(
        'SELECT id, mode, place, priority_folder_id, opened_at FROM oh_sessions WHERE course_id = $1 AND closed_at IS NULL',
        [req.course.id],
      );
      if (!session) return res.json({ session: null });
      const rows = await entriesOf(pool, session.id);
      const order = orderOf(session, rows);
      const places = new Map(order.map((place) => [place.id, place]));
      const view = {
        session: {
          id: session.id,
          mode: session.mode,
          // The link of an online session goes only to staff and to the student called.
          place: session.mode === 'in_person' || isStaff(req) ? session.place : null,
          openedAt: session.opened_at,
          priorityFolderId: session.priority_folder_id,
          maxPasses: RULE.maxPasses,
          noShowMinutes: RULE.noShowMinutes,
        },
        waiting: order.length,
      };
      const fields = (row) => ({
        id: row.id, subject: row.subject, kind: row.kind, folderId: row.folder_id, status: row.status,
        joinedAt: row.joined_at, calledAt: row.called_at,
      });
      const placeOf = (row) => places.get(row.id) ?? { position: null, passedBy: null, priority: null };

      if (isStaff(req)) {
        const called = rows.filter((row) => row.status === 'called').sort((a, b) => a.called_at - b.called_at);
        const shown = [...called, ...order.map((place) => rows.find((row) => row.id === place.id))];
        const people = await describeQueuers(pool, viewerOf(req), shown);
        view.entries = shown.map((row, i) => {
          const { position, passedBy, priority } = placeOf(row);
          const { id, ...rest } = fields(row);
          return { id, name: people[i].name, ...rest, position, passedBy, priority };
        });
        return res.json(view);
      }

      const own = rows.filter((row) => row.user_id === req.user.id).at(-1);
      if (!own) return res.json({ ...view, mine: null });
      const { position, passedBy, priority } = placeOf(own);
      const kindsAhead = position === null ? null : order.slice(0, position - 1).map((place) => rows.find((row) => row.id === place.id).kind);
      view.mine = {
        ...fields(own),
        position,
        ahead: position === null ? null : position - 1,
        passedBy,
        priority,
        link: own.status === 'called' && session.mode === 'online' ? session.place : null,
      };
      // My estimated wait, while I wait: from the latest real durations (src/eta.js).
      view.estimate = kindsAhead && { ...waitFor(kindsAhead, perKind(await durationsOf(req.course.id), ETA)), startMinutes: ETA.startMinutes };
      res.json(view);
    } catch (err) {
      next(err);
    }
  });

  // The page's stream of "changed" (D-020); open as long as the page is.
  router.get('/api/courses/:courseId/queue/events', (req, res) => hub.subscribe(req.course.id, res));

  router.post(SESSIONS, staffOnly, async (req, res, next) => {
    const { mode } = req.body ?? {};
    const place = readPlace(mode, req.body?.place);
    if (place === null) return refuse(res, 400, 'bad_request');
    try {
      const { rows } = await pool.query(
        `INSERT INTO oh_sessions (course_id, mode, place, opened_by) VALUES ($1, $2, $3, $4)
         ON CONFLICT DO NOTHING RETURNING id`,
        [req.course.id, mode, place, req.user.id],
      );
      if (!rows.length) return refuse(res, 409, 'session_open');
      announce(req);
      res.status(201).json({ session: { id: rows[0].id } });
    } catch (err) {
      next(err);
    }
  });

  // Closing twice changes nothing more.
  router.delete(SESSION, staffOnly, async (req, res, next) => {
    try {
      const { rowCount } = await pool.query(
        'UPDATE oh_sessions SET closed_at = coalesce(closed_at, now()) WHERE course_id = $1 AND id = $2',
        [req.course.id, parseId(req.params.sessionId)],
      );
      if (!rowCount) return refuse(res, 404, 'not_found');
      announce(req);
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  });

  const folderOfCourse = async (client, req, folderId) => (await client.query(
    'SELECT 1 FROM folders WHERE course_id = $1 AND id = $2', [req.course.id, folderId],
  )).rows.length > 0;

  // { folderId: id | null }: the folder whose questions pass like short ones.
  router.put(`${SESSION}/priority`, staffOnly, (req, res, next) => {
    const { folderId } = req.body ?? {};
    if (folderId !== null && !isId(folderId)) return refuse(res, 400, 'bad_request');
    return inSession(req, res, next, async (client, session) => {
      if (session.closed_at) return [409, { error: 'closed' }];
      if (folderId !== null && !await folderOfCourse(client, req, folderId)) return [400, { error: 'bad_request' }];
      await client.query('UPDATE oh_sessions SET priority_folder_id = $2 WHERE id = $1', [session.id, folderId]);
      return [204];
    });
  });

  // A student joins: { subject, kind: 'short' | 'long', folderId }.
  router.post(`${SESSION}/entries`, studentsOnly, (req, res, next) => {
    const { kind, folderId } = req.body ?? {};
    const subject = cleanTitle(req.body?.subject);
    if (subject === null || !KINDS.includes(kind) || !isId(folderId)) return refuse(res, 400, 'bad_request');
    return inSession(req, res, next, async (client, session) => {
      if (session.closed_at) return [409, { error: 'closed' }];
      if (!await folderOfCourse(client, req, folderId)) return [400, { error: 'bad_request' }];
      const { rows } = await client.query(
        `INSERT INTO queue_entries (session_id, course_id, user_id, folder_id, subject, kind)
         VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT DO NOTHING RETURNING id`,
        [session.id, req.course.id, req.user.id, folderId, subject, kind],
      );
      return rows.length ? [201, { entry: { id: rows[0].id } }] : [409, { error: 'in_queue' }];
    });
  });

  // Leaving twice changes nothing more.
  router.delete(`${SESSION}/entries/mine`, (req, res, next) => inSession(req, res, next, async (client, session) => {
    await client.query(
      "UPDATE queue_entries SET status = 'left' WHERE session_id = $1 AND user_id = $2 AND status IN ('waiting', 'called')",
      [session.id, req.user.id],
    );
    return [204];
  }));

  // Staff correct a question's kind while it waits.
  router.put(`${ENTRY}/kind`, staffOnly, (req, res, next) => {
    const { kind } = req.body ?? {};
    if (!KINDS.includes(kind)) return refuse(res, 400, 'bad_request');
    return inSession(req, res, next, async (client, session) => {
      const entry = await entryIn(client, req, session);
      if (!entry) return [404, { error: 'not_found' }];
      if (entry.status !== 'waiting') return [409, { error: 'not_waiting' }];
      await client.query('UPDATE queue_entries SET kind = $2 WHERE id = $1', [entry.id, kind]);
      return [204];
    });
  });

  // Calls the first in order (D-021).
  router.post(`${SESSION}/next`, staffOnly, (req, res, next) => inSession(req, res, next, async (client, session) => {
    if (session.closed_at) return [409, { error: 'closed' }];
    const [first] = orderOf(session, await entriesOf(client, session.id));
    if (!first) return [409, { error: 'empty' }];
    await client.query("UPDATE queue_entries SET status = 'called', called_at = now() WHERE id = $1", [first.id]);
    return [200, { entry: { id: first.id } }];
  }));

  // The duration is the time from the call to this.
  router.put(`${ENTRY}/done`, staffOnly, (req, res, next) => inSession(req, res, next, async (client, session) => {
    const entry = await entryIn(client, req, session);
    if (!entry) return [404, { error: 'not_found' }];
    if (entry.status !== 'called') return [409, { error: 'not_called' }];
    await client.query("UPDATE queue_entries SET status = 'done', finished_at = now() WHERE id = $1", [entry.id]);
    return [204];
  }));

  // Called and absent for RULE.noShowMinutes: removed, with no duration. They
  // can join again, as a new arrival.
  router.put(`${ENTRY}/no-show`, staffOnly, (req, res, next) => inSession(req, res, next, async (client, session) => {
    const entry = await entryIn(client, req, session);
    if (!entry) return [404, { error: 'not_found' }];
    if (entry.status !== 'called') return [409, { error: 'not_called' }];
    if (!entry.absent_long_enough) return [409, { error: 'too_early' }];
    await client.query("UPDATE queue_entries SET status = 'no_show' WHERE id = $1", [entry.id]);
    return [204];
  }));

  return router;
}
