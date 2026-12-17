// Announcements (M-01, D-031): staff posts to the whole course, always named,
// in markdown like the other posts (D-015). Like questions, they stay with
// their course and author.
export const up = (pgm) => {
  pgm.createTable('announcements', {
    id: 'id',
    course_id: { type: 'integer', notNull: true, references: 'courses' },
    author_id: { type: 'integer', notNull: true, references: 'users' },
    author_role: { type: 'text', notNull: true, check: "author_role IN ('assistant', 'professor')" },
    body: { type: 'text', notNull: true, check: 'char_length(body) BETWEEN 1 AND 10000' },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
    edited_at: { type: 'timestamptz' },
  });
  pgm.createIndex('announcements', ['course_id', 'created_at']);
};

export const down = (pgm) => {
  pgm.dropTable('announcements');
};
