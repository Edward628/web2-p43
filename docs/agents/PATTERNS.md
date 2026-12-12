# Patterns — web2-p43

<!-- graffino-agentic:begin v1 -->
> How we build things here. Copy only `approved` entries. `candidate` = seen once or
> not yet confirmed; agents add these freely. Promotion needs the user's OK.
<!-- graffino-agentic:end -->

## Index
- PATTERN-001 · HTTP tests run the real app against a real Postgres · approved
- PATTERN-002 · Page scripts: elements by id, text by textContent, no inline code · approved

---

## PATTERN-001 · HTTP tests run the real app against a real Postgres
- **Status:** approved
- **Date:** 2026-12-10
- **How:** `node:test` + built-in `fetch` against `createApp(config)` listening on port 0, with `TEST_DATABASE_URL`; migrate up in `before`, truncate in `beforeEach`. Every request sends `X-Forwarded-Proto: https` and an `X-Forwarded-For` IP, as Render's proxy does, so Secure cookies and per-IP limits behave as in production. Restart = stop one app instance and start another on the same database.
- **Example:** test/helpers.js; test/auth.test.js
- **Source:** agent (deploy skeleton build) · confidence medium
- **Confirmed:** 2026-12-12

## PATTERN-002 · Page scripts: elements by id, text by textContent, no inline code
- **Status:** approved
- **Date:** 2026-12-11
- **How:** One `<script type="module" src="/js/<page>.js">` per page, in `<head>`; no inline `<script>`, `<style>`, `style=` or `on*=`, so helmet's CSP stays `'self'` only. The script finds elements by `id`, sets text with `textContent` only (never `innerHTML`), and shows a state by toggling `hidden` (`[hidden] { display: none !important; }` in app.css). A fetch that gets no answer is shown like a 5xx ("server unreachable"). User-facing copy sits in a `COPY` object at the top. test/pages.test.js enforces the no-inline and no-HTML-writing rules.
- **Example:** public/login.html + public/js/login.js; public/index.html + public/js/home.js
- **Source:** agent (deploy skeleton Part 3 build) · confidence medium
- **Confirmed:** 2026-12-12
