// Questions. The anonymity level says who may see the author (D-013); the
// server decides it in src/authorship.js. body is the markdown source (D-015).
export const up = (pgm) => {
  // Lets a question point to a folder of its own course only.
  pgm.addConstraint('folders', 'folders_id_course_id_key', { unique: ['id', 'course_id'] });

  pgm.createTable('questions', {
    id: 'id',
    course_id: { type: 'integer', notNull: true, references: 'courses' },
    folder_id: { type: 'integer', notNull: true },
    author_id: { type: 'integer', notNull: true, references: 'users' },
    anonymity: {
      type: 'text',
      notNull: true,
      check: "anonymity IN ('public', 'anonymous_to_classmates', 'anonymous_to_professor')",
    },
    title: { type: 'text', notNull: true, check: 'char_length(title) BETWEEN 1 AND 150' },
    body: { type: 'text', notNull: true, check: 'char_length(body) BETWEEN 1 AND 10000' },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });
  pgm.addConstraint('questions', 'questions_folder_of_same_course', {
    foreignKeys: { columns: ['folder_id', 'course_id'], references: 'folders(id, course_id)' },
  });
  pgm.createIndex('questions', ['course_id', { name: 'created_at', sort: 'DESC' }]);
};

export const down = (pgm) => {
  pgm.dropTable('questions');
  pgm.dropConstraint('folders', 'folders_id_course_id_key');
};
