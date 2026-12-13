// A duplicate points to the earlier question it was merged into (D-019). Nothing
// else changes, so separating them is setting the link back to null.
export const up = (pgm) => {
  // Lets a question point to a question of its own course only.
  pgm.addConstraint('questions', 'questions_id_course_id_key', { unique: ['id', 'course_id'] });
  pgm.addColumn('questions', { merged_into: { type: 'integer' } });
  pgm.addConstraint('questions', 'questions_merged_into_same_course', {
    foreignKeys: { columns: ['merged_into', 'course_id'], references: 'questions(id, course_id)' },
  });
  // Only into an earlier one, so links never go round in a circle.
  pgm.addConstraint('questions', 'questions_merged_into_earlier', { check: 'merged_into < id' });
};

export const down = (pgm) => {
  pgm.dropColumn('questions', 'merged_into');
  pgm.dropConstraint('questions', 'questions_id_course_id_key');
};
