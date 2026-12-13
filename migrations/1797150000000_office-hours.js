// The office-hours queue (M-06, D-021). A session belongs to a course; an entry
// is one student's place in it. Entries are never deleted: those already
// called, gone or removed still count for the order (D-021), and the durations
// of the finished ones teach the estimated wait.
export const up = (pgm) => {
  pgm.createTable('oh_sessions', {
    id: 'id',
    course_id: { type: 'integer', notNull: true, references: 'courses' },
    mode: { type: 'text', notNull: true, check: "mode IN ('in_person', 'online')" },
    // The room, or the meeting link of an online session.
    place: { type: 'text', notNull: true, check: 'char_length(place) BETWEEN 1 AND 500' },
    priority_folder_id: { type: 'integer' },
    opened_by: { type: 'integer', notNull: true, references: 'users' },
    opened_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
    closed_at: { type: 'timestamptz' },
  }, {
    constraints: {
      unique: ['id', 'course_id'],
      foreignKeys: { columns: ['priority_folder_id', 'course_id'], references: 'folders(id, course_id)' },
    },
  });
  // One open session per course.
  pgm.createIndex('oh_sessions', 'course_id', { name: 'oh_sessions_one_open', unique: true, where: 'closed_at IS NULL' });

  pgm.createTable('queue_entries', {
    id: 'id',
    session_id: { type: 'integer', notNull: true },
    course_id: { type: 'integer', notNull: true },
    user_id: { type: 'integer', notNull: true, references: 'users' },
    folder_id: { type: 'integer', notNull: true },
    subject: { type: 'text', notNull: true, check: 'char_length(subject) BETWEEN 1 AND 150' },
    kind: { type: 'text', notNull: true, check: "kind IN ('short', 'long')" },
    status: { type: 'text', notNull: true, default: 'waiting', check: "status IN ('waiting', 'called', 'done', 'left', 'no_show')" },
    // clock_timestamp: students joining in the same transaction-time still get an order.
    joined_at: { type: 'timestamptz', notNull: true, default: pgm.func('clock_timestamp()') },
    called_at: { type: 'timestamptz' },
    finished_at: { type: 'timestamptz' },
  }, {
    constraints: {
      foreignKeys: [
        { columns: ['session_id', 'course_id'], references: 'oh_sessions(id, course_id)' },
        { columns: ['folder_id', 'course_id'], references: 'folders(id, course_id)' },
      ],
    },
  });
  // One place at a time for each student in a session.
  pgm.createIndex('queue_entries', ['session_id', 'user_id'], {
    name: 'queue_entries_one_active', unique: true, where: "status IN ('waiting', 'called')",
  });
};

export const down = (pgm) => {
  pgm.dropTable('queue_entries');
  pgm.dropTable('oh_sessions');
};
