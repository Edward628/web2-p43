// Answers. author_role is the role the author had when writing: it decides
// where the answer is shown, and must not change when the role does, or an old
// anonymous answer would point at the person who changed roles (D-010).
// validated_at: when the professor marked it as correct; null = not validated.
export const up = (pgm) => {
  pgm.createTable('answers', {
    id: 'id',
    question_id: { type: 'integer', notNull: true, references: 'questions' },
    author_id: { type: 'integer', notNull: true, references: 'users' },
    author_role: { type: 'text', notNull: true, check: "author_role IN ('student', 'assistant', 'professor')" },
    anonymity: {
      type: 'text',
      notNull: true,
      check: "anonymity IN ('public', 'anonymous_to_classmates', 'anonymous_to_professor')",
    },
    body: { type: 'text', notNull: true, check: 'char_length(body) BETWEEN 1 AND 10000' },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
    validated_at: { type: 'timestamptz' },
  });
  // Staff posts always have a name (D-013).
  pgm.addConstraint('answers', 'answers_staff_not_anonymous', {
    check: "author_role = 'student' OR anonymity = 'public'",
  });
  pgm.createIndex('answers', 'question_id');
};

export const down = (pgm) => {
  pgm.dropTable('answers');
};
