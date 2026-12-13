import { loadConfig } from './config.js';
import { createApp } from './app.js';

const config = loadConfig(process.env);
const { app, close, endStreams } = createApp(config);

const server = app.listen(config.port, () => {
  console.log(`Listening on port ${config.port}`);
});

// Render sends SIGTERM before it stops an instance.
process.on('SIGTERM', () => {
  server.close(() => close().finally(() => process.exit(0)));
  endStreams(); // open queue pages would keep server.close() waiting
});
