// Comments on answers (plain text) and "Și eu vreau să știu" votes on
// questions. A vote is one row per member and question; who voted is never
// shown to anyone.
export const up = (pgm) => {
  pgm.createTable('comments', {
    id: 'id',
    answer_id: { type: 'integer', notNull: true, references: 'answers' },
    author_id: { type: 'integer', notNull: true, references: 'users' },
    anonymity: {
      type: 'text',
      notNull: true,
      check: "anonymity IN ('public', 'anonymous_to_classmates', 'anonymous_to_professor')",
    },
    body: { type: 'text', notNull: true, check: 'char_length(body) BETWEEN 1 AND 1000' },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });
  pgm.createIndex('comments', 'answer_id');

  pgm.createTable('question_votes', {
    question_id: { type: 'integer', primaryKey: true, references: 'questions' },
    user_id: { type: 'integer', primaryKey: true, references: 'users' },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });
};

export const down = (pgm) => {
  pgm.dropTable('question_votes');
  pgm.dropTable('comments');
};
