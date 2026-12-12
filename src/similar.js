// Finds questions that ask about the same thing, by their titles (D-018).

// How alike two titles must be, from 0 to 1. The default of pg_trgm, until it is
// calibrated on the pilot's questions (Q-005).
export const SIMILARITY_THRESHOLD = 0.3;
const MAX_SIMILAR = 3;

// The most similar questions of the course, the best one first: { id, title }.
export async function findSimilar(pool, courseId, title) {
  const { rows } = await pool.query(
    `SELECT id, title FROM (
       SELECT id, title, similarity(lower(unaccent(title)), lower(unaccent($2))) AS score
       FROM questions WHERE course_id = $1
     ) scored
     WHERE score >= $3::real ORDER BY score DESC, id LIMIT $4`,
    [courseId, title, SIMILARITY_THRESHOLD, MAX_SIMILAR],
  );
  return rows;
}
