// Email (M-07, D-027, D-028). Each user's settings (apart from users, which
// holds who they are), and the outbox: an email
// is a row here first, written with what caused it, and sent afterwards.
export const up = (pgm) => {
  // No row: the defaults (answer emails on, digest off).
  pgm.createTable('notification_settings', {
    user_id: { type: 'integer', primaryKey: true, references: 'users', onDelete: 'CASCADE' },
    notify_answers: { type: 'boolean', notNull: true, default: true },
    digest: { type: 'text', notNull: true, default: 'off', check: "digest IN ('off', 'daily', 'weekly')" },
  });
  pgm.createTable('email_outbox', {
    id: 'id',
    kind: { type: 'text', notNull: true, check: "kind IN ('answer')" },
    user_id: { type: 'integer', notNull: true, references: 'users', onDelete: 'CASCADE' },
    answer_id: { type: 'integer', notNull: true, references: 'answers', onDelete: 'CASCADE' },
    // skipped: a reserved test domain, never sent to.
    status: { type: 'text', notNull: true, default: 'pending', check: "status IN ('pending', 'sent', 'skipped')" },
    attempts: { type: 'integer', notNull: true, default: 0 },
    last_error: { type: 'text' },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
    sent_at: { type: 'timestamptz' },
  }, {
    constraints: { unique: ['answer_id', 'user_id'] },
  });
  pgm.createIndex('email_outbox', 'user_id', { name: 'email_outbox_pending', where: "status = 'pending'" });
};

export const down = (pgm) => {
  pgm.dropTable('email_outbox');
  pgm.dropTable('notification_settings');
};
