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

`role` is `user` or `admin` (D-006); the role in a course comes from `/api/courses`.

### POST /api/auth/logout
Destroys the session (its row is deleted) and clears the cookie.
- `204` (also without a session).

### POST /api/register
Creates an account from an invite link (D-012) and signs it in. Body:
`{"token": string, "displayName": string, "email": string, "password": string}`. Any
other field (e.g. `role`) is ignored: the course and the role come from the invite.
- `201 {"user":{...}}` (as for login) and a new session cookie.
- `400 {"error":"bad_request"}`: a field missing or malformed. The name has 1 to 100
  characters after trimming; the email has an `@` and at most 254 characters.
- `400 {"error":"password_too_short"}`: under 10 characters.
- `404 {"error":"invalid_invite"}`: the invite is expired, revoked, used up or unknown
  (same body). Checked before the password and the email.
- `409 {"error":"email_taken"}`: the email has an account; nothing changes and no place
  on the invite is used. Only someone with a valid invite can see this answer.

### GET /api/me
- `200 {"user":{"id","email","displayName","role"}}`
- `401 {"error":"unauthorized"}` without a valid session.

### GET /api/courses
The courses I am a member of, by name, with my role in each.
- `200 {"courses":[{"id":number,"name":string,"role":string}]}`; an empty list for
  someone in no course.
- `401 {"error":"unauthorized"}` without a session.

The course `role` is one of `student`, `assistant`, `professor`.

### Everything under /api/courses/:courseId
One membership check runs first, on every path and method:
- `401 {"error":"unauthorized"}` without a session.
- `404 {"error":"not_found"}` for a non-member (an admin too), a course that does not
  exist and an invalid id: the same answer, so a non-member learns nothing.

### GET /api/courses/:courseId
- `200 {"course":{"id","name","role","folders":[{"id","name"}]}}`: my role in the
  course, and its folders in order.

### Static files
Everything else is served from `public/` when the file exists; otherwise Express answers 404.

### Server errors
`500 {"error":"server_error"}`; details go to the server log only.
