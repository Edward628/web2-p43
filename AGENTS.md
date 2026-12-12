# AGENTS.md — web2-p43

<!-- graffino-agentic:begin v1 -->
## How we work here

**Before any work:** `git fetch --all --prune`, then `git pull --ff-only`. Stop on a
non-fast-forward or on uncommitted changes you did not make.

**Always load** (indexes; open the entry, or its topic file, before you rely on it):
`docs/agents/DECISIONS.md`, `docs/agents/PATTERNS.md`,
`docs/agents/CONTRACTS.md`, `docs/agents/OPEN-QUESTIONS.md`, `CONTEXT.md`.

**Load on demand:**

| When | Load |
|---|---|
| You rely on an entry | the entry, or its topic file under `docs/agents/<kind>/` |
| Structural work | `docs/agents/ARCHITECTURE.md` |
| Old code or a past decision needs explaining | `docs/agents/DECISIONS-SUPERSEDED.md`, `PATTERNS-SUPERSEDED.md` (never obeyed) |
| UI work | `docs/design/DESIGN.md`, `docs/design/registry.yaml` |
| A requirement, the twist or the Definition of Done is in question | `README.md` (project sheet), `docs/PLAN-P43.md` |
| A decision cites what users or the professor said | `INTERVIEW.md` (quotes are never edited) |

**Flow:** a change to more than a few lines, or one with a design choice, starts with
`/plan`. The approved plan runs with `/build`. Small fixes go straight to build, with
tests first where tests exist.

### The gate
Ask yourself: **does this change something already approved?**
- **Do, then report:** add a `candidate` pattern; add or answer an open question
  (only with an answer the user gave); write a `Proposed answer` the evidence
  supports (the question stays `investigating` until the user confirms it); fix a
  typo, link or moved path; code that follows the approved entries.
- **Propose and wait:** change, supersede or delete an `approved` pattern or
  decision; promote `candidate → approved`; add a decision; code that contradicts an
  entry. Use this shape, then stop:

```text
PROPOSAL: <add-decision | change | supersede | promote | delete>
- Existing: <ID and what it says, or "none">
- Proposed: <the new rule>
- Why now: <what changed>
- Impact: <files that follow the old rule>
- If approved: <old ID> → superseded-by <new ID> (kept, not deleted)
```
Before you propose, check `docs/agents/REJECTED.md`: never re-propose a rejected item
without new evidence. A rejected proposal is added there with the reason.

### Hard rules
- Build only from `approved` entries. Unanswered means out of scope: record a Q-,
  never invent a value, a requirement or a behaviour.
- Add nothing nobody asked for. Note it as a suggestion instead.
- Build the smallest change that meets the approved criteria, reusing existing code.
  A new abstraction, dependency, configuration option, extension point or broad
  refactor needs a concrete reason today. Never at the cost of tests or error handling.
- Tests first where the repo has tests. Never change what an existing test asserts
  to make code pass; an assertion you think is wrong goes to the user.
- Never write a secret, token, password or personal data into a file, commit or log.
- Never push, tag, release, or deploy without the user's go for that action.
- When you cite past work, label the intent: **replicate** (only for an `approved`
  pattern) or **for awareness only**. History is not a template.
- The code wins over any document. When they disagree, say so and fix the document.
- Report honestly: a failed check is reported with its output; a skipped step is
  named with its reason.

### Ledger rules
- IDs are one sequence per kind in this repo: `D-`, `PATTERN-`, `C-`, `Q-`. Never renumber.
- A provided contract (C-) lives here only; consumers link to it. Changing one is a
  PROPOSAL, and the plan names the consumer files too.
- Superseded entries stay (`status: superseded-by <ID>`) so old code stays explainable.
  Their index lines live in `DECISIONS-SUPERSEDED.md` / `PATTERNS-SUPERSEDED.md`, not
  in the always-loaded indexes; the lint (`--fix`) moves them.
- After any ledger change: `python3 docs/agents/tools/ledger-lint.py --fix` (next free
  ID: `--next D`). It must pass.
- **Confirmed:** when the user confirms an entry in a plan, set `- **Confirmed:** <date>`
  on it. Any edit to an entry removes its Confirmed line.
- A new reusable practice becomes a `candidate` pattern in the same session.
- A settled constraint becomes a decision PROPOSAL in the same session.
<!-- graffino-agentic:end -->

## 1. What this repo is
P43 from the Web Avansat project catalog: a course Q&A platform plus a live office
hours queue, for one real course at ULBS. Students, assistants, the professor and an
admin use it. It must run on a public HTTPS URL. Today: the deploy skeleton (health,
login, sessions, sign-up from an invite link, courses with members and folders, the smoke test) and the
start of the Q&A (questions, answers, comments, votes, editing one's own posts, with their pages). Live on Render since
2026-12-11; what is live now: docs/REQUIREMENTS.md.

## 2. Stack and commands
Stack: Node + Express + PostgreSQL, plain HTML + JS UI (D-001, D-002). Hosting: Render Free + Neon Free (D-003).

```bash
nvm use                       # Node 24 (.nvmrc); first time: nvm install 24
cp .env.example .env          # then fill in every value (openssl rand -hex 32)
docker compose up -d --wait   # Postgres 17 on localhost, plus the <db>_test database
npm ci                        # install
npm run migrate               # apply migrations to DATABASE_URL
npm run seed                  # upsert the test course and one test account per role (TEST_<ROLE>_* vars)
npm run course-admin -- <command>   # the owner's script: course, invite links, password reset (docs/DEPLOY.md)
npm run dev                   # run with .env, restart on change (npm start: no .env, as on Render)
npm test                      # node:test on TEST_DATABASE_URL (wiped by the tests)
npm run lint                  # ESLint
npm audit --omit=dev          # runtime dependency audit
python3 docs/agents/tools/ledger-lint.py --fix   # then without --fix; must pass
npm run screenshot            # default states → docs/design/screens/ (360 + 1440 px, light + dark)
npm run screenshot -- --all-states <dir>   # every state, for review (not committed)
                              # first time: npx playwright install chromium (+ install-deps, sudo)
scripts/smoke.sh <url>        # smoke test of a running app; needs the TEST_<ROLE>_* vars
```

## 3. Layout
- `src/` — the Express app (`app.js` factory, `server.js` entry, `auth/`, `routes/`,
  `authorship.js`: who sees an author, `posts.js`, `markdown.js`).
- `public/` — the pages (plain HTML + JS + CSS, D-002); `public/css/tokens.css` holds the tokens.
- `migrations/` — versioned schema (node-pg-migrate). `scripts/` — the test-account seed,
  `course-admin.js`, `smoke.sh`, `screenshot.js`.
- `test/` — node:test tests against a real Postgres (`helpers.js`).
- `docs/API.md` — the HTTP API (C-001). `docs/DEPLOY.md` — Render + Neon setup and the first deploy.
- `docs/agents/` — the ledger (decisions, patterns, contracts, questions, architecture).
- `docs/design/` — design guardrails, screen registry, mocks, screenshots.
- `docs/PLAN-P43.md` — the project plan and deadlines.
- `docs/REQUIREMENTS.md` — every requirement with its status, code, test and live proof. `TODO.md` — the remaining work.
- `docs/GHID-INTERVIURI-P43.md` — interview questions (not answers).
- `INTERVIEW.md` — the real interviews, quoted as given.
- `.claude/` — the /plan and /build skills and the planner and builder agents.

## 4. Rules for this repo
- File names are fixed by the catalog: `README.md`, `SUBMISSION.md`, `AI_LOG.md`, `INTERVIEW.md`, `PILOT.md` in the root.
- Never write, edit or summarize answers in `INTERVIEW.md`, `PILOT.md` or `AI_LOG.md`; the user writes them.
- Work on branches (`feat/…`, `fix/…`, `chore/…`), never directly on `main`.

## 5. Release
Branch `main`. CI: `.github/workflows/ci.yml` on every push and pull request. Deploy
(Render + Neon, D-003, D-011): steps in `docs/DEPLOY.md`; live since 2026-12-11. Push, deploy and tags only on the user's go.

## 6. Definition of done
- `npm test` passes.
- `npm run lint` passes.
- `npm audit --omit=dev` reports no vulnerabilities.
- Screenshots of every changed screen, light and dark, compared with DESIGN.md.
- `python3 docs/agents/tools/ledger-lint.py` passes.
- New practices recorded as candidate patterns; open points recorded as Q- entries.
