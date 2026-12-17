// The digest (M-07, D-004, D-028): for each student who turned it on, the new
// questions of the period in the courses where they are a student (not their
// own, not duplicates), and, when their answer emails are off, how many new
// answers their own questions got. Grouped by course; a period is logged once
// per person and kind, so a repeated or late run never sends it twice; a missed
// run is caught up by the next, at most 7 days back. Periods follow Bucharest
// days: daily = yesterday, weekly = last Monday to Sunday. Names no one.
import { plural } from './notify.js';

const TZ = 'Europe/Bucharest';
const CATCH_UP = '7 days';

// SQL over (user, start, end), given as SQL expressions.
const newQuestions = (user, start, end) => `
  SELECT q.id, q.course_id, c.name AS course, f.name AS folder, q.title
  FROM questions q
  JOIN course_members m ON m.course_id = q.course_id AND m.user_id = ${user} AND m.role = 'student'
  JOIN courses c ON c.id = q.course_id
  JOIN folders f ON f.id = q.folder_id
  WHERE q.created_at >= ${start} AND q.created_at < ${end}
    AND q.merged_into IS NULL AND q.author_id <> ${user}`;

const newAnswers = (user, start, end) => `
  SELECT q.id, q.course_id, q.title, count(*)::int AS answers
  FROM answers a
  JOIN questions q ON q.id = a.question_id
  JOIN course_members m ON m.course_id = q.course_id AND m.user_id = ${user} AND m.role = 'student'
  WHERE q.author_id = ${user} AND a.author_id <> ${user}
    AND a.created_at >= ${start} AND a.created_at < ${end}
    AND NOT coalesce((SELECT s.notify_answers FROM notification_settings s WHERE s.user_id = ${user}), true)
  GROUP BY q.id`;

// Logs the periods that ended by `now` and queues an email for those with
// something new. Returns how many emails were queued.
export async function queueDigests(db, now) {
  const { rowCount } = await db.query(
    `WITH periods AS (
       SELECT kind, date_trunc(unit, $1::timestamptz AT TIME ZONE '${TZ}') AT TIME ZONE '${TZ}' AS period_end, span
       FROM (VALUES ('daily', 'day', interval '1 day'), ('weekly', 'week', interval '7 days')) AS k(kind, unit, span)
     ), due AS (
       SELECT s.user_id, p.kind, p.period_end,
              greatest(coalesce((SELECT max(l.period_end) FROM digest_log l WHERE l.user_id = s.user_id AND l.kind = p.kind),
                                p.period_end - p.span),
                       p.period_end - interval '${CATCH_UP}') AS period_start
       FROM notification_settings s
       JOIN periods p ON p.kind = s.digest
       WHERE EXISTS (SELECT 1 FROM course_members m WHERE m.user_id = s.user_id AND m.role = 'student')
     ), logged AS (
       INSERT INTO digest_log (user_id, kind, period_start, period_end)
       SELECT user_id, kind, period_start, period_end FROM due WHERE period_start < period_end
       ON CONFLICT (user_id, kind, period_end) DO NOTHING
       RETURNING id, user_id, period_start, period_end
     )
     INSERT INTO email_outbox (kind, user_id, digest_id)
     SELECT 'digest', l.user_id, l.id FROM logged l
     WHERE EXISTS (${newQuestions('l.user_id', 'l.period_start', 'l.period_end')})
        OR EXISTS (${newAnswers('l.user_id', 'l.period_start', 'l.period_end')})`,
    [now],
  );
  return rowCount;
}

const SUBJECTS = { daily: 'Întrebările noi de ieri', weekly: 'Întrebările noi din săptămâna trecută' };
const questionUrl = (appUrl, courseId, id) => `${appUrl}/question.html?course=${courseId}&question=${id}`;

// The email of one logged period, read again when it is sent.
export async function digestEmail(db, appUrl, digestId) {
  const { rows: [d] } = await db.query('SELECT kind, user_id, period_start, period_end FROM digest_log WHERE id = $1', [digestId]);
  const params = [d.user_id, d.period_start, d.period_end];
  const { rows: questions } = await db.query(`${newQuestions('$1', '$2', '$3')} ORDER BY c.name, q.course_id, q.created_at, q.id`, params);
  const { rows: answered } = await db.query(`${newAnswers('$1', '$2', '$3')} ORDER BY min(a.created_at), q.id`, params);

  const parts = [...Map.groupBy(questions, (q) => q.course_id).values()].map((list) => [
    `${list[0].course}: ${plural(list.length, 'întrebare nouă', 'întrebări noi')}`,
    ...list.map((q) => `- „${q.title}” (${q.folder})\n  ${questionUrl(appUrl, q.course_id, q.id)}`),
  ].join('\n'));
  if (answered.length) {
    parts.push(['Răspunsuri noi la întrebările tale:', ...answered.map((q) => (
      `- ${plural(q.answers, 'răspuns nou', 'răspunsuri noi')} la „${q.title}”\n  ${questionUrl(appUrl, q.course_id, q.id)}`
    ))].join('\n'));
  }
  return {
    subject: SUBJECTS[d.kind],
    text: `${parts.join('\n\n')}\n\n—\nPrimești acest rezumat pentru că l-ai cerut. Îl poți schimba sau opri din pagina Notificări: ${appUrl}/settings.html\n`,
  };
}

// The job (D-004): queue the periods that ended, then send everything pending,
// the answer emails that failed before included. Without mail the emails wait.
export async function runDigest(pool, mailer, now = new Date()) {
  const queued = await queueDigests(pool, now);
  if (mailer.ready) await mailer.sendAll();
  return { queued, mail: mailer.ready };
}
