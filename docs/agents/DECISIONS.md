# Decisions — web2-p43

<!-- graffino-agentic:begin v1 -->
> Constraints the code must obey. Status: `approved` (obey) · `proposed` (do not
> build on it) · `superseded-by <ID>` (kept to explain old code).
> Adding or changing an entry needs the user's OK (AGENTS.md → The gate).
<!-- graffino-agentic:end -->

## Index
- D-001 · Stack: Node + Express + PostgreSQL
- D-002 · UI is plain HTML + JS, served by the same server
- D-003 · Web server on Render Free, database on Neon Free
- D-004 · The digest is triggered by a scheduled GitHub Actions workflow
- D-005 · Attachments are stored in Postgres, with a size limit
- D-006 · Until courses exist, the role is stored on the user
- D-007 · UI copy is in Romanian; login by email and password
- D-008 · Local dev may use a non-Secure session cookie, never in production
- D-009 · Pilot course: Ingineria sistemelor de programare, office hours Wed and Thu 9–13
- D-010 · An anonymous post never reveals its author to the roles it is hidden from
- D-011 · DATABASE_URL on Render is Neon's direct connection string, with sslmode=verify-full

---

## D-001 · Stack: Node + Express + PostgreSQL
- **Status:** approved
- **Date:** 2026-12-10
- **Rule:** The backend is Node with Express; all app data lives in PostgreSQL.
- **Why:** The user built P1 on Node + PostgreSQL + SSE and can explain it at the defense. The project sheet needs real time (SSE or WebSocket) and a relational database.
- **Rejected:** Fastify (no experience from P1); another language (no experience from P1).
- **Evidence:** no code yet; project sheet "Cerințe tehnice specifice" in README.md
- **Source:** user · confidence high
- **Confirmed:** 2026-12-10

## D-002 · UI is plain HTML + JS, served by the same server
- **Status:** approved
- **Date:** 2026-12-10
- **Rule:** Pages are static HTML with plain JavaScript and CSS, served by the Express app. No front-end framework and no separate front-end build.
- **Why:** One app to build, test and deploy; the same model the user used in P1.
- **Rejected:** React / Vue / Svelte (a second app to build and deploy); server-side templates (not chosen by the user).
- **Evidence:** no code yet
- **Source:** user · confidence high
- **Confirmed:** 2026-12-10

## D-003 · Web server on Render Free, database on Neon Free
- **Status:** approved
- **Date:** 2026-12-10
- **Rule:** The web service runs on Render's Free plan; PostgreSQL runs on Neon's Free plan. Nothing that must persist is written to the Render filesystem.
- **Why:** Render Free Postgres expires 30 days after creation, before the defenses on 2026-01-14 / 2026-01-21; Neon Free is permanent and costs nothing. Render Free has an ephemeral filesystem.
- **Rejected:** Render Free Postgres (expires, then deleted); a VPS (cost).
- **Evidence:** https://render.com/docs/free (Free Postgres expiry, ephemeral filesystem, spin-down after 15 min, ~1 min cold start); https://neon.com/docs/introduction/plans (Free: 1 GB/project, 100 CU-hours/month, no pause for inactivity, no scheduled backups, 6 h restore window)
- **Source:** user · confidence high
- **Confirmed:** 2026-12-11
- **Owner note:** Open the live URL before the defense (cold start). Export the database by hand before delivery (no scheduled backups on Neon Free).

## D-004 · The digest is triggered by a scheduled GitHub Actions workflow
- **Status:** approved
- **Date:** 2026-12-10
- **Rule:** A scheduled workflow on `main` calls a protected server route with a secret; the digest logic runs on the server. A digest run is idempotent per period, so a delayed or repeated trigger never sends twice. The schedule avoids the start of the hour.
- **Why:** Render Free has no Cron Jobs or Background Workers (cron costs at least $1/month). An in-process scheduler does not run while the free service sleeps. The project sheet requires the digest to come from a job, grouped and without duplicates.
- **Rejected:** Render Cron Job (cost); a scheduler inside the web process (the service sleeps).
- **Evidence:** https://render.com/docs/free; https://render.com/docs/cronjobs; https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows (schedule: min. every 5 min, may be delayed or dropped under load, default branch only, disabled after 60 days without activity in public repos)
- **Source:** user · confidence high
- **Confirmed:** 2026-12-10
- **Owner note:** Ask at the lab whether an external trigger counts as "the job runs on the server" (Lab 2 · A, rule 6).

## D-005 · Attachments are stored in Postgres, with a size limit
- **Status:** approved
- **Date:** 2026-12-10
- **Rule:** Uploaded attachments are stored in the database, never on the Render filesystem, and the server rejects files above a size limit.
- **Why:** The Render Free filesystem is lost on every redeploy, restart or spin-down.
- **Rejected:** local disk (ephemeral); S3 (one more service to set up).
- **Evidence:** https://render.com/docs/free (ephemeral filesystem; free services cannot attach a persistent disk)
- **Source:** user · confidence high
- **Confirmed:** 2026-12-10
- **Owner note:** The exact size limit is open (Q-009); Neon Free has 1 GB per project.

## D-006 · Until courses exist, the role is stored on the user
- **Status:** approved
- **Date:** 2026-12-10
- **Rule:** `users.role` ∈ {student, assistant, professor, admin}, set only by the server (seed or admin), never read from a request body. Once courses exist, `course_members.role` replaces it for student, assistant and professor; `users.role` keeps only the admin distinction.
- **Why:** Login with 4 roles is required for Lab 2 · A; courses are out of scope for the deploy skeleton. CONTEXT.md defines student / assistant / professor as course roles.
- **Evidence:** migrations/1796916710518_init.js (CHECK on users.role); src/auth/require-role.js; test/auth.test.js (role in the login body ignored); test/roles.test.js
- **Source:** user · confidence high
- **Confirmed:** 2026-12-10

## D-007 · UI copy is in Romanian; login by email and password
- **Status:** approved
- **Date:** 2026-12-10
- **Rule:** UI copy is in Romanian, using the bracketed terms in CONTEXT.md. Users log in with email and password.
- **Why:** The user's answer in the deploy skeleton plan (2026-12-10). CONTEXT.md already gives the Romanian term for each concept.
- **Evidence:** src/routes/auth.js (POST /api/auth/login takes email + password); docs/API.md
- **Source:** user · confidence high
- **Confirmed:** 2026-12-10

## D-008 · Local dev may use a non-Secure session cookie, never in production
- **Status:** approved
- **Date:** 2026-12-10
- **Rule:** The session cookie is always HttpOnly + Secure + SameSite=Strict, except when `DEV_INSECURE_COOKIE` is set: then `secure` is `'auto'` (Secure on https, plain on local http). If `DEV_INSECURE_COOKIE` is set together with `NODE_ENV=production`, the app refuses to start.
- **Why:** express-session sends no Secure cookie over plain http, so a local browser on `npm run dev` could not stay logged in (Q-012). The user chose option (b) with a production guard.
- **Rejected:** a local HTTPS proxy in front of the dev server (option a: one more local setup step).
- **Evidence:** src/config.js; src/app.js; test/local-dev-cookie.test.js
- **Source:** user · confidence high
- **Confirmed:** 2026-12-11

## D-009 · Pilot course: Ingineria sistemelor de programare, office hours Wed and Thu 9–13
- **Status:** approved
- **Date:** 2026-12-11
- **Rule:** The pilot runs on the course Ingineria sistemelor de programare (professor Alex Dorobantiu, ULBS). Office hours for the queue are on Wednesday and Thursday, 9:00–13:00, both in person and online. The platform sends staff nothing they did not ask for, and every statistic shown outside the platform is anonymized.
- **Why:** The professor agreed to the pilot with two conditions: „Sa nu deranjeze si sa fie rezultatele anonimizate” (INTERVIEW.md, professor 1). Office hours: „Si fizic si online,miercuri si joi de la 9:00-13:00” (professor 9). Demo before 10 January agreed (professor 14).
- **Evidence:** INTERVIEW.md, professor interview of 2026-12-11, answers 1, 9, 14
- **Source:** professor interview, approved by the user · confidence high
- **Confirmed:** 2026-12-11
- **Owner note:** "Să nu deranjeze" is read as: no unsolicited notifications or emails to staff. Ask the professor before announcing the pilot on Classroom.

## D-010 · An anonymous post never reveals its author to the roles it is hidden from
- **Status:** approved
- **Date:** 2026-12-11
- **Rule:** When a post is anonymous to staff, no role (assistant, professor or admin) can obtain its author through any path: API responses, SSE events, the digest, statistics, exports or error messages. The server enforces this; the UI only reflects it. There is no "reveal in case of abuse" exception.
- **Why:** The professor: „Daca e anonym ramane anonym” (INTERVIEW.md, professor 10). Students want to stay anonymous to the professor: S.M. 6 („Prefer sa raman anonim fata de un profesor”), P.F. 6 (anonymous to colleagues and professors), A.P. 6 („Toti pentru ca pare mai sigur”). The project sheet requires anonymity enforced on the server on every path.
- **Rejected:** letting the professor or the admin reveal the author on abuse (the professor did not want it).
- **Evidence:** INTERVIEW.md, professor 10; S.M. 6; P.F. 6; A.P. 6
- **Source:** professor and colleague interviews, approved by the user · confidence high
- **Confirmed:** 2026-12-11

## D-011 · DATABASE_URL on Render is Neon's direct connection string, with sslmode=verify-full
- **Status:** approved
- **Date:** 2026-12-11
- **Rule:** The `DATABASE_URL` set on Render is Neon's direct (non-pooled, no `-pooler` in the host) connection string, with `sslmode=verify-full` and without `channel_binding`. Migrations, the seed and the app all use it. Every connection (app, seed, migrations) to a database that is not on this machine (host other than localhost / 127.0.0.1 / ::1), and every connection when `NODE_ENV=production`, uses TLS with certificate verification even when the URL has no `sslmode`; for such a database a URL with `sslmode=disable` or `no-verify` stops the process. `npm run migrate` prints one line saying whether TLS is on.
- **Why:** Neon's pooler is PgBouncer in transaction mode, which does not support session-level advisory locks, and Neon recommends a direct connection for schema migrations; `npm run migrate` (node-pg-migrate) takes an advisory lock. Neon recommends `verify-full`, and `pg` already treats `require` as `verify-full` with a warning. The first Render deploy (2026-12-11) failed with Neon's "connection is insecure": the `?sslmode=...` part was lost while the string was copied, and pg then connects without TLS. Forcing TLS in code makes the deploy independent of that copy step. The second deploy failed the same way because the first fix depended on `NODE_ENV` being exactly `production` on Render; the rule now depends on the database host, which is never local on Render.
- **Rejected:** the pooled string (migrations take a session lock); a second URL just for migrations (one more variable, not needed at this scale); relying only on `sslmode` in the URL (one copy mistake breaks the deploy).
- **Evidence:** https://neon.com/docs/connect/connection-pooling; https://neon.com/docs/connect/connect-securely; docs/DEPLOY.md; src/db.js (`connectionOptions`); scripts/migrate.js; test/db-tls.test.js
- **Source:** user, from the Part 3 plan; the TLS rule added after the first deploy failed · confidence high
