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
and folders, questions, answers, comments, votes, a login rate limit, the pages for all of these, and emails about answers from an outbox (D-027, D-028), and attachments on questions,
stored in Postgres with their metadata removed (D-005, D-029; `src/files.js`). A
scheduled GitHub Actions workflow triggers the digest route (D-004).

```text
browser ──HTTPS──▶ Render proxy ──▶ Express app (src/app.js) ──▶ Postgres (Neon Free)
                                          │
                                          └──HTTPS──▶ Brevo API (email; Mailpit locally)
                                          ▲
GitHub Actions schedule ──────────────────┘ (POST /api/jobs/digest, daily, D-004)
```

## Parts
| Part | Path | Responsibility | Talks to |
|---|---|---|---|
| Entry point | src/server.js | Loads config, starts the app, closes on SIGTERM | src/config.js, src/app.js |
| Config | src/config.js | Reads env vars; throws naming any missing required one | process.env |
| App factory | src/app.js | helmet, static files, JSON body, sessions, routes, error handler | everything below |
| Database pool | src/db.js | One `pg` pool per app, 5 s connection timeout | Postgres |
| Auth | src/auth/ | argon2id hashing, login rate limit, loading the user, and the one membership check for every path under `/api/courses/:courseId` (`require-member.js`) | Postgres |
| Routes | src/routes/ | `/health`, `/api/auth/*`, `/api/register`, `/api/me`, `/api/me/notifications`, `/api/jobs/digest`, `/api/courses`, `/api/courses/:courseId`, questions, similar and merged questions, answers, comments, votes, attachments, announcements, the professor's statistics and export (D-033: every post through the same serializers and one `describeAuthors` call) and the office-hours queue under it | src/auth/, Postgres |
| Authorship | src/authorship.js | The one place that decides who sees the author of a post; reads only the names that may be shown (D-010, D-013) | Postgres |
| Posts | src/posts.js | What the routes for questions, answers and comments share: the title and body limits and the anonymity level a role may choose, for a new post and for an edit (D-013) | src/authorship.js |
| Merged questions | src/merged.js | Answer and vote counts over a question and its duplicates (D-019) | Postgres |
| Live updates | src/live.js | The open event streams of each course, in this process's memory; a change sends them `changed` and nothing else (D-020) | – |
| Estimated wait | src/eta.js | The estimated wait from the latest real durations, per kind, and its values (`ETA`, D-023) | nothing |
| Queue rule | src/queue-rule.js | The order of the office-hours queue, a pure function, and its values (`RULE`, D-021, Q-003) | nothing |
| Similarity | src/similar.js | Finds similar questions by title, with `pg_trgm` and `unaccent`; holds the threshold (D-018) | Postgres |
| Unanswered | src/unanswered.js, src/routes/unanswered.js | `SLA_HOURS` and the SQL conditions "unanswered" (D-024) and "validated", on a question and its duplicates; used by the search filters (D-025) and by the staff page of unanswered questions | Postgres |
| Mail | src/mail.js | The outbox sender and its transports (Brevo, Mailpit), fetch only; skips reserved test domains; the one file besides the auth files that reads a user's address, the recipient's (D-027) | Postgres, Brevo |
| Digest | src/digest.js, src/routes/jobs.js | The job behind `POST /api/jobs/digest` (secret, constant-time check): logs each person's ended period once, queues an email when there is something new, sends what is pending; Bucharest days, 7-day catch-up (D-004, D-028) | Postgres, Mail |
| Notify | src/notify.js | Who gets an email about an answer (SQL run with the answer's insert) and what it says: titles, counts, links, no names (D-028) | – |
| Markdown | src/markdown.js | Markdown → a tree of allowed elements, never HTML; nesting limited to 20 levels (D-015) | – |
| Pages | public/ | Login (`/login.html`), join (`/join.html#<token>`), home (`/`), course (`/course.html?course=`), ask (`/ask.html?course=`), question (`/question.html?course=&question=`), the email settings (`/settings.html`) and the office-hours queue (`/queue.html?course=`, live over `EventSource`); one module script per page, with the shared parts in `page.js` (loading, log out), `compose.js` (forms), `api.js`, `posts.js`, `answers.js` (the answers with their comments), `inline-form.js` (the forms inside an answer), `format.js`, `markdown.js`, `question-text.js` (quotes, never with a name, D-032) and `queue-text.js` (the queue's explanations, also used to generate its mock); `textContent` only, no inline code (CSP) | C-001 over fetch |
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
Reading posts: the route selects the rows of `req.course` → `describeAuthors` gives each
post its author fields for this viewer → the body goes through `renderMarkdown`.
Every later request: the session store loads `session`, `loadUser` reads the user
from `users`. Under `/api/courses/:courseId`, `requireMember` reads my role from
`course_members` and refuses anyone else (401 without a session, 404 for a non-member).

## Database schema
The schema after the migrations in `migrations/`. Planned tables are not
shown. No foreign key has ON DELETE CASCADE.

```mermaid
erDiagram
    users ||--o{ course_members : "is a member"
    users ||--o| notification_settings : "has"
    users ||--o{ email_outbox : "receives"
    answers ||--o{ email_outbox : "is told in"
    users ||--o{ digest_log : "has periods"
    digest_log ||--o| email_outbox : "is sent as"
    courses ||--o{ course_members : "has members"
    courses ||--o{ folders : "has folders"
    courses ||--o{ course_invites : "has invites"
    courses ||--o{ questions : "has questions"
    folders ||--o{ questions : "groups (same course)"
    users ||--o{ questions : "writes"
    questions ||--o{ answers : "has answers"
    users ||--o{ answers : "writes"
    answers ||--o{ comments : "has comments"
    users ||--o{ comments : "writes"
    questions |o--o{ questions : "merged_into (D-019)"
    questions ||--o{ question_votes : "has votes"
    users ||--o{ question_votes : "votes"
    questions ||--o{ question_follows : "has followers"
    courses ||--o{ announcements : "has"
    users ||--o{ announcements : "writes"
    users ||--o{ question_follows : "follows"
    courses ||--o{ oh_sessions : "has office hours"
    folders |o--o{ oh_sessions : "priority folder (same course)"
    oh_sessions ||--o{ queue_entries : "has entries (same course)"
    users ||--o{ queue_entries : "waits"
    folders ||--o{ queue_entries : "subject folder (same course)"
    users |o..o{ session : "userId inside sess (no FK)"
    users |o..o{ login_attempts : "same email (no FK)"

    users {
        integer id PK
        text email UK "lower case"
        text display_name
        text password_hash "argon2id"
        text role "user or admin (D-006)"
        boolean is_test "D-014"
        timestamptz created_at
    }
    courses {
        integer id PK
        text name
        boolean is_test "at most one true"
        timestamptz created_at
    }
    course_members {
        integer course_id PK, FK
        integer user_id PK, FK
        text role "student, assistant, professor"
        timestamptz joined_at
    }
    folders {
        integer id PK
        integer course_id FK "unique with name"
        text name
        integer position
    }
    questions {
        integer id PK
        integer course_id FK
        integer folder_id FK "with course_id"
        integer author_id FK "shown only by src/authorship.js"
        text anonymity "public, anonymous_to_classmates, anonymous_to_professor"
        text title "1 to 150"
        text body "markdown, 1 to 10000"
        timestamptz created_at
        integer merged_into FK "earlier question, same course; null = not a duplicate"
    }
    email_outbox {
        integer id PK
        text kind "answer"
        integer user_id FK "the recipient"
        integer answer_id FK "kind answer"
        integer digest_id FK "kind digest, unique"
        text status "pending, sent, skipped"
        integer attempts
        text last_error
        timestamptz created_at
        timestamptz sent_at
    }
    digest_log {
        integer id PK
        integer user_id FK
        text kind "daily, weekly"
        timestamptz period_start
        timestamptz period_end "unique per user and kind"
        timestamptz created_at
    }
    notification_settings {
        integer user_id PK
        boolean notify_answers "default true"
        text digest "off, daily, weekly"
    }
    answers {
        integer id PK
        integer question_id FK
        integer author_id FK "shown only by src/authorship.js"
        text author_role "when written; staff: always public"
        text anonymity "as for questions"
        text body "markdown, 1 to 10000"
        timestamptz created_at
        timestamptz validated_at "null = not validated"
    }
    comments {
        integer id PK
        integer answer_id FK
        integer author_id FK "shown only by src/authorship.js"
        text anonymity "as for questions"
        text body "plain text, 1 to 1000"
        timestamptz created_at
    }
    question_votes {
        integer question_id PK, FK
        integer user_id PK, FK "never shown"
        timestamptz created_at
    }
    announcements {
        integer id PK
        integer course_id FK
        integer author_id FK "staff; always named"
        text author_role "assistant, professor"
        text body "markdown, 1 to 10000"
        timestamptz created_at
        timestamptz edited_at
    }
    question_follows {
        integer question_id PK, FK
        integer user_id PK, FK "a student; never shown"
        timestamptz created_at
    }
    oh_sessions {
        integer id PK
        integer course_id FK "one open per course"
        text mode "in_person, online"
        text place "room or https link; link only to the student called"
        integer priority_folder_id FK "with course_id; null = none"
        integer opened_by FK
        timestamptz opened_at
        timestamptz closed_at "null = open"
    }
    queue_entries {
        integer id PK
        integer session_id FK "with course_id"
        integer user_id FK "name only to staff (src/authorship.js)"
        integer folder_id FK "with course_id"
        text subject "1 to 150"
        text kind "short, long"
        text status "waiting, called, done, left, no_show; one waiting or called per student and session"
        timestamptz joined_at "clock_timestamp()"
        timestamptz called_at
        timestamptz finished_at "done: duration = finished_at - called_at"
    }
    course_invites {
        integer id PK
        integer course_id FK
        text role "staff: max_uses = 1"
        text token_hash UK "SHA-256"
        integer max_uses
        integer uses "0 to max_uses"
        timestamptz expires_at
        timestamptz revoked_at "null = active"
        timestamptz created_at
    }
    session {
        varchar sid PK
        json sess
        timestamp expire
    }
    login_attempts {
        integer id PK
        text email
        text ip
        timestamptz attempted_at
    }
```

node-pg-migrate also keeps its own `pgmigrations` table.

## State and storage
| What | Where | Owner | Notes |
|---|---|---|---|
| Users | Postgres `users` | src/routes/auth.js, seed | email stored lower-cased, unique; argon2id hash; role `user` or `admin` (D-006; the old course roles stay valid in the CHECK for rollbacks); `is_test` (D-014) |
| Courses, members, folders | Postgres `courses`, `course_members`, `folders` | src/routes/courses.js, seed | course role CHECK in `course_members`; at most one test course; no ON DELETE CASCADE |
| Questions | Postgres `questions` | src/routes/questions.js | markdown source; level CHECK; a foreign key keeps the folder in the same course |
| Answers | Postgres `answers` | src/routes/answers.js | keeps the author's role from when it was written, so a change of role does not point at the author of an old anonymous answer; CHECK: staff answers are public |
| Comments | Postgres `comments` | src/routes/comments.js | plain text; level CHECK |
| Votes | Postgres `question_votes` | src/routes/votes.js | one row per member and question (primary key); the API gives only counts and the viewer's own vote |
| Announcements | Postgres `announcements` | src/routes/announcements.js, public/js/announcements.js | staff posts to the course, always named; markdown as a tree (D-015); only the author edits or deletes; no email (D-031) |
| Follows | Postgres `question_follows` | src/routes/follows.js, src/notify.js | one row per student and question (primary key); the API gives only the viewer's own; the answer emails go to the author and the followers (D-030) |
| Office hours | Postgres `oh_sessions`, `queue_entries` | src/routes/queue.js | entries are never deleted: all of them count for the order (D-021); changes run with the session row locked (`FOR UPDATE`), so joins, leaves and calls take turns |
| Invites | Postgres `course_invites` | src/routes/register.js, scripts/course-admin.js | only the SHA-256 of the token; a place is taken in the same transaction that creates the account; staff invites single-use (CHECK) |
| Sessions | Postgres `session` | express-session + connect-pg-simple | 7 days, rolling; expired rows pruned by the store |
| Failed logins | Postgres `login_attempts` | src/auth/rate-limit.js | rows older than 60 s deleted on each login |
| Email settings | Postgres `notification_settings` | src/routes/notifications.js | one row per user once saved; no row = answer emails on, digest off (D-028) |
| Digest log | Postgres `digest_log` | src/digest.js | one row per person, kind and period end (unique), also for an empty period, so a period is never sent twice |
| Email outbox | Postgres `email_outbox` | src/routes/answers.js (written with the answer), src/mail.js (sent) | `pending`, `sent` or `skipped` (reserved test domain); unique per answer and user; rows locked while sent, so each is sent once (D-027) |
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
| APP_URL, EMAIL_FROM | Render env; local .env | src/config.js, src/mail.js | optional (D-027): without them the emails wait in the outbox |
| BREVO_API_KEY | Render env | src/mail.js | optional; the production transport |
| DIGEST_JOB_SECRET | Render env; GitHub Actions secret | src/routes/jobs.js, .github/workflows/digest.yml | without it the job route answers 503 |
| MAILPIT_URL / MAILPIT_PORT | local .env | src/mail.js / docker-compose.yml | local transport; Mailpit's UI on the same port |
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
- Anonymity is enforced on the server: names of authors come only from src/authorship.js, and test/no-leak.test.js calls every route (D-010, D-013).
