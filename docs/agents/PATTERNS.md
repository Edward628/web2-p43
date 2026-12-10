# Patterns — web2-p43

<!-- graffino-agentic:begin v1 -->
> How we build things here. Copy only `approved` entries. `candidate` = seen once or
> not yet confirmed; agents add these freely. Promotion needs the user's OK.
<!-- graffino-agentic:end -->

## Index
- PATTERN-001 · HTTP tests run the real app against a real Postgres · candidate

---

## PATTERN-001 · HTTP tests run the real app against a real Postgres
- **Status:** candidate
- **Date:** 2026-12-10
- **How:** `node:test` + built-in `fetch` against `createApp(config)` listening on port 0, with `TEST_DATABASE_URL`; migrate up in `before`, truncate in `beforeEach`. Every request sends `X-Forwarded-Proto: https` and an `X-Forwarded-For` IP, as Render's proxy does, so Secure cookies and per-IP limits behave as in production. Restart = stop one app instance and start another on the same database.
- **Example:** test/helpers.js; test/auth.test.js
- **Source:** agent (deploy skeleton build) · confidence medium
