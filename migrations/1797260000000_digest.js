// The digest (M-07 N2, D-004, D-028). One row per person, kind and period,
// written by the job whether or not there was anything new, so a period is
// never sent twice; its email is a row of email_outbox like any other (D-027).
export const up = (pgm) => {
  pgm.createTable('digest_log', {
    id: 'id',
    user_id: { type: 'integer', notNull: true, references: 'users', onDelete: 'CASCADE' },
    kind: { type: 'text', notNull: true, check: "kind IN ('daily', 'weekly')" },
    // [period_start, period_end): from the end of the last one, at most 7 days back.
    period_start: { type: 'timestamptz', notNull: true },
    period_end: { type: 'timestamptz', notNull: true },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  }, {
    constraints: { unique: ['user_id', 'kind', 'period_end'], check: 'period_start < period_end' },
  });

  pgm.dropConstraint('email_outbox', 'email_outbox_kind_check');
  pgm.alterColumn('email_outbox', 'answer_id', { notNull: false });
  pgm.addColumn('email_outbox', {
    digest_id: { type: 'integer', unique: true, references: 'digest_log', onDelete: 'CASCADE' },
  });
  pgm.addConstraint('email_outbox', 'email_outbox_kind_check', {
    check: "(kind = 'answer' AND answer_id IS NOT NULL AND digest_id IS NULL) OR (kind = 'digest' AND digest_id IS NOT NULL AND answer_id IS NULL)",
  });
};

export const down = (pgm) => {
  pgm.sql("DELETE FROM email_outbox WHERE kind = 'digest'");
  pgm.dropConstraint('email_outbox', 'email_outbox_kind_check');
  pgm.dropColumn('email_outbox', 'digest_id');
  pgm.alterColumn('email_outbox', 'answer_id', { notNull: true });
  pgm.addConstraint('email_outbox', 'email_outbox_kind_check', { check: "kind IN ('answer')" });
  pgm.dropTable('digest_log');
};
