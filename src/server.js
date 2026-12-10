import { loadConfig } from './config.js';
import { createApp } from './app.js';

const config = loadConfig(process.env);
const { app, close } = createApp(config);

const server = app.listen(config.port, () => {
  console.log(`Listening on port ${config.port}`);
});

// Render sends SIGTERM before it stops an instance.
process.on('SIGTERM', () => {
  server.close(() => close().finally(() => process.exit(0)));
});
