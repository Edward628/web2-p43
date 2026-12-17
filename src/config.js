// Reads configuration from the environment. A missing required variable stops
// the process at startup; there are no default secrets.

export function requireEnv(env, names) {
  const missing = names.filter((name) => !env[name]);
  if (missing.length) {
    throw new Error(`Missing required environment variable(s): ${missing.join(', ')}`);
  }
  return Object.fromEntries(names.map((name) => [name, env[name]]));
}

export function loadConfig(env = process.env) {
  const { DATABASE_URL, SESSION_SECRET } = requireEnv(env, ['DATABASE_URL', 'SESSION_SECRET']);
  // D-008: a local browser on plain http needs a non-Secure cookie. Never in production.
  const insecureCookie = Boolean(env.DEV_INSECURE_COOKIE);
  if (insecureCookie && env.NODE_ENV === 'production') {
    throw new Error('DEV_INSECURE_COOKIE must not be set when NODE_ENV=production');
  }
  return {
    databaseUrl: DATABASE_URL,
    sessionSecret: SESSION_SECRET,
    port: Number(env.PORT) || 3000,
    insecureCookie,
    // D-004: the digest job's route answers only with this secret; off without it.
    digestJobSecret: env.DIGEST_JOB_SECRET || null,
    // D-027: optional; without them the emails wait in the outbox.
    mail: {
      from: env.EMAIL_FROM || null,
      appUrl: env.APP_URL ? env.APP_URL.replace(/\/+$/, '') : null,
      brevoApiKey: env.BREVO_API_KEY || null,
      mailpitUrl: env.MAILPIT_URL || null,
    },
  };
}
