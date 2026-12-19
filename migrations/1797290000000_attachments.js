// Attachments on questions (M-02, D-029): in Postgres, not on Render's disk (D-005),
// at most 3 per question, each at most 2 MB. No original name is kept: a file is
// atasament-<number>.<ext>, its type decided from its bytes at upload.
export const up = (pgm) => {
  pgm.createTable('attachments', {
    id: 'id',
    question_id: { type: 'integer', notNull: true, references: 'questions', onDelete: 'CASCADE' },
    number: { type: 'smallint', notNull: true, check: 'number BETWEEN 1 AND 3' },
    mime: {
      type: 'text', notNull: true, check: "mime IN ('image/png', 'image/jpeg', 'image/gif', 'image/webp', 'application/pdf')",
    },
    data: { type: 'bytea', notNull: true, check: 'octet_length(data) BETWEEN 1 AND 2097152' },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });
  pgm.addConstraint('attachments', 'attachments_question_number', { unique: ['question_id', 'number'] });
};

export const down = (pgm) => {
  pgm.dropTable('attachments');
};
