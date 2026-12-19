// Builds the Express app. A factory, so tests can start several instances
// (e.g. to prove a session survives a restart) against the same database.
import { fileURLToPath } from 'node:url';
import express from 'express';
import session from 'express-session';
import connectPgSimple from 'connect-pg-simple';
import helmet from 'helmet';
import { createPool } from './db.js';
import { loadUser } from './auth/require-role.js';
import { requireMember } from './auth/require-member.js';
import { healthRouter } from './routes/health.js';
import { authRouter, SESSION_COOKIE, SESSION_COOKIE_OPTIONS } from './routes/auth.js';
import { registerRouter } from './routes/register.js';
import { coursesRouter } from './routes/courses.js';
import { questionsRouter } from './routes/questions.js';
import { answersRouter } from './routes/answers.js';
import { commentsRouter } from './routes/comments.js';
import { votesRouter } from './routes/votes.js';
import { followsRouter } from './routes/follows.js';
import { attachmentsRouter } from './routes/attachments.js';
import { announcementsRouter } from './routes/announcements.js';
import { similarRouter } from './routes/similar.js';
import { mergeRouter } from './routes/merge.js';
import { queueRouter } from './routes/queue.js';
import { statsRouter } from './routes/stats.js';
import { exportRouter } from './routes/export.js';
import { unansweredRouter } from './routes/unanswered.js';
import { createHub } from './live.js';
import { createMailer, transportFor } from './mail.js';
import { notificationsRouter } from './routes/notifications.js';
import { jobsRouter } from './routes/jobs.js';

const PgStore = connectPgSimple(session);

// deps.transport: the mail transport; by default the one the config names (D-027).
export function createApp(config, deps = {}) {
  const pool = createPool(config.databaseUrl);
  const store = new PgStore({ pool, tableName: 'session', createTableIfMissing: false });

  const app = express();
  const hub = createHub(); // the live streams of the queue (D-020)
  const mailer = createMailer(pool, { ...config.mail, transport: deps.transport ?? transportFor(config.mail) });
  // Render terminates TLS in one proxy hop: trust its X-Forwarded-Proto / -For.
  app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          // helmet's default allows inline styles; we allow no inline scripts or styles.
          styleSrc: ["'self'"],
        },
      },
    }),
  );

  app.use(healthRouter(pool));
  app.use(express.static(fileURLToPath(new URL('../public', import.meta.url))));
  app.use(express.json());
  app.use(
    session({
      name: SESSION_COOKIE,
      secret: config.sessionSecret,
      store,
      resave: false,
      saveUninitialized: false,
      rolling: true,
      // 'auto': Secure on https, plain on local http (D-008, local dev only).
      cookie: config.insecureCookie ? { ...SESSION_COOKIE_OPTIONS, secure: 'auto' } : SESSION_COOKIE_OPTIONS,
    }),
  );
  app.use(loadUser(pool));
  app.use(authRouter(pool));
  app.use(registerRouter(pool));
  app.use(notificationsRouter(pool));
  app.use(jobsRouter(pool, mailer, config.digestJobSecret));
  app.use('/api/courses/:courseId', requireMember(pool));
  app.use(coursesRouter(pool));
  app.use(questionsRouter(pool));
  app.use(answersRouter(pool, mailer));
  app.use(commentsRouter(pool));
  app.use(votesRouter(pool));
  app.use(followsRouter(pool));
  app.use(attachmentsRouter(pool)); // its upload route reads the raw file (D-029)
  app.use(announcementsRouter(pool));
  app.use(similarRouter(pool));
  app.use(mergeRouter(pool));
  app.use(queueRouter(pool, hub));
  app.use(unansweredRouter(pool));
  app.use(statsRouter(pool));
  app.use(exportRouter(pool));

  // eslint-disable-next-line no-unused-vars -- Express needs four arguments to see an error handler
  app.use((err, req, res, next) => {
    // A client error (e.g. malformed JSON) keeps its status; anything else is a 500.
    if (err.status >= 400 && err.status < 500) return res.status(err.status).json({ error: 'bad_request' });
    console.error(err);
    res.status(500).json({ error: 'server_error' });
  });

  async function close() {
    await mailer.idle();
    await store.close();
    await pool.end();
  }

  return { app, close, endStreams: hub.endAll, mailReady: mailer.ready, mailIdle: mailer.idle };
}
