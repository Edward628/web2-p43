# HTTP API — web2-p43

The contract is C-001 in [docs/agents/CONTRACTS.md](agents/CONTRACTS.md). This page
is its full text. Changing a route, a status code or a body here is a PROPOSAL
(AGENTS.md → The gate).

All bodies are JSON. Errors are `{"error": "<code>"}`; the UI turns the code into
Romanian copy (D-007). The server sits behind Render's proxy (`trust proxy 1`): the
client IP is the last `X-Forwarded-For` hop and a request counts as HTTPS from
`X-Forwarded-Proto`.

## Session
- Cookie `sid`: `HttpOnly; Secure; SameSite=Strict; Path=/`, lifetime 7 days,
  renewed on every request (rolling). Sessions live in Postgres (table `session`)
  and survive restarts and redeploys.
- The cookie is only sent over HTTPS (`Secure`).

## Security headers
Every response has helmet's headers, including
`Content-Security-Policy` (`default-src 'self'`, `script-src 'self'`,
`style-src 'self'`: no inline scripts or styles) and `Strict-Transport-Security`.

## Routes

### GET /health
Checks the database with `SELECT 1`.
- `200 {"status":"ok","db":"ok"}`
- `503 {"status":"error","db":"error"}` when the database is unreachable (5 s
  connection timeout).

### POST /api/auth/login
Body: `{"email": string, "password": string}`. The email is case-insensitive. Any
other field (e.g. `role`) is ignored.
- `200 {"user":{"id":number,"email":string,"displayName":string,"role":string}}` and
  a new session cookie.
- `400 {"error":"bad_request"}`: body not JSON, or email / password missing, empty or
  not a string.
- `401 {"error":"invalid_credentials"}`: wrong password or unknown email (same body).
- `429 {"error":"too_many_attempts"}`: 10 failed logins for this email from this IP in
  the last 60 s. Same body whether or not the account exists. A successful login does
  not reset the count; the limit clears as old failures leave the 60 s window.

`role` is one of `student`, `assistant`, `professor`, `admin` (D-006).

### POST /api/auth/logout
Destroys the session (its row is deleted) and clears the cookie.
- `204` (also without a session).

### GET /api/me
- `200 {"user":{"id","email","displayName","role"}}`
- `401 {"error":"unauthorized"}` without a valid session.

### Temporary role probes (Q-011)
Prove the role checks until real routes exist; the courses plan removes them.

| Route | 200 `{"ok":true}` for |
|---|---|
| GET /api/admin/ping | admin |
| GET /api/staff/ping | assistant, professor |
| GET /api/professor/ping | professor |

- `401 {"error":"unauthorized"}` without a session.
- `403 {"error":"forbidden"}` for any other role.

### Static files
Everything else is served from `public/` when the file exists; otherwise Express answers 404.

### Server errors
`500 {"error":"server_error"}`; details go to the server log only.
