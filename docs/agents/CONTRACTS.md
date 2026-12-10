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
- **Interface:** HTTP + JSON, same origin as the pages (D-002). Full text: [docs/API.md](../API.md). Routes: `GET /health`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/me`, and the temporary probes `GET /api/admin/ping`, `/api/staff/ping`, `/api/professor/ping` (removed by the courses plan, Q-011).
- **Promises:** session cookie `sid` HttpOnly + Secure + SameSite=Strict, 7 days, rolling, stored in Postgres; errors as `{"error":"<code>"}`; 401 without a session, 403 for the wrong role; login 401 has the same body for a wrong password and an unknown email; 429 after 10 failed logins per (email, IP) in 60 s; the role is never read from a request (D-006).
- **Consumers:** the pages in `public/` (Part 3 of the deploy skeleton plan).
- **Evidence:** src/app.js, src/routes/, test/ (auth, roles, rate-limit, health tests)
- **Source:** user · confidence high
- **Confirmed:** 2026-12-10

## Consumed
None.

## External

### Render · Free web service
- **Interface:** Render web service, Free instance type, deploy from GitHub
- **We rely on:** HTTPS URL; 750 free instance hours per workspace per month
- **Known quirks:** spins down after 15 min without traffic, ~1 min cold start; ephemeral filesystem; no cron or workers on Free (D-003, D-004, D-005)
- **Evidence:** https://render.com/docs/free

### Neon · Free Postgres
- **Interface:** PostgreSQL connection string (DATABASE_URL), Free plan
- **We rely on:** permanent database, 1 GB per project, 100 CU-hours per month
- **Known quirks:** scales to zero after 5 min idle; no scheduled backups, 6 h restore window (D-003)
- **Evidence:** https://neon.com/docs/introduction/plans

### GitHub Actions · schedule event
- **Interface:** `on: schedule` workflow on the default branch
- **We rely on:** a periodic call to the server's digest route (D-004)
- **Known quirks:** runs may be delayed or dropped under load; disabled after 60 days without activity in a public repo
- **Evidence:** https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows

The email provider for digests and notifications is not chosen yet.
