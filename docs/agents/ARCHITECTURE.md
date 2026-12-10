# Architecture — web2-p43

<!-- graffino-agentic:begin v1 -->
> How this repo is built, generated from the code at backfill and kept current by
> whoever changes the structure. The code wins: when this page is wrong, fix it.
<!-- graffino-agentic:end -->

## Overview
No code yet. The repo holds the agentic setup, the plan and the interviews.
Parts, data flow and storage are written here when the first code lands.
Planned (D-001 – D-005): one Node + Express app serves the API and the plain
HTML + JS pages on Render Free; data and attachments live in Neon Postgres;
a scheduled GitHub Actions workflow triggers the digest route on the server.

```text
browser ──HTTPS──▶ Express app (Render Free) ──▶ Postgres (Neon Free)
                          ▲
GitHub Actions schedule ──┘ (digest route, secret)
```

## Parts
| Part | Path | Responsibility | Talks to |
|---|---|---|---|

## Data flow
None yet.

## State and storage
| What | Where | Owner | Notes |
|---|---|---|---|

## Configuration
| Name | Where set | Used by | Notes |
|---|---|---|---|
<!-- names only, never values -->

## Build, deploy, runtime
None yet. See AGENTS.md sections 2 and 5.

## Boundaries
None yet. The project sheet requires anonymity enforced on the server on every path
(API, export, notifications, search); it becomes a D- entry with the first /plan.
