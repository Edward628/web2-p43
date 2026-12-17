// Following a question (M-02, D-030): who follows is never shown to anyone; a
// follower gets the answer emails like the question's author (D-028).
export const up = (pgm) => {
  pgm.createTable('question_follows', {
    question_id: { type: 'integer', notNull: true, primaryKey: true, references: 'questions', onDelete: 'CASCADE' },
    user_id: { type: 'integer', notNull: true, primaryKey: true, references: 'users', onDelete: 'CASCADE' },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });
};

export const down = (pgm) => {
  pgm.dropTable('question_follows');
};
