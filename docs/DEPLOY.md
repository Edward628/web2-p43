# Deploy — Render Free + Neon Free (D-003)

The web service runs on Render's Free plan; Postgres runs on Neon's Free plan.
Every fact about Render or Neon below links to the page it comes from (checked
2026-12-11). Values are never written here or committed: only variable names.

## How it fits together
- Render builds the repo from GitHub and runs `npm run migrate && npm run seed && npm start`.
  Migrations and the seed run in the start command because the pre-deploy command is
  not available on Free ([Render · deploys](https://render.com/docs/deploys)).
- The app reads its database from `DATABASE_URL`: Neon's **direct** connection string
  (see [Database URL](#database-url)).
- Render terminates TLS and redirects http to https
  ([Render · web services](https://render.com/docs/web-services)). The app trusts one
  proxy hop (`trust proxy 1`, src/app.js) for the client IP and https.

## Environment variables (Render → service → Environment)
How to add them: select the service, **Environment**, **Add variable**; saving can
rebuild and deploy, or "Save only" applies them at the next deploy
([Render · environment variables](https://render.com/docs/configure-environment-variables)).
A restart alone does not pick up changed variables
([Render · deploys](https://render.com/docs/deploys)).

| Name | Value | Why |
|---|---|---|
| `NODE_ENV` | `production` | Required (D-008): with `production` the app refuses to start if `DEV_INSECURE_COOKIE` is set. Render also sets `NODE_ENV=production` at runtime by default ([Render · default variables](https://render.com/docs/environment-variables)); set it explicitly so the guard never depends on a default. |
| `DATABASE_URL` | Neon direct connection string, `sslmode=verify-full` | see [Database URL](#database-url) |
| `SESSION_SECRET` | a new random value: `openssl rand -hex 32` | required; never reuse the local one |
| `PORT` | `10000` | The app binds to `PORT` (3000 when unset). Render expects port 10000 by default ([Render · web services](https://render.com/docs/web-services), [default variables](https://render.com/docs/environment-variables)). |
| `TEST_STUDENT_EMAIL`, `TEST_STUDENT_PASSWORD` | one test account per role | the seed refuses to run without all eight; passwords random (`openssl rand -hex 32`) |
| `TEST_ASSISTANT_EMAIL`, `TEST_ASSISTANT_PASSWORD` | | |
| `TEST_PROFESSOR_EMAIL`, `TEST_PROFESSOR_PASSWORD` | | |
| `TEST_STUDENT2_EMAIL`, `TEST_STUDENT2_PASSWORD` | optional: a second test student, for demos | both or neither; with only one the seed stops the start |
| `TEST_ADMIN_EMAIL`, `TEST_ADMIN_PASSWORD` | | |
| `APP_URL` | `https://web2-p43.onrender.com` | the links in emails (D-027) |
| `EMAIL_FROM` | the sender address verified in Brevo | the sender of every email |
| `BREVO_API_KEY` | Brevo → SMTP & API → API keys | sends the emails over HTTPS (Render Free blocks SMTP) |
| `DIGEST_JOB_SECRET` | a new random value: `openssl rand -hex 32` | the digest route answers only with it (D-004); the same value goes in GitHub → Settings → Secrets and variables → Actions → `DIGEST_JOB_SECRET`, for `.github/workflows/digest.yml` |

**Email is optional at startup (D-027).** Without all three email variables the app
starts, logs `Mail is off: …` once, and keeps the emails pending in the outbox; once
they are set (a deploy picks them up), the next send delivers them. Addresses on
`.test`, `.example`, `.invalid` and `.localhost` are never sent to (marked skipped),
so the test accounts cost no quota.

**The digest job** runs every morning at 05:17 UTC from GitHub Actions (also by hand:
Actions → digest → Run workflow). Until `DIGEST_JOB_SECRET` is a GitHub secret the
workflow skips with a notice and succeeds; once it is, a Render without the same value
answers 503 and the run fails visibly. Nothing else breaks. GitHub turns a
scheduled workflow off after 60 days without activity in a public repo (D-004).

**Never set** `DEV_INSECURE_COOKIE` on Render (D-008: the app would refuse to start).
`TEST_DATABASE_URL` and `POSTGRES_*` are for local use only.

## Database URL
- Neon's **Connect** button builds the connection string; it shows the pooled string
  by default, and the **Connection pooling** toggle switches to the direct one (no
  `-pooler` in the host) ([Neon · connect](https://neon.com/docs/connect/connect-from-any-app)).
- Use the **direct** string. Neon's pooler runs PgBouncer in transaction mode, which
  does not support session-level advisory locks, and Neon recommends a direct
  connection for schema migrations ([Neon · connection pooling](https://neon.com/docs/connect/connection-pooling)).
  `npm run migrate` (node-pg-migrate) takes an advisory lock, and the app uses the same
  `DATABASE_URL`.
- Neon requires TLS and recommends `sslmode=verify-full`; if a client has trouble with
  `channel_binding=require`, remove it and keep `sslmode=verify-full`
  ([Neon · connect securely](https://neon.com/docs/connect/connect-securely)). So: in the
  copied string, replace `sslmode=require` with `sslmode=verify-full` and remove
  `&channel_binding=require`. (`pg` already treats `require` as `verify-full` and prints
  a warning; `verify-full` says so explicitly.)
- For any database that is not on localhost (so always for Neon), the app, the seed and
  `npm run migrate` use TLS with certificate verification even if the URL has no
  `sslmode` and whatever `NODE_ENV` is (D-011, `src/db.js`), so a copy that lost
  `?sslmode=...` still connects. A URL with `sslmode=disable` or `sslmode=no-verify`
  stops the process. The deploy log shows `Database TLS: on, certificate verified`.

## Before a deploy that has a migration
Live holds real pilot data and Neon Free has no scheduled backups, so first
[export the database](#export-the-database-before-delivery). Migrations only add to
the schema; never run a `down` migration on live.

The seed runs at every start. It writes only test accounts and the test course, both
marked `is_test`, and rows inside the test course (D-014): its folders, members and
example questions (`scripts/seed-questions.js`, added once by title, never changed or
deleted afterwards). It stops
the start if a `TEST_<ROLE>_EMAIL` belongs to a real account: give that variable
another email.

## Pilot course and invite links (done by the owner)
`npm run course-admin` creates the course, its folders and the links (D-012). It runs on
your machine against the live database: `DATABASE_URL` from the shell wins over `.env`,
and the first line it prints says `Database: REMOTE (live)` or `Database: local`.

```bash
read -rs DATABASE_URL && export DATABASE_URL   # paste Neon's direct string; it is not shown
npm run course-admin -- create-course --name "Ingineria sistemelor de programare" \
  --folder "Teme și laborator" --folder Proiect --folder Examen --folder Logistică --folder Altele
npm run course-admin -- create-invite --course <id> --role professor --max-uses 1 --days <n> --site https://web2-p43.onrender.com
npm run course-admin -- create-invite --course <id> --role student --max-uses <n> --days <n> --site https://web2-p43.onrender.com
unset DATABASE_URL                             # back to the local database
```

- Each link is shown once; only its hash is stored. Send the professor's link only to them.
- **The classmates' link goes out only after answers work (PR 7, D-012).**
- A link that got to the wrong people: `revoke-invite --invite <id>`. Accounts already
  created stay.
- A forgotten password: `reset-password --email <email>` prints a new one and signs that
  person out everywhere. There is no page to change it yet.

## Limits to remember
- **Render Free**: spins down after 15 minutes without traffic and takes about a minute
  to start again; 750 free instance hours per workspace per month; the filesystem is
  lost on every redeploy, restart or spin-down; no persistent disk
  ([Render · free](https://render.com/docs/free)). Open the live URL a minute before a
  demo.
- **Neon Free**: compute scales to zero after 5 minutes idle and wakes in a few hundred
  milliseconds ([Neon · scale to zero](https://neon.com/docs/introduction/scale-to-zero));
  1 GB per project, 100 CU-hours per project per month, restore window 6 hours, no
  scheduled backups ([Neon · plans](https://neon.com/docs/introduction/plans)).
- The Neon region cannot be changed after the project is created
  ([Neon · regions](https://neon.com/docs/introduction/regions)).

## First deploy (done by the owner)
1. **Neon project.** In the Neon Console: **New Project**, a name, region **AWS Europe
   (Frankfurt)** (`aws-eu-central-1`), Postgres version **17** (the same as local and
   CI), **Create project** ([Neon · projects](https://neon.com/docs/manage/projects)).
   The project gets a database `neondb` and a role `neondb_owner` (same page).
2. **Connection string.** **Connect** → turn **Connection pooling** off → copy. Change
   `sslmode=require` to `sslmode=verify-full` and remove `&channel_binding=require`
   ([Database URL](#database-url)). Keep it only in a password manager.
3. **Render web service.** Render Dashboard → **New** → **Web Service** → connect
   GitHub and pick this repo ([Render · web services](https://render.com/docs/web-services)):
   - Name: e.g. `web2-p43` (the URL becomes `https://<name>.onrender.com`, or a
     variant if taken)
   - Region: **Frankfurt** (next to the Neon project)
   - Branch: `main`
   - Language: **Node** (Render uses `.nvmrc` → Node 24;
     [Render · Node version](https://render.com/docs/node-version))
   - Build command: `npm ci --omit=dev`
   - Start command: `npm run migrate && npm run seed && npm start`
   - Instance type / plan: **Free**
4. **Advanced** (same form): add every variable from the
   [table above](#environment-variables-render--service--environment), and set
   **Health check path** to `/health`. An HTTP check passes on 2xx/3xx within 5 s; a
   new deploy that does not pass within 15 minutes is cancelled and the old one keeps
   serving ([Render · health checks](https://render.com/docs/health-checks)). If the
   Free form does not offer the field, skip it and tell the team: Render's docs do not
   say either way.
5. **Deploy web service.** In the deploy log, expect `Migrations complete!` and
   `Listening on port 10000`. A failure in `argon2` here means its prebuilt binary did
   not load on Render: stop and report it.
6. **Smoke test** from your machine, with the same test-account values as on Render
   (keep them in a gitignored file such as `.env.render`; `.env.*` is ignored):

   ```bash
   set -a; source .env.render; set +a
   scripts/smoke.sh https://<name>.onrender.com
   ```

   It prints `smoke test passed` or the first failure. **Login 200 but `/api/me` 401**
   means the session cookie did not come back over Render's proxy (Render's docs do not
   document `X-Forwarded-Proto`): stop and report; do not work around it.
7. **Auto-deploy after CI.** Service **Settings** → Auto-Deploy → **After CI Checks
   Pass**: Render deploys a push to `main` only if all its GitHub checks pass
   ([Render · deploys](https://render.com/docs/deploys)).
   **Not working yet (2026-12-12):** Render gets no events from GitHub, so a merge
   does not deploy. Until it does: **Manual Deploy → Deploy latest commit**.
8. Open `https://<name>.onrender.com/login.html`, log in as each test account, log out.

## Export the database (before delivery)
Neon Free has no scheduled backups. Use the **direct** connection string and a
`pg_dump` whose version matches the project's Postgres
([Neon · pg_dump](https://neon.com/docs/manage/backup-pg-dump)):

```bash
pg_dump -Fc -v -d "<direct connection string>" -f p43-$(date +%F).dump
```

The dump holds personal data: keep it out of the repo.
