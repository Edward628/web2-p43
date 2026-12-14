// When a question is unanswered (D-024): no answer written by staff (the role
// its author had when writing it, D-016) and no validated answer, on it or on
// one of its duplicates (D-019). An SQL condition on the question named alias.
export const unanswered = (alias) => `NOT EXISTS (
  SELECT 1 FROM answers a JOIN questions d ON d.id = a.question_id
  WHERE (d.id = ${alias}.id OR d.merged_into = ${alias}.id) AND (a.author_role <> 'student' OR a.validated_at IS NOT NULL))`;

// With a validated answer, on it or on one of its duplicates.
export const validated = (alias) => `EXISTS (
  SELECT 1 FROM answers a JOIN questions d ON d.id = a.question_id
  WHERE (d.id = ${alias}.id OR d.merged_into = ${alias}.id) AND a.validated_at IS NOT NULL)`;
