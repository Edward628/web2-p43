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
  return {
    databaseUrl: DATABASE_URL,
    sessionSecret: SESSION_SECRET,
    port: Number(env.PORT) || 3000,
  };
}
