# Contracts — web2-p43

<!-- graffino-agentic:begin v1 -->
> Promises across a boundary. **Provided:** this repo owns the contract; the text
> lives here only. **Consumed:** a link to the provider's entry plus the fields this
> repo relies on. **External:** what we rely on from a third-party service.
> Changing a provided contract is a PROPOSAL (AGENTS.md → The gate) and the plan
> lists the consumers' files too. Status: `approved` · `proposed` · `superseded-by`.
<!-- graffino-agentic:end -->

## Index
- C-001 · HTTP API of the app · provided

---

## Provided

### C-001 · HTTP API of the app
- **Status:** approved
- **Date:** 2026-12-10
- **Interface:** HTTP + JSON, same origin as the pages (D-002). Full text: [docs/API.md](../API.md). Routes: `GET /health`, `POST /api/auth/login`, `POST /api/auth/logout`, `POST /api/register`, `GET /api/me`, `GET /api/courses`, `GET /api/courses/:courseId`, `GET /api/courses/:courseId/questions` (with `folder`, `state` and `q`, D-025), `POST /api/courses/:courseId/questions`, `GET /api/courses/:courseId/questions/:questionId`, `GET` and `POST …/:questionId/answers`, `PUT` and `DELETE …/answers/:answerId/validation`, `GET /api/courses/:courseId/answer-counts`, `GET …/:questionId/comments`, `POST …/answers/:answerId/comments`, `PUT` and `DELETE …/:questionId/vote`, `GET /api/courses/:courseId/vote-counts`, `PUT …/:questionId`, `PUT …/answers/:answerId`, `PUT …/comments/:commentId`, `GET …/:questionId/source`, `GET …/answers/:answerId/source`, `POST /api/courses/:courseId/questions/similar`, `GET …/:questionId/duplicates`, `PUT` and `DELETE …/:questionId/merge`, `GET /api/courses/:courseId/unanswered` (staff only, D-024), `GET /api/courses/:courseId/stats` (the professor only, D-026), `GET /api/courses/:courseId/export` (the professor only, D-033), `GET /api/courses/:courseId/queue`, `GET …/queue/events` (SSE), `POST /api/courses/:courseId/sessions`, `DELETE …/sessions/:sessionId`, `PUT …/sessions/:sessionId/priority`, `POST …/sessions/:sessionId/entries`, `DELETE …/entries/mine`, `PUT …/entries/:entryId/kind`, `POST …/sessions/:sessionId/next`, `PUT …/entries/:entryId/done`, `PUT …/entries/:entryId/no-show`.
- **Promises:** session cookie `sid` HttpOnly + Secure + SameSite=Strict, 7 days, rolling, stored in Postgres; errors as `{"error":"<code>"}`; 401 without a session; 404 under `/api/courses/:courseId` for a non-member, the same as for a course that does not exist; login 401 has the same body for a wrong password and an unknown email; 429 after 10 failed logins per (email, IP) in 60 s; an account is created only from a valid invite (D-012); no answer gives away a hidden author, and none has an author's id or email (D-010, D-013); post bodies are trees of allowed elements, never HTML (D-015); only the professor validates an answer (403 for the others); one vote per member and question, never on one's own, and no answer says who voted; only the author edits a post or reads its markdown source, and an edit without a level keeps the level; only staff merge and separate questions, and a merged question keeps its own author, level, answers and votes (D-019); only staff open sessions and call students, a student sees only their own place in the queue, with an estimated wait made only from averages, and staff see names (D-021); the queue's live stream says only `changed`, after a change is committed (D-020); only staff see the unanswered questions, and the server says which are past the SLA (D-024); only the professor sees the statistics, and they are aggregate counts that never give away who wrote an anonymous post (D-026); only the professor exports the course, and the export holds only what the app shows the professor, never an author id or a hidden author (D-033); a quote copied in the page never has the author's name (D-032); search never looks in author names and gives results only as question summaries (D-025); the role is never read from a request; `/api/me` gives `user` or `admin`, `/api/courses` the role in each course (D-006).
- **Consumers:** the pages in `public/` (`public/js/login.js`, `join.js`, `home.js`, `course.js`, `ask.js`, `question.js`, `unanswered.js`, `stats.js`, the export link in `stats.html`); `scripts/smoke.sh`.
- **Evidence:** src/app.js, src/routes/, test/ (auth, register, roles, courses, questions, search, unanswered, stats, export, answers, comments, votes, edit, similar, merge, queue, queue-rule, queue-events, no-leak, rate-limit, health tests)
- **Source:** user · confidence high
- **Confirmed:** 2026-12-19

## Consumed
None.

## External

### Render · Free web service
- **Interface:** Render web service, Free instance type, deploy from GitHub
- **We rely on:** HTTPS URL (TLS ends at Render's load balancer, http redirected to https); 750 free instance hours per workspace per month; Node version from `.nvmrc`; the app on `PORT` (default 10000); `NODE_ENV=production` at runtime (also set explicitly, D-008); health check path `/health`
- **Known quirks:** spins down after 15 min without traffic, ~1 min cold start; ephemeral filesystem; no cron or workers on Free (D-003, D-004, D-005); no pre-deploy command on Free (migrate + seed run in the start command). Render's docs do not document `X-Forwarded-Proto` / `X-Forwarded-For`, which `trust proxy 1` and the Secure cookie rely on: `scripts/smoke.sh` checks the cookie after login.
- **Evidence:** https://render.com/docs/free; https://render.com/docs/web-services; https://render.com/docs/node-version; https://render.com/docs/environment-variables; https://render.com/docs/deploys; https://render.com/docs/health-checks

### Neon · Free Postgres
- **Interface:** PostgreSQL connection string (DATABASE_URL), Free plan
- **We rely on:** permanent database, 1 GB per project, 100 CU-hours per month
- **Known quirks:** scales to zero after 5 min idle; no scheduled backups, 6 h restore window (D-003); the pooled string (PgBouncer, transaction mode) has no session advisory locks, so we use the direct string (D-011); TLS required
- **Evidence:** https://neon.com/docs/introduction/plans; https://neon.com/docs/connect/connection-pooling; https://neon.com/docs/connect/connect-securely

### GitHub Actions · schedule event
- **Interface:** `on: schedule` workflow on the default branch
- **We rely on:** a periodic call to the server's digest route (D-004)
- **Known quirks:** runs may be delayed or dropped under load; disabled after 60 days without activity in a public repo
- **Evidence:** https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows

The email provider for digests and notifications is not chosen yet.
