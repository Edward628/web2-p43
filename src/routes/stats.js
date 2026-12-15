import { Router } from 'express';

// The professor's statistics (M-08, D-026). Runs after requireMember (app.js),
// so a non-member gets 404 before this. Whole course, computed on request,
// aggregate counts only: never a count of distinct authors of posts, which with
// the names on public posts could tell who wrote an anonymous one (D-010).

// A post shown with a staff member's name: staff posts are always public
// (D-013). An anonymous post by someone who is staff now stays counted, so the
// count cannot point to them. $1 is the course.
const namedStaff = (alias) => `(${alias}.anonymity = 'public' AND EXISTS (
  SELECT 1 FROM course_members m WHERE m.course_id = $1 AND m.user_id = ${alias}.author_id AND m.role <> 'student'))`;

// Questions per folder, duplicates counted, every folder, most first.
const FOLDERS = `
  SELECT f.id, f.name, count(q.id)::int AS questions
  FROM folders f LEFT JOIN questions q ON q.folder_id = f.id AND q.course_id = f.course_id
  WHERE f.course_id = $1
  GROUP BY f.id ORDER BY questions DESC, f.name, f.id`;

// For each earlier question: when it stopped being unanswered (D-024), the first
// answer by staff (the role kept with it, D-016) or the first validation, on it
// or on one of its duplicates (D-019). The mean in minutes, rounded.
const ANSWER_TIME = `
  WITH firsts AS (
    SELECT q.created_at, (
      SELECT min(t) FROM answers a JOIN questions d ON d.id = a.question_id,
        LATERAL (VALUES (CASE WHEN a.author_role <> 'student' THEN a.created_at END), (a.validated_at)) v(t)
      WHERE d.id = q.id OR d.merged_into = q.id) AS answered_at
    FROM questions q WHERE q.course_id = $1 AND q.merged_into IS NULL)
  SELECT round(avg(extract(epoch FROM greatest(answered_at - created_at, interval '0')) / 60)
                     FILTER (WHERE answered_at IS NOT NULL))::int AS average_minutes,
         count(answered_at)::int AS answered, (count(*) - count(answered_at))::int AS waiting
  FROM firsts`;

const PARTICIPATION = `
  SELECT
    (SELECT count(*) FROM course_members WHERE course_id = $1 AND role = 'student')::int AS students,
    (SELECT count(DISTINCT user_id) FROM queue_entries WHERE course_id = $1)::int AS queue_students,
    (SELECT count(*) FROM questions q WHERE q.course_id = $1 AND NOT ${namedStaff('q')})::int AS questions,
    (SELECT count(*) FROM answers a JOIN questions q ON q.id = a.question_id
     WHERE q.course_id = $1 AND a.author_role = 'student')::int AS student_answers,
    (SELECT count(*) FROM comments c JOIN answers a ON a.id = c.answer_id JOIN questions q ON q.id = a.question_id
     WHERE q.course_id = $1 AND NOT ${namedStaff('c')})::int AS comments,
    (SELECT count(*) FROM question_votes v JOIN questions q ON q.id = v.question_id
       JOIN course_members m ON m.course_id = q.course_id AND m.user_id = v.user_id
     WHERE q.course_id = $1 AND m.role = 'student')::int AS votes`;

export function statsRouter(pool) {
  const router = Router();

  router.get('/api/courses/:courseId/stats', async (req, res, next) => {
    if (req.member.role !== 'professor') return res.status(403).json({ error: 'forbidden' });
    try {
      const [folders, time, part] = await Promise.all(
        [FOLDERS, ANSWER_TIME, PARTICIPATION].map((sql) => pool.query(sql, [req.course.id])),
      );
      const t = time.rows[0];
      const p = part.rows[0];
      res.json({
        answerTime: { averageMinutes: t.average_minutes, answered: t.answered, waiting: t.waiting },
        folders: folders.rows.map((f) => ({ id: f.id, name: f.name, questions: f.questions })),
        participation: {
          students: p.students, queueStudents: p.queue_students, questions: p.questions,
          studentAnswers: p.student_answers, comments: p.comments, votes: p.votes,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
