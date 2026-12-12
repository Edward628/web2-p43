// Courses with members and folders. The role in a course lives in
// course_members (D-006). Test data is marked is_test (D-014).
// Only adds to the schema: live holds real data.

const OLD_ROLES = "role IN ('student', 'assistant', 'professor', 'admin')";

export const up = (pgm) => {
  // Before this migration no one could register: every account that exists is
  // one of the seeded test accounts.
  pgm.addColumn('users', { is_test: { type: 'boolean', notNull: true, default: false } });
  pgm.sql('UPDATE users SET is_test = true');

  // New accounts are 'user' or 'admin'. The old values stay valid, so the
  // previous version of the app and its seed still work after a rollback.
  pgm.dropConstraint('users', 'users_role_check');
  pgm.addConstraint('users', 'users_role_check', {
    check: "role IN ('user', 'admin', 'student', 'assistant', 'professor')",
  });

  pgm.createTable('courses', {
    id: 'id',
    name: { type: 'text', notNull: true },
    is_test: { type: 'boolean', notNull: true, default: false },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });
  // At most one test course: the seed finds it by this mark.
  pgm.createIndex('courses', 'is_test', { name: 'courses_one_test_course', unique: true, where: 'is_test' });

  // No ON DELETE CASCADE: deleting a course or a user never silently takes
  // other people's data with it.
  pgm.createTable('course_members', {
    course_id: { type: 'integer', notNull: true, references: 'courses' },
    user_id: { type: 'integer', notNull: true, references: 'users' },
    role: { type: 'text', notNull: true, check: "role IN ('student', 'assistant', 'professor')" },
    joined_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  }, { constraints: { primaryKey: ['course_id', 'user_id'] } });
  pgm.createIndex('course_members', 'user_id');

  pgm.createTable('folders', {
    id: 'id',
    course_id: { type: 'integer', notNull: true, references: 'courses' },
    name: { type: 'text', notNull: true },
    position: { type: 'integer', notNull: true },
  }, { constraints: { unique: ['course_id', 'name'] } });
};

export const down = (pgm) => {
  pgm.dropTable('folders');
  pgm.dropTable('course_members');
  pgm.dropTable('courses');
  pgm.dropConstraint('users', 'users_role_check');
  pgm.sql("UPDATE users SET role = 'student' WHERE role = 'user'");
  pgm.addConstraint('users', 'users_role_check', { check: OLD_ROLES });
  pgm.dropColumn('users', 'is_test');
};
