#!/usr/bin/env bash
# Smoke test of a running app (Lab 2 · A): /health 200, /api/me 401 without a
# session, then for each test account login 200, /api/me 200 with the returned
# cookie, and that account's role: admin from /api/me, the course roles from
# /api/courses (the test course, D-006 and D-014).
#
#   scripts/smoke.sh <url>      e.g. scripts/smoke.sh https://<service>.onrender.com
#
# The accounts come from TEST_<ROLE>_EMAIL / TEST_<ROLE>_PASSWORD (the same
# variables as the seed), never from arguments. Emails and passwords are never
# printed and never put on a command line: the login body goes in on stdin.
# A Free Render instance can take about a minute to wake up, so /health is
# retried for SMOKE_HEALTH_WAIT seconds (default 90).
set -euo pipefail

url="${1:-}"
if [[ -z "$url" ]]; then
  echo "usage: scripts/smoke.sh <url>" >&2
  exit 2
fi
url="${url%/}"

fail() { echo "FAIL: $*" >&2; exit 1; }

roles=(student assistant professor admin)
for role in "${roles[@]}"; do
  for kind in EMAIL PASSWORD; do
    var="TEST_${role^^}_${kind}"
    [[ -n "${!var:-}" ]] || fail "$var is not set"
  done
done

jar="$(mktemp)"
body="$(mktemp)"
trap 'rm -f "$jar" "$body"' EXIT

# Prints the HTTP status; 000 when the server cannot be reached.
status() { curl -sS -o "$body" -w '%{http_code}' --max-time 20 "$@" 2>/dev/null || true; }

json_escape() {
  local s="$1"
  s="${s//\\/\\\\}"
  s="${s//\"/\\\"}"
  printf '%s' "$s"
}

wait="${SMOKE_HEALTH_WAIT:-90}"
deadline=$((SECONDS + wait))
while :; do
  code="$(status "$url/health")"
  [[ "$code" == 200 ]] && break
  ((SECONDS < deadline)) || fail "GET /health answered $code, expected 200 (waited ${wait}s)"
  sleep 3
done
echo "ok   GET /health 200"

code="$(status "$url/api/me")"
[[ "$code" == 401 ]] || fail "GET /api/me without a session answered $code, expected 401"
echo "ok   GET /api/me without a session 401"

for role in "${roles[@]}"; do
  email_var="TEST_${role^^}_EMAIL"
  password_var="TEST_${role^^}_PASSWORD"
  : >"$jar"
  code="$(printf '{"email":"%s","password":"%s"}' \
      "$(json_escape "${!email_var}")" "$(json_escape "${!password_var}")" \
    | status -c "$jar" -H 'Content-Type: application/json' --data-binary @- "$url/api/auth/login")"
  [[ "$code" == 200 ]] || fail "login as $role answered $code, expected 200"

  code="$(status -b "$jar" "$url/api/me")"
  [[ "$code" == 200 ]] || fail "GET /api/me after login as $role answered $code, expected 200 (no session cookie?)"
  if [[ "$role" != admin ]]; then
    code="$(status -b "$jar" "$url/api/courses")"
    [[ "$code" == 200 ]] || fail "GET /api/courses after login as $role answered $code, expected 200"
  fi
  grep -q "\"role\":\"$role\"" "$body" || fail "the account of $role has another role"
  echo "ok   login as $role 200, /api/me 200, role $role"
done

echo "smoke test passed: $url"
