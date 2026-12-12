// Invite links: an account is created only from one (D-012). Only the SHA-256
// of the token is stored, so a copy of the database contains no usable link.
export const up = (pgm) => {
  pgm.createTable('course_invites', {
    id: 'id',
    course_id: { type: 'integer', notNull: true, references: 'courses' },
    role: { type: 'text', notNull: true, check: "role IN ('student', 'assistant', 'professor')" },
    token_hash: { type: 'text', notNull: true, unique: true },
    max_uses: { type: 'integer', notNull: true },
    uses: { type: 'integer', notNull: true, default: 0 },
    expires_at: { type: 'timestamptz', notNull: true },
    revoked_at: { type: 'timestamptz' },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });
  pgm.addConstraint('course_invites', 'course_invites_uses_check', {
    check: 'max_uses > 0 AND uses BETWEEN 0 AND max_uses',
  });
  pgm.addConstraint('course_invites', 'course_invites_staff_single_use', {
    check: "role = 'student' OR max_uses = 1",
  });
};

export const down = (pgm) => {
  pgm.dropTable('course_invites');
};
