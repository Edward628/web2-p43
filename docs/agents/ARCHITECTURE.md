# Architecture — web2-p43

<!-- graffino-agentic:begin v1 -->
> How this repo is built, generated from the code at backfill and kept current by
> whoever changes the structure. The code wins: when this page is wrong, fix it.
<!-- graffino-agentic:end -->

## Overview
One Node 24 + Express 5 app (D-001) serves the JSON API (C-001, docs/API.md) and the
static pages in `public/` (D-002) on Render Free; all data lives in Postgres (Neon
Free in production, D-003). Today the app has the deploy skeleton: health check,
login by email + password, sessions, sign-up from an invite link, courses with members
and folders, a login rate limit, and the login, join and home pages. Planned: a
scheduled GitHub Actions workflow triggers the digest route (D-004); attachments in
Postgres (D-005).

```text
browser ──HTTPS──▶ Render proxy ──▶ Express app (src/app.js) ──▶ Postgres (Neon Free)
                                          ▲
GitHub Actions schedule ──────────────────┘ (digest route, planned)
```

## Parts
| Part | Path | Responsibility | Talks to |
|---|---|---|---|
| Entry point | src/server.js | Loads config, starts the app, closes on SIGTERM | src/config.js, src/app.js |
| Config | src/config.js | Reads env vars; throws naming any missing required one | process.env |
| App factory | src/app.js | helmet, static files, JSON body, sessions, routes, error handler | everything below |
| Database pool | src/db.js | One `pg` pool per app, 5 s connection timeout | Postgres |
| Auth | src/auth/ | argon2id hashing, login rate limit, loading the user, and the one membership check for every path under `/api/courses/:courseId` (`require-member.js`) | Postgres |
| Routes | src/routes/ | `/health`, `/api/auth/*`, `/api/register`, `/api/me`, `/api/courses`, `/api/courses/:courseId` | src/auth/, Postgres |
| Pages | public/ | Login (`/login.html`), join (`/join.html#<token>`) and home (`/`); one module script per page, `textContent` only, no inline code (CSP) | C-001 over fetch |
| Migrations | migrations/ | Versioned schema (node-pg-migrate), run before every start | Postgres |
| Seed | scripts/seed-test-accounts.js | Idempotent upsert of one test account per role from env vars, and the test course; writes only `is_test` rows (D-014) | Postgres |
| Owner's script | scripts/course-admin.js | Creates the pilot course, its folders and invite links; revokes links; resets a password (D-012) | Postgres |
| Smoke test | scripts/smoke.sh | `<url>`: health, 401 without session, login + `/api/me` role per test account | a running app |
| Screenshots | scripts/screenshot.js | Starts the app, stubs the API in Chromium (Playwright), shoots each state | the app |
| Tests | test/ | node:test + fetch against the app on a real Postgres | the app, Postgres |

## Data flow
Login: `POST /api/auth/login` → rate-limit check on `login_attempts` (email, IP) →
user lookup by lower-cased email → argon2 verify → on failure a row in
`login_attempts`, on success a new session (row in `session`) and the `sid` cookie.
Sign-up: `POST /api/register` → the invite is valid → password and email checks →
argon2 hash → one transaction: take a place on the invite, create the user, create the
membership → new session.
Every later request: the session store loads `session`, `loadUser` reads the user
from `users`. Under `/api/courses/:courseId`, `requireMember` reads my role from
`course_members` and refuses anyone else (401 without a session, 404 for a non-member).

## State and storage
| What | Where | Owner | Notes |
|---|---|---|---|
| Users | Postgres `users` | src/routes/auth.js, seed | email stored lower-cased, unique; argon2id hash; role `user` or `admin` (D-006; the old course roles stay valid in the CHECK for rollbacks); `is_test` (D-014) |
| Courses, members, folders | Postgres `courses`, `course_members`, `folders` | src/routes/courses.js, seed | course role CHECK in `course_members`; at most one test course; no ON DELETE CASCADE |
| Invites | Postgres `course_invites` | src/routes/register.js, scripts/course-admin.js | only the SHA-256 of the token; a place is taken in the same transaction that creates the account; staff invites single-use (CHECK) |
| Sessions | Postgres `session` | express-session + connect-pg-simple | 7 days, rolling; expired rows pruned by the store |
| Failed logins | Postgres `login_attempts` | src/auth/rate-limit.js | rows older than 60 s deleted on each login |
| Applied migrations | Postgres `pgmigrations` | node-pg-migrate | |

Nothing is written to the Render filesystem (D-003).

## Configuration
| Name | Where set | Used by | Notes |
|---|---|---|---|
| DATABASE_URL | Render env; local .env | app, migrate, seed | required; on Render Neon's direct string, `sslmode=verify-full` (D-011) |
| SESSION_SECRET | Render env; local .env; CI generates one | app | required, no default |
| PORT | Render env (10000); local .env | src/server.js | 3000 when unset |
| DEV_INSECURE_COOKIE | local .env only | src/config.js, src/app.js | D-008; refused with NODE_ENV=production |
| NODE_ENV | Render env (set explicitly; Render also defaults it at runtime) | src/config.js | `production` on Render, enables the D-008 guard |
| TEST_STUDENT_EMAIL / _PASSWORD | Render env; local .env | seed | seed refuses to run without all eight |
| TEST_ASSISTANT_EMAIL / _PASSWORD | Render env; local .env | seed | |
| TEST_PROFESSOR_EMAIL / _PASSWORD | Render env; local .env | seed | |
| TEST_ADMIN_EMAIL / _PASSWORD | Render env; local .env | seed | |
| TEST_DATABASE_URL | local .env; CI | tests | a database the tests wipe |
| POSTGRES_USER / _PASSWORD / _DB / _PORT | local .env | docker-compose.yml | local Postgres only |
<!-- names only, never values -->

## Build, deploy, runtime
- Node 24 (`.nvmrc`, `engines` 24.x). Local Postgres 17 via `docker compose`.
- Render build command: `npm ci --omit=dev`; start command: `npm run migrate && npm run seed && npm start`
  (the pre-deploy command is paid-only). Steps: docs/DEPLOY.md; live since 2026-12-11.
- CI (.github/workflows/ci.yml): Postgres 17 service, then `npm ci`, lint, migrate,
  test, `npm audit --omit=dev`, ledger lint.
- Commands: AGENTS.md section 2.

## Boundaries
- Course roles come only from `course_members.role`, the admin role from `users.role`, never from a request (D-006).
- A non-member gets no course data; the check sits in src/app.js, in front of all course routes.
- `trust proxy 1`: the client IP and HTTPS come from Render's one proxy hop.
- Security headers come from helmet only; CSP allows no inline scripts or styles.
- Anonymity is enforced on the server on every path (D-010, D-013); not built yet.
