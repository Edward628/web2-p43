import { loadConfig } from './config.js';
import { createApp } from './app.js';

const config = loadConfig(process.env);
const { app, close, endStreams, mailReady } = createApp(config);
// D-027: email never blocks startup; the emails wait in the outbox until it is set.
if (!mailReady) console.warn('Mail is off: EMAIL_FROM, APP_URL and BREVO_API_KEY (or MAILPIT_URL) are not all set; messages wait in the outbox.');

const server = app.listen(config.port, () => {
  console.log(`Listening on port ${config.port}`);
});

// Render sends SIGTERM before it stops an instance.
process.on('SIGTERM', () => {
  server.close(() => close().finally(() => process.exit(0)));
  endStreams(); // open queue pages would keep server.close() waiting
});
