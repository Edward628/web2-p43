# Decisions — web2-p43

<!-- graffino-agentic:begin v1 -->
> Constraints the code must obey. Status: `approved` (obey) · `proposed` (do not
> build on it) · `superseded-by <ID>` (kept to explain old code).
> Adding or changing an entry needs the user's OK (AGENTS.md → The gate).
<!-- graffino-agentic:end -->

## Index
- D-001 · Stack: Node + Express + PostgreSQL
- D-002 · UI is plain HTML + JS, served by the same server
- D-003 · Web server on Render Free, database on Neon Free
- D-004 · The digest is triggered by a scheduled GitHub Actions workflow
- D-005 · Attachments are stored in Postgres, with a size limit

---

## D-001 · Stack: Node + Express + PostgreSQL
- **Status:** approved
- **Date:** 2026-12-10
- **Rule:** The backend is Node with Express; all app data lives in PostgreSQL.
- **Why:** The user built P1 on Node + PostgreSQL + SSE and can explain it at the defense. The project sheet needs real time (SSE or WebSocket) and a relational database.
- **Rejected:** Fastify (no experience from P1); another language (no experience from P1).
- **Evidence:** no code yet; project sheet "Cerințe tehnice specifice" in README.md
- **Source:** user · confidence high

## D-002 · UI is plain HTML + JS, served by the same server
- **Status:** approved
- **Date:** 2026-12-10
- **Rule:** Pages are static HTML with plain JavaScript and CSS, served by the Express app. No front-end framework and no separate front-end build.
- **Why:** One app to build, test and deploy; the same model the user used in P1.
- **Rejected:** React / Vue / Svelte (a second app to build and deploy); server-side templates (not chosen by the user).
- **Evidence:** no code yet
- **Source:** user · confidence high

## D-003 · Web server on Render Free, database on Neon Free
- **Status:** approved
- **Date:** 2026-12-10
- **Rule:** The web service runs on Render's Free plan; PostgreSQL runs on Neon's Free plan. Nothing that must persist is written to the Render filesystem.
- **Why:** Render Free Postgres expires 30 days after creation, before the defenses on 2026-01-14 / 2026-01-21; Neon Free is permanent and costs nothing. Render Free has an ephemeral filesystem.
- **Rejected:** Render Free Postgres (expires, then deleted); a VPS (cost).
- **Evidence:** https://render.com/docs/free (Free Postgres expiry, ephemeral filesystem, spin-down after 15 min, ~1 min cold start); https://neon.com/docs/introduction/plans (Free: 1 GB/project, 100 CU-hours/month, no pause for inactivity, no scheduled backups, 6 h restore window)
- **Source:** user · confidence high
- **Owner note:** Open the live URL before the defense (cold start). Export the database by hand before delivery (no scheduled backups on Neon Free).

## D-004 · The digest is triggered by a scheduled GitHub Actions workflow
- **Status:** approved
- **Date:** 2026-12-10
- **Rule:** A scheduled workflow on `main` calls a protected server route with a secret; the digest logic runs on the server. A digest run is idempotent per period, so a delayed or repeated trigger never sends twice. The schedule avoids the start of the hour.
- **Why:** Render Free has no Cron Jobs or Background Workers (cron costs at least $1/month). An in-process scheduler does not run while the free service sleeps. The project sheet requires the digest to come from a job, grouped and without duplicates.
- **Rejected:** Render Cron Job (cost); a scheduler inside the web process (the service sleeps).
- **Evidence:** https://render.com/docs/free; https://render.com/docs/cronjobs; https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows (schedule: min. every 5 min, may be delayed or dropped under load, default branch only, disabled after 60 days without activity in public repos)
- **Source:** user · confidence high
- **Owner note:** Ask at the lab whether an external trigger counts as "the job runs on the server" (Lab 2 · A, rule 6).

## D-005 · Attachments are stored in Postgres, with a size limit
- **Status:** approved
- **Date:** 2026-12-10
- **Rule:** Uploaded attachments are stored in the database, never on the Render filesystem, and the server rejects files above a size limit.
- **Why:** The Render Free filesystem is lost on every redeploy, restart or spin-down.
- **Rejected:** local disk (ephemeral); S3 (one more service to set up).
- **Evidence:** https://render.com/docs/free (ephemeral filesystem; free services cannot attach a persistent disk)
- **Source:** user · confidence high
- **Owner note:** The exact size limit is open (Q-009); Neon Free has 1 GB per project.
