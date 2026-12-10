// Users with a server-set role (D-006), the session store (connect-pg-simple's
// own schema) and failed login attempts for the rate limit.

export const up = (pgm) => {
  pgm.createTable('users', {
    id: 'id',
    email: { type: 'text', notNull: true, unique: true, check: 'email = lower(email)' },
    display_name: { type: 'text', notNull: true },
    password_hash: { type: 'text', notNull: true },
    role: {
      type: 'text',
      notNull: true,
      check: "role IN ('student', 'assistant', 'professor', 'admin')",
    },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });

  pgm.sql(`
    CREATE TABLE "session" (
      "sid" varchar NOT NULL COLLATE "default",
      "sess" json NOT NULL,
      "expire" timestamp(6) NOT NULL
    );
    ALTER TABLE "session" ADD CONSTRAINT "session_pkey" PRIMARY KEY ("sid") NOT DEFERRABLE INITIALLY IMMEDIATE;
    CREATE INDEX "IDX_session_expire" ON "session" ("expire");
  `);

  pgm.createTable('login_attempts', {
    id: 'id',
    email: { type: 'text', notNull: true },
    ip: { type: 'text', notNull: true },
    attempted_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });
  pgm.createIndex('login_attempts', ['email', 'ip', 'attempted_at']);
};

export const down = (pgm) => {
  pgm.dropTable('login_attempts');
  pgm.sql('DROP TABLE "session"');
  pgm.dropTable('users');
};
