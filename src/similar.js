// Finds questions that ask about the same thing, by their titles (D-018).

// How alike two titles must be, from 0 to 1. The default of pg_trgm, until it is
// calibrated on the pilot's questions (Q-005).
export const SIMILARITY_THRESHOLD = 0.3;
const MAX_SIMILAR = 3;

// The most similar questions of the course, the best one first: { id, title }.
// When a duplicate is similar, its earlier question is given instead (D-019).
// before: only questions earlier than this one; null for all.
export async function findSimilar(pool, courseId, title, before = null) {
  const { rows } = await pool.query(
    `SELECT shown.id, shown.title FROM (
       SELECT coalesce(merged_into, id) AS id, similarity(lower(unaccent(title)), lower(unaccent($2))) AS score
       FROM questions WHERE course_id = $1
     ) scored JOIN questions shown ON shown.id = scored.id
     WHERE score >= $3::real AND ($5::integer IS NULL OR shown.id < $5)
     GROUP BY shown.id ORDER BY max(score) DESC, shown.id LIMIT $4`,
    [courseId, title, SIMILARITY_THRESHOLD, MAX_SIMILAR, before],
  );
  return rows;
}
