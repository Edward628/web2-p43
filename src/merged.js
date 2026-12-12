// What merged questions share (D-019). A duplicate has merged_into = the earlier
// question; there is never a chain, so coalesce(merged_into, id) is the question
// that is shown in the list.

// For the questions of a course that have answers, the duplicates' included.
export async function countAnswers(pool, courseId) {
  const { rows } = await pool.query(
    `SELECT coalesce(q.merged_into, q.id) AS "questionId", count(*)::int AS count,
            bool_or(a.validated_at IS NOT NULL) AS validated
     FROM answers a JOIN questions q ON q.id = a.question_id
     WHERE q.course_id = $1
     GROUP BY 1 ORDER BY 1`,
    [courseId],
  );
  return rows;
}

// For the questions of a course that have votes: how many people, and whether
// the viewer is one. An earlier question counts its duplicates' votes too, each
// voter once, but not its own author's: nobody votes on their own question. A
// duplicate has only its own votes.
export async function countVotes(pool, courseId, viewerId) {
  const { rows } = await pool.query(
    `SELECT shown.id AS "questionId", count(*)::int AS count, bool_or(v.user_id = $2) AS mine
     FROM (
       SELECT coalesce(q.merged_into, q.id) AS id, v.user_id
       FROM question_votes v JOIN questions q ON q.id = v.question_id WHERE q.course_id = $1
       UNION
       SELECT q.id, v.user_id
       FROM question_votes v JOIN questions q ON q.id = v.question_id WHERE q.course_id = $1
     ) v JOIN questions shown ON shown.id = v.id
     WHERE v.user_id <> shown.author_id
     GROUP BY shown.id ORDER BY shown.id`,
    [courseId, viewerId],
  );
  return rows;
}
