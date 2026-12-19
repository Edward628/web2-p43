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
- D-006 · Until courses exist, the role is stored on the user
- D-007 · UI copy is in Romanian; login by email and password
- D-008 · Local dev may use a non-Secure session cookie, never in production
- D-009 · Pilot course: Ingineria sistemelor de programare, office hours Wed and Thu 9–13
- D-010 · An anonymous post never reveals its author to the roles it is hidden from
- D-011 · DATABASE_URL on Render is Neon's direct connection string, with sslmode=verify-full
- D-012 · Classmates join the pilot course by invite link
- D-013 · Every question, answer and comment by a student has an anonymity level; staff posts are always named
- D-014 · Test accounts live only in a separate test course
- D-015 · Markdown reaches the page as a tree of allowed elements, never as HTML
- D-016 · An answer keeps the role its author had when writing it
- D-017 · A changed answer loses its validation; a changed anonymity level does not
- D-018 · Similar questions are found by trigrams on the normalized title, and only suggested
- D-019 · A merge is a reversible link; each question keeps its own author, level, answers and comments
- D-020 · Live updates are SSE from the one web process, and say only that something changed
- D-021 · The queue: short or priority questions pass long ones, and nobody is passed more than N times
- D-022 · The queue: called in the page only; staff run it; the duration is measured; the link goes to the one called
- D-023 · The estimated wait: the average of the latest real durations of each kind in the course
- D-024 · The answer SLA is 48 calendar hours; a question is unanswered until staff answer it or an answer is validated
- D-025 · Search is Postgres full-text search, in Romanian and without diacritics, over questions and answers, never author names
- D-026 · The professor's statistics: whole course, computed on request, aggregate counts only, never a count of distinct authors
- D-027 · Email goes out through Brevo's HTTPS API (Mailpit locally), from an outbox, and never blocks startup
- D-028 · An email names no one; answer emails go to the question's student author and followers, the digest only to students who opt in
- D-029 · Attachments: images and PDF on questions, 2 MB each, 3 at most, never with a name inside
- D-030 · Following: students only, invisible to others, and it adds the follower to the answer emails
- D-031 · Announcements: staff posts to the whole course, always named, on the course page, no email
- D-032 · A quote never carries a name, at any level
- D-033 · Export: the professor only, one JSON file, with the authors the professor may see

---

## D-001 · Stack: Node + Express + PostgreSQL
- **Status:** approved
- **Date:** 2026-12-10
- **Rule:** The backend is Node with Express; all app data lives in PostgreSQL.
- **Why:** The user built P1 on Node + PostgreSQL + SSE and can explain it at the defense. The project sheet needs real time (SSE or WebSocket) and a relational database.
- **Rejected:** Fastify (no experience from P1); another language (no experience from P1).
- **Evidence:** no code yet; project sheet "Cerințe tehnice specifice" in README.md
- **Source:** user · confidence high
- **Confirmed:** 2026-12-15

## D-002 · UI is plain HTML + JS, served by the same server
- **Status:** approved
- **Date:** 2026-12-10
- **Rule:** Pages are static HTML with plain JavaScript and CSS, served by the Express app. No front-end framework and no separate front-end build.
- **Why:** One app to build, test and deploy; the same model the user used in P1.
- **Rejected:** React / Vue / Svelte (a second app to build and deploy); server-side templates (not chosen by the user).
- **Evidence:** no code yet
- **Source:** user · confidence high
- **Confirmed:** 2026-12-15

## D-003 · Web server on Render Free, database on Neon Free
- **Status:** approved
- **Date:** 2026-12-10
- **Rule:** The web service runs on Render's Free plan; PostgreSQL runs on Neon's Free plan. Nothing that must persist is written to the Render filesystem.
- **Why:** Render Free Postgres expires 30 days after creation, before the defenses on 2026-01-14 / 2026-01-21; Neon Free is permanent and costs nothing. Render Free has an ephemeral filesystem.
- **Rejected:** Render Free Postgres (expires, then deleted); a VPS (cost).
- **Evidence:** https://render.com/docs/free (Free Postgres expiry, ephemeral filesystem, spin-down after 15 min, ~1 min cold start); https://neon.com/docs/introduction/plans (Free: 1 GB/project, 100 CU-hours/month, no pause for inactivity, no scheduled backups, 6 h restore window)
- **Source:** user · confidence high
- **Confirmed:** 2026-12-15
- **Owner note:** Open the live URL before the defense (cold start). Export the database by hand before delivery (no scheduled backups on Neon Free).

## D-004 · The digest is triggered by a scheduled GitHub Actions workflow
- **Status:** approved
- **Date:** 2026-12-10
- **Rule:** A scheduled workflow on `main` calls a protected server route with a secret; the digest logic runs on the server. A digest run is idempotent per period, so a delayed or repeated trigger never sends twice. The schedule avoids the start of the hour.
- **Why:** Render Free has no Cron Jobs or Background Workers (cron costs at least $1/month). An in-process scheduler does not run while the free service sleeps. The project sheet requires the digest to come from a job, grouped and without duplicates.
- **Rejected:** Render Cron Job (cost); a scheduler inside the web process (the service sleeps).
- **Evidence:** https://render.com/docs/free; https://render.com/docs/cronjobs; https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows (schedule: min. every 5 min, may be delayed or dropped under load, default branch only, disabled after 60 days without activity in public repos)
- **Source:** user · confidence high
- **Confirmed:** 2026-12-10
- **Owner note:** Ask at the lab whether an external trigger counts as "the job runs on the server" (Lab 2 · A, rule 6).

## D-005 · Attachments are stored in Postgres, with a size limit
- **Status:** approved
- **Date:** 2026-12-10
- **Rule:** Uploaded attachments are stored in the database, never on the Render filesystem, and the server rejects files above a size limit.
- **Why:** The Render Free filesystem is lost on every redeploy, restart or spin-down.
- **Rejected:** local disk (ephemeral); S3 (one more service to set up).
- **Evidence:** https://render.com/docs/free (ephemeral filesystem; free services cannot attach a persistent disk)
- **Source:** user · confidence high
- **Confirmed:** 2026-12-10
- **Owner note:** The exact size limit is open (Q-009); Neon Free has 1 GB per project.

## D-006 · Until courses exist, the role is stored on the user
- **Status:** approved
- **Date:** 2026-12-10
- **Rule:** `users.role` ∈ {student, assistant, professor, admin}, set only by the server (seed or admin), never read from a request body. Once courses exist, `course_members.role` replaces it for student, assistant and professor; `users.role` keeps only the admin distinction.
- **Why:** Login with 4 roles is required for Lab 2 · A; courses are out of scope for the deploy skeleton. CONTEXT.md defines student / assistant / professor as course roles.
- **Evidence:** migrations/1796916710518_init.js and migrations/1797055519137_courses.js (CHECK on users.role, course_members.role); src/auth/require-role.js; src/auth/require-member.js; test/auth.test.js (role in the login body ignored); test/roles.test.js; test/courses.test.js
- **Source:** user · confidence high
- **Confirmed:** 2026-12-15

## D-007 · UI copy is in Romanian; login by email and password
- **Status:** approved
- **Date:** 2026-12-10
- **Rule:** UI copy is in Romanian, using the bracketed terms in CONTEXT.md. Users log in with email and password.
- **Why:** The user's answer in the deploy skeleton plan (2026-12-10). CONTEXT.md already gives the Romanian term for each concept.
- **Evidence:** src/routes/auth.js (POST /api/auth/login takes email + password); docs/API.md
- **Source:** user · confidence high
- **Confirmed:** 2026-12-15

## D-008 · Local dev may use a non-Secure session cookie, never in production
- **Status:** approved
- **Date:** 2026-12-10
- **Rule:** The session cookie is always HttpOnly + Secure + SameSite=Strict, except when `DEV_INSECURE_COOKIE` is set: then `secure` is `'auto'` (Secure on https, plain on local http). If `DEV_INSECURE_COOKIE` is set together with `NODE_ENV=production`, the app refuses to start.
- **Why:** express-session sends no Secure cookie over plain http, so a local browser on `npm run dev` could not stay logged in (Q-012). The user chose option (b) with a production guard.
- **Rejected:** a local HTTPS proxy in front of the dev server (option a: one more local setup step).
- **Evidence:** src/config.js; src/app.js; test/local-dev-cookie.test.js
- **Source:** user · confidence high
- **Confirmed:** 2026-12-11

## D-009 · Pilot course: Ingineria sistemelor de programare, office hours Wed and Thu 9–13
- **Status:** approved
- **Date:** 2026-12-11
- **Rule:** The pilot runs on the course Ingineria sistemelor de programare (professor Alex Dorobantiu, ULBS). Office hours for the queue are on Wednesday and Thursday, 9:00–13:00, both in person and online. The platform sends staff nothing they did not ask for, and every statistic shown outside the platform is anonymized.
- **Why:** The professor agreed to the pilot with two conditions: „Sa nu deranjeze si sa fie rezultatele anonimizate” (INTERVIEW.md, professor 1). Office hours: „Si fizic si online,miercuri si joi de la 9:00-13:00” (professor 9). Demo before 10 January agreed (professor 14).
- **Evidence:** INTERVIEW.md, professor interview of 2026-12-11, answers 1, 9, 14
- **Source:** professor interview, approved by the user · confidence high
- **Confirmed:** 2026-12-17
- **Owner note:** "Să nu deranjeze" is read as: no unsolicited notifications or emails to staff. Ask the professor before announcing the pilot on Classroom; the announcement in the classmates' group chat needs no OK from him (the user, 2026-12-17).

## D-010 · An anonymous post never reveals its author to the roles it is hidden from
- **Status:** approved
- **Date:** 2026-12-11
- **Rule:** When a post is anonymous to staff, no role (assistant, professor or admin) can obtain its author through any path: API responses, SSE events, the digest, statistics, exports or error messages. The server enforces this; the UI only reflects it. There is no "reveal in case of abuse" exception.
- **Why:** The professor: „Daca e anonym ramane anonym” (INTERVIEW.md, professor 10). Students want to stay anonymous to the professor: S.M. 6 („Prefer sa raman anonim fata de un profesor”), P.F. 6 (anonymous to colleagues and professors), A.P. 6 („Toti pentru ca pare mai sigur”). The project sheet requires anonymity enforced on the server on every path.
- **Rejected:** letting the professor or the admin reveal the author on abuse (the professor did not want it).
- **Evidence:** INTERVIEW.md, professor 10; S.M. 6; P.F. 6; A.P. 6; src/authorship.js; test/no-leak.test.js
- **Source:** professor and colleague interviews, approved by the user · confidence high
- **Confirmed:** 2026-12-15

## D-011 · DATABASE_URL on Render is Neon's direct connection string, with sslmode=verify-full
- **Status:** approved
- **Date:** 2026-12-11
- **Rule:** The `DATABASE_URL` set on Render is Neon's direct (non-pooled, no `-pooler` in the host) connection string, with `sslmode=verify-full` and without `channel_binding`. Migrations, the seed and the app all use it. Every connection (app, seed, migrations) to a database that is not on this machine (host other than localhost / 127.0.0.1 / ::1), and every connection when `NODE_ENV=production`, uses TLS with certificate verification even when the URL has no `sslmode`; for such a database a URL with `sslmode=disable` or `no-verify` stops the process. `npm run migrate` prints one line saying whether TLS is on.
- **Why:** Neon's pooler is PgBouncer in transaction mode, which does not support session-level advisory locks, and Neon recommends a direct connection for schema migrations; `npm run migrate` (node-pg-migrate) takes an advisory lock. Neon recommends `verify-full`, and `pg` already treats `require` as `verify-full` with a warning. The first Render deploy (2026-12-11) failed with Neon's "connection is insecure": the `?sslmode=...` part was lost while the string was copied, and pg then connects without TLS. Forcing TLS in code makes the deploy independent of that copy step. The second deploy failed the same way because the first fix depended on `NODE_ENV` being exactly `production` on Render; the rule now depends on the database host, which is never local on Render.
- **Rejected:** the pooled string (migrations take a session lock); a second URL just for migrations (one more variable, not needed at this scale); relying only on `sslmode` in the URL (one copy mistake breaks the deploy).
- **Evidence:** https://neon.com/docs/connect/connection-pooling; https://neon.com/docs/connect/connect-securely; docs/DEPLOY.md; src/db.js (`connectionOptions`); scripts/migrate.js; test/db-tls.test.js
- **Source:** user, from the Part 3 plan; the TLS rule added after the first deploy failed · confidence high
- **Confirmed:** 2026-12-12

## D-012 · Classmates join the pilot course by invite link
- **Status:** approved
- **Date:** 2026-12-12
- **Rule:** An account is created only from an invite link made by the owner with a script, which also creates the pilot course and its folders. An invite belongs to one course and one role, has an expiry and a maximum number of uses, and can be revoked. The role comes from the invite, never from the request. The token is random (256 bits), only its hash is stored, and it travels after `#` in the link, so it never reaches the server logs. Staff get a separate single-use link. The classmates' link is sent only once answers work (PR 7 of the pilot plan).
- **Why:** One tap from WhatsApp or Classroom, and it cannot be guessed. There is no email provider yet. The link waits for answers because A.P. would quit without them: „As renunta daca proful nu raspunde” (INTERVIEW.md, A.P. 13).
- **Rejected:** a join code (short, so guessable; it needs its own rate limit while a classroom can share one IP); an admin page for the pilot (more screens, delays the start; its own plan later).
- **Evidence:** INTERVIEW.md, A.P. 13; scripts/course-admin.js; src/routes/register.js; migrations/1797056063306_course-invites.js; test/register.test.js; test/course-admin.test.js
- **Source:** user, pilot Q&A plan (B1, B7) · confidence high
- **Confirmed:** 2026-12-12
- **Owner note:** A link does not prove who someone is or that their email is real. Anyone it is forwarded to can join until it expires, is used up or is revoked.

## D-013 · Every question, answer and comment by a student has an anonymity level; staff posts are always named
- **Status:** approved
- **Date:** 2026-12-12
- **Rule:** Questions, answers and comments carry one of the three levels, chosen each time by the student (nothing preselected). Public: every member sees the author. Anonymous to classmates: only staff (assistants and the professor) see the author. Anonymous to the professor too: no one sees the author (D-010). Authors always recognise their own posts. Staff cannot post anonymously. One place on the server decides who sees an author, and an unknown level counts as hidden. No course response contains a user's id or email. The join page tells classmates that the app never reveals an anonymous author, but that the database stores it and the project's owner has access to the database.
- **Why:** The twist covers anonymous answers, not only questions. Without a level on comments, an anonymous asker could not reply without showing their name. With one professor, an anonymous staff post would already name the person.
- **Rejected:** a level on questions only; anonymous staff posts; keeping quiet about the owner's database access.
- **Evidence:** README.md (Twist); CONTEXT.md (Staff, Anonymity level); INTERVIEW.md, S.M. 6, P.F. 6, A.P. 6; src/authorship.js; test/authorship.test.js; test/no-leak.test.js (questions, answers and comments)
- **Source:** user, pilot Q&A plan (B2, B3, B4, B9) · confidence high
- **Confirmed:** 2026-12-15

## D-014 · Test accounts live only in a separate test course
- **Status:** approved
- **Date:** 2026-12-12
- **Rule:** The seeded test accounts and the test course are marked `is_test`. Test accounts are members of the test course only, never of the pilot course. The seed writes only test accounts and the test course, both marked `is_test`, and rows inside the test course (its folders, members and example questions with their answers), and stops without writing anything if a test email belongs to a real account.
- **Why:** The test passwords may be given to evaluators; in the pilot course, the test professor would see classmates' names. The seed runs at every start on Render, next to real pilot data.
- **Rejected:** test accounts in the pilot course.
- **Evidence:** docs/DEPLOY.md (the seed is in the start command); scripts/seed-test-accounts.js, scripts/seed-questions.js; migrations/1797055519137_courses.js; test/seed.test.js
- **Source:** user, pilot Q&A plan (B6); the user confirmed that live held only the 4 seeded accounts on 2026-12-12; example questions and a second test student: the user, 2026-12-14 · confidence high
- **Confirmed:** 2026-12-15

## D-015 · Markdown reaches the page as a tree of allowed elements, never as HTML
- **Status:** approved
- **Date:** 2026-12-12
- **Rule:** The database keeps the markdown source. The server parses it (`mdast-util-from-markdown`) into a small tree of allowed elements, and the page builds it with `createElement` and `textContent`. Raw HTML is shown as plain text, links work only with http, https and mailto, and images become links.
- **Why:** With no HTML anywhere, a post cannot inject a script; the CSP and the "no innerHTML" test stay as they are. An external image would also tell its server who read the post.
- **Rejected:** `markdown-it` with `sanitize-html` (needs `innerHTML` in the page, so a weaker test).
- **Evidence:** test/pages.test.js (no innerHTML); src/markdown.js; test/markdown.test.js
- **Source:** user, pilot Q&A plan · confidence high
- **Confirmed:** 2026-12-12

## D-016 · An answer keeps the role its author had when writing it
- **Status:** approved
- **Date:** 2026-12-12
- **Rule:** The author's course role is stored with each answer when it is written (`answers.author_role`) and never changes afterwards. It alone decides whether the answer is shown with the staff answers or with the students' ones.
- **Why:** With the current role instead, the old anonymous answers of a student who becomes an assistant would move to the staff group and point to them (D-010).
- **Rejected:** reading the role from `course_members` when the answers are shown.
- **Evidence:** migrations/1797059742959_answers.js; src/routes/answers.js; test/answers.test.js ("an answer keeps the role its author had when writing it")
- **Source:** user, from the PR 7 report · confidence high
- **Confirmed:** 2026-12-15

## D-017 · A changed answer loses its validation; a changed anonymity level does not
- **Status:** approved
- **Date:** 2026-12-12
- **Rule:** When the author changes the text of a validated answer, the validation is taken back. Changing only its anonymity level keeps the validation.
- **Why:** The professor validated the old text, not the new one.
- **Rejected:** keeping the validation after the text changes.
- **Evidence:** src/routes/answers.js; test/edit.test.js ("a new text takes the validation back")
- **Source:** user, answer to Q-016 · confidence high
- **Confirmed:** 2026-12-12

## D-018 · Similar questions are found by trigrams on the normalized title, and only suggested
- **Status:** approved
- **Date:** 2026-12-12
- **Rule:** Postgres compares titles with `pg_trgm`, after lower case and `unaccent`, within one course. At most 3 questions above the threshold are suggested. A suggestion never blocks sending a question, and nothing is merged automatically. The threshold is one named constant, 0.3 until it is calibrated on the pilot's questions (Q-005). The draft title travels in a request body and is not stored.
- **Why:** The project sheet allows TF-IDF, local embeddings or trigrams. Trigrams need no new dependency. On 10 made-up title pairs they scored 5 of 6 duplicates at 0.44 or more, but also "tema 3" / "tema 4" at 0.85, so only a person can decide.
- **Rejected:** TF-IDF (unreliable with few questions); local embeddings (a heavy dependency for Render Free).
- **Evidence:** README.md (Cerințe tehnice specifice); https://neon.com/docs/extensions/pg-extensions (pg_trgm, unaccent); src/similar.js, src/routes/similar.js, public/js/ask.js, test/similar.test.js
- **Source:** user, similar questions plan · confidence high
- **Confirmed:** 2026-12-14

## D-019 · A merge is a reversible link; each question keeps its own author, level, answers and comments
- **Status:** approved
- **Date:** 2026-12-12
- **Rule:** Staff (assistants too) merge a duplicate into an earlier question of the same course. Only a link is stored on the duplicate; nothing is moved or copied, and staff can separate it again. A link never points to a duplicate: when a question that has duplicates is merged, its duplicates follow it to the earlier question, and each can be separated later. A duplicate takes no new answers or votes and links to the earlier question; its answers still take comments, and a voter can take back a vote. The question list shows only the earlier question, with the answers and votes of its duplicates counted too, each voter once.
- **Why:** The project sheet wants the answers and each question's anonymity level kept. With a link they are kept by construction, and a wrong merge can be undone.
- **Rejected:** moving the answers to the earlier question (hard to undo, and it loses which question they answered); chains of duplicates.
- **Evidence:** README.md (Twist); CONTEXT.md (Merge, Duplicate, Staff); migrations/1797080487423_merged-questions.js, src/routes/merge.js, src/merged.js, public/js/merge.js, test/merge.test.js
- **Source:** user, similar questions plan · confidence high
- **Confirmed:** 2026-12-15

## D-020 · Live updates are SSE from the one web process, and say only that something changed
- **Status:** approved
- **Date:** 2026-12-13
- **Rule:** Live pages (the office-hours queue) subscribe to a Server-Sent Events stream served by the web process. An event says only that something changed, with no data about people; each page then reads its own view through the normal routes, which apply every rule about who sees what. The subscribers live in the process's memory, which is enough while the app runs as one instance.
- **Why:** The project sheet wants the queue in real time (SSE or WebSocket). Render Free runs one instance (D-003), so no shared broker is needed. Sending only "changed" keeps the per-role rules in one place and under the no-leak test.
- **Rejected:** WebSocket (a new dependency, and the updates go one way); Postgres LISTEN/NOTIFY (only needed with several instances); polling (not real time).
- **Evidence:** README.md (Cerințe tehnice specifice); docs/PLAN-P43.md (Bucata 4); no code yet
- **Source:** user, queue plan · confidence high
- **Confirmed:** 2026-12-15

## D-021 · The queue: short or priority questions pass long ones, and nobody is passed more than N times
- **Status:** approved
- **Date:** 2026-12-13
- **Rule:** The base order is arrival time. A short question, or one in the folder staff marked as priority, passes the long ones ahead of it, but not another short or priority one, and never a student who has already been passed N times. Every entry of the session counts, also those already called, gone or removed, so leaving or being called never moves anyone back. The order depends only on the entries, never on the clock. The values live in one place (`RULE`), so they can still change; they were proposed by the assistant (Claude), accepted by the user; the shape of the rule is from the professor's interview (Q-003).
- **Why:** The professor: „Short as jump first” and „Daca l-am mutat sa nu intarie pe cei din urma” (INTERVIEW.md, professor 7, 8). The project sheet wants a rule that is not FIFO, with a position that is stable and explainable: here a student moves back only when someone passes them, at most N times, and the page can say why.
- **Rejected:** a weighted score (harder to explain, and positions move with every recalculation).
- **Evidence:** INTERVIEW.md (professor 7, 8); README.md (Twist); src/queue-rule.js, src/routes/queue.js, test/queue-rule.test.js, test/queue.test.js
- **Source:** the shape of the rule from the professor's interview (INTERVIEW.md, professor 7, 8); the values proposed by the assistant (Claude), accepted by the user (Q-003); queue plan · confidence high
- **Confirmed:** 2026-12-14

## D-022 · The queue: called in the page only; staff run it; the duration is measured; the link goes to the one called
- **Status:** approved
- **Date:** 2026-12-13
- **Rule:** A student is told they are called only in the open page: a sound, the page title, and a browser notification if they allowed it; no Web Push. Staff (assistants and the professor) open sessions and call students. The duration of a consultation is recorded by the server, from the call to "finished"; nobody types it. The meeting link of an online session is stored on the session and shown only to the student called (and to staff).
- **Why:** Web Push would need a service worker and a new dependency; a student waiting keeps the page open. Recording the duration from the call keeps the data honest for the estimated wait (W-03).
- **Rejected:** Web Push (a new dependency); durations typed by staff.
- **Evidence:** src/routes/queue.js (staff only, called_at to finished_at, the link only to the student called), test/queue.test.js; the page: public/js/queue.js
- **Source:** user, queue plan · confidence high
- **Confirmed:** 2026-12-15

## D-023 · The estimated wait: the average of the latest real durations of each kind in the course
- **Status:** approved
- **Date:** 2026-12-14
- **Rule:** The estimated wait is, for each question ahead, the average of the latest 10 finished consultations of its kind in the course (call → „Am terminat”, each counted as at most 60 minutes), or the start value (5 min short, 15 min long) while there is none of that kind. Only the waiting student sees it, with how many real durations it comes from; staff and other students see no durations. The values live in one place (`ETA`), so they can still change.
- **Why:** The project sheet: „Timpul estimat se învață din duratele reale”. The durations are measured by the server (D-022), so the estimate stays honest; the cap keeps a forgotten „Am terminat” from inflating it.
- **Rejected:** durations typed by staff (D-022).
- **Evidence:** README.md (Twist); src/eta.js, src/routes/queue.js, public/js/queue.js, public/js/queue-text.js, test/eta.test.js, test/queue.test.js, test/page-scripts.test.js; docs/API.md
- **Source:** the method and values proposed by the assistant (Claude), accepted by the user (queue plan Q3, 2026-12-13; approved 2026-12-14); the shape of the rule from the professor's interview (Q-003) · confidence high
- **Confirmed:** 2026-12-15

## D-024 · The answer SLA is 48 calendar hours; a question is unanswered until staff answer it or an answer is validated
- **Status:** approved
- **Date:** 2026-12-14
- **Rule:** A question is unanswered while it has no answer written by staff (the role the author had when writing it, D-016) and no validated answer; an answer on one of its duplicates counts for the earlier question (D-019), and editing a question does not restart the clock. The SLA is 48 hours counted in calendar hours from when the question was asked, the weekend too. Only staff see the page of unanswered questions, oldest first; the server says when each one is due and whether it is past the SLA, and the page shows the time left or the time past it with an icon and text, never colour alone, and how many are past it. The value lives in one place (`SLA_HOURS`), the same for every question.
- **Why:** The project sheet wants the page for staff with an SLA and an indicator. Calendar hours: the professor „Raspund si raspund la orice ora” (professor 4). One value: the professor answered „Depinde de intrebare” (professor 6), so there is no rule per question to build; a value per folder only if he asks for it. For the value, the closest signal from the interviews is question 9 of the student interviews, which asks how a student wants to be told about an answer (immediately, daily or weekly), not how fast an answer must come (A.P. 9: „Maxim la doua zile dupa ce intreb”); the 48 h value follows the project sheet's example and was proposed by the assistant (Claude), accepted by the user.
- **Rejected:** working hours (the professor answers at any hour); one value per folder (nobody asked for it); counting an answer from a student (the SLA is for staff, CONTEXT.md).
- **Evidence:** README.md (Cerințe funcționale); INTERVIEW.md (professor 4, 6; A.P. 9); CONTEXT.md (SLA); src/unanswered.js, src/routes/unanswered.js, public/js/unanswered.js, public/js/unanswered-text.js, test/unanswered.test.js, test/search.test.js
- **Source:** the value proposed by the assistant (Claude), accepted by the user, M-05 plan · confidence high
- **Confirmed:** 2026-12-15

## D-025 · Search is Postgres full-text search, in Romanian and without diacritics, over questions and answers, never author names
- **Status:** approved
- **Date:** 2026-12-14
- **Rule:** Search uses Postgres full-text search with the `romanian` configuration and `unaccent` on both the text and the search words, within one course, over the titles and texts of questions and the texts of answers; not comments, and never author names. All the words must match, and a match in the title counts more than one in a text. When no question has all the words, the questions with any of them are given instead, the most words first (a word counts 2 in a title, 1 in a text or an answer, then newest first; words of 1–2 letters such as „nu” or „de” are left out here, unless the search has nothing else), and the page says „Niciun rezultat cu toate cuvintele; acestea conțin o parte din ele.”, so a sentence like „cum pornesc baza de date” still finds the questions about it. A matching duplicate shows its earlier question (D-019). A result that matched only the text of an answer says so („găsit într-un răspuns”). The filters are folder and state (all, unanswered as in D-024, with a validated answer). A search is sent on submit; an empty search, or one without any word (Postgres has no list of common words for Romanian, so „la” or „și” are searched too), gives the whole list; one over 200 characters is refused. No index until a measurement asks for one.
- **Why:** The project sheet wants full-text search with filters, and anonymity applied on the server in search too. On the local Postgres 17 (2026-12-14), „teme retea” found „Când se predă tema 3 la laboratorul de rețele?” and „docker porneste” found „Docker nu pornește…”; without `unaccent`, „retele” found nothing, and with the `simple` configuration „proiect” did not find „Proiectele”. No new dependency or migration: `unaccent` is installed (D-018).
- **Rejected:** trigrams (D-018 ranks „tema 3” against „tema 4” at 0.85); a search index or a stored search column (no need at pilot size); a search library (a new dependency).
- **Evidence:** README.md (Cerințe funcționale, Cerințe tehnice); the local test above; src/routes/questions.js, public/js/course.js, public/js/course-text.js, test/search.test.js
- **Source:** user, M-05 plan · confidence high
- **Confirmed:** 2026-12-14

## D-026 · The professor's statistics: whole course, computed on request, aggregate counts only, never a count of distinct authors
- **Status:** approved
- **Date:** 2026-12-15
- **Rule:** Only the professor of a course sees its statistics (assistants and students get 403), on a page they open themselves; nothing is stored, scheduled or sent. They cover the whole course from its start and are computed when the page asks. Three blocks: (1) topics = questions per folder, duplicates counted, every folder shown (also with 0), most first, then by name; (2) the average answer time = for each earlier question (not a duplicate) that is no longer unanswered (D-024), from when it was asked to the first answer written by staff (the role kept with the answer, D-016) or the first validated answer, on it or on one of its duplicates (D-019); the arithmetic mean (no median), always shown with how many questions it comes from and how many still wait; (3) participation = students in the course, students who joined an office hours queue at least once, and counts of questions, students' answers, comments and me-too votes. Posts shown with a staff member's name are not counted (questions and comments: public posts by members who are staff now; answers: `author_role`); votes count when the voter is a student. Never a count of distinct people who wrote posts, and never a number per person: with the names on public posts, such a count can tell who wrote an anonymous one (D-010).
- **Why:** The project sheet: „Statistici pentru profesor: ce teme generează cele mai multe întrebări, timp mediu de răspuns, participare”. The professor's conditions: „Sa nu deranjeze si sa fie rezultatele anonimizate” (INTERVIEW.md, professor 1); his answer on what statistics he wants was „Depinde” (professor 13), so the blocks follow the sheet. Folders are the topics: the sheet names them „foldere / etichete (teme, examen, logistică)”.
- **Rejected:** distinct authors over every level (one public question by Ana, one anonymous to the professor, and „1 student asked” names her); distinct authors over the public levels only (undercounts); per-student lists; a stored or scheduled statistics table (not needed at pilot size); a chart library (a new dependency; inline widths break the CSP); a median (not asked).
- **Evidence:** README.md (Cerințe funcționale, Definition of Done); INTERVIEW.md (professor 1, 13); CONTEXT.md (Folder, Professor); docs/design/mocks/DS-p43-stats.html
- **Source:** user, M-08 plan (B1 = a, B2 = professor only, B3 = folders, B4 = whole course; the assumptions accepted), 2026-12-15 · confidence high
- **Confirmed:** 2026-12-15

## D-027 · Email goes out through Brevo's HTTPS API (Mailpit locally), from an outbox, and never blocks startup
- **Status:** approved
- **Date:** 2026-12-17
- **Rule:** Every email is first a row in `email_outbox`, written in the same transaction as what caused it, and sent afterwards with `fetch`: to Brevo's HTTPS API (`BREVO_API_KEY`) in production, to Mailpit's send API (`MAILPIT_URL`, Docker) locally, to a fake transport in tests. No SMTP and no mail library. A failed send stays pending and is tried again; a row is sent at most once. When the email variables are missing the app still starts, logs one warning, and the emails wait in the outbox until they are set. An address on a reserved test domain (`.test`, `.example`, `.invalid`, `.localhost`) is never sent to: its row is marked skipped.
- **Why:** The project sheet wants the digest „pe email” and notifications on answers. Render Free blocks outbound SMTP (ports 25, 465, 587) since September 2025, so the email must go through an HTTPS API. Brevo was chosen by the user (free tier, 300 emails a day). Not blocking startup lets the code reach live before the Brevo account exists. The test accounts use reserved domains, so they never cost quota or bounce; the live proof uses the user's own account in the pilot course.
- **Rejected:** SMTP (blocked on Render Free); nodemailer (a new dependency, for SMTP only); Resend (needs a domain of our own); required variables that stop startup (the deploy would fail until the account exists).
- **Evidence:** https://render.com/changelog/free-web-services-will-no-longer-allow-outbound-traffic-to-smtp-ports; https://render.com/articles/can-i-send-email-over-smtp-from-render; https://developers.brevo.com/docs/send-a-transactional-email.md
- **Source:** user, M-07 plan, with the changes 1 and 2 of 2026-12-17 · confidence high
- **Confirmed:** 2026-12-17

## D-028 · An email names no one; answer emails go to the question's student author and followers, the digest only to students who opt in
- **Status:** approved
- **Date:** 2026-12-17
- **Rule:** An email never contains a person's name or email address other than the recipient's own address in the To field: it says what changed (question titles, how many new answers, links) and the page shows the rest under the usual rules. When an answer is posted, the question's author and the students who follow it (D-030) get an email if they are a student in that course, the answer is not their own, and their setting `notify_answers` is on (on by default). Editing an answer sends nothing. Answers not yet sent to one person go in one email. The digest (daily or weekly) goes only to students who turned it on (`digest`, off by default); staff get no email. A student's digest lists the new questions of the courses where they are a student, except their own and duplicates; it counts the new answers to their own questions only when their answer emails are off, so nothing is told twice. The settings page shows the "no emails" note only to someone who is staff in every course of theirs; someone in no course yet sees the form.
- **Why:** D-010 and the twist (W-04): an anonymous answer sent in a digest or notification must not reveal its author, and an email cannot be taken back. D-009: staff get nothing they did not ask for. Q-013: the professor „Nu prefer rezumate” (INTERVIEW.md, professor 12). Students want to know about an answer soon: „Aș vrea să știu imediat” (P.F. 9), „Preferabil, cat mai repede” (S.M. 9), „Imediat sau în acea zi” (B.L. 9); M.P. prefers weekly (M.P. 9), hence the setting.
- **Rejected:** names in emails (one more path that can leak an author); emails to staff; notifying the voters of „și eu vreau să știu” (not chosen); an in-app notification list (not chosen).
- **Evidence:** README.md (Cerințe funcționale, twist); INTERVIEW.md (professor 1, 12; P.F. 9, S.M. 9, B.L. 9, M.P. 9)
- **Source:** user, M-07 plan, 2026-12-17; the digest contents and the staff note: the user, after N2 and N3, 2026-12-17 · confidence high; the followers: the user, M-02 plan, 2026-12-17
- **Confirmed:** 2026-12-17

## D-029 · Attachments: images and PDF on questions, 2 MB each, 3 at most, never with a name inside
- **Status:** approved
- **Date:** 2026-12-17
- **Rule:** Only the author of a question adds or removes its attachments (not on answers or comments, not on a duplicate), at most 3, each at most 2 MB. Accepted types are PNG, JPEG, GIF, WebP and PDF, decided from the file's first bytes, never from its name or the browser's header. The original file name is never stored: files are named `atasament-<n>.<ext>`. Image metadata (EXIF, XMP, text chunks, comments) is removed on the server; in a PDF, these are blanked with spaces of the same length: Author and Creator; Title, Subject and Keywords of the document information (/Info of every revision, not bookmarks); the author (/T) of every annotation or comment (not of a form field, where /T is the field's name); and their XMP copies (dc:creator, dc:title, dc:description, dc:subject, xmp:CreatorTool, pdf:Author, pdf:Keywords). A PDF where any of them cannot be blanked for sure (for example inside a compressed stream, an encrypted file, or a value the server cannot read) is refused with the message of the mock (DS-p43-ask, pdf-refused), never stored with the name. The blanking is tested on PDFs made here: a LibreOffice export (also as PDF/A, and one with a comment), a Chromium print to PDF, and PDFs the tests build with these fields in a compressed object stream and in a compressed XMP stream; no Word or Google Docs PDF was tested. Files are served only to the course's members, with the type decided at upload, `nosniff` and a private cache; images inline, PDFs as downloads. The form warns that a PDF's text can still name its author; the text itself, and a comment's text, are not changed.
- **Why:** The project sheet: „Întrebări cu … atașamente”. D-005: in Postgres, with a limit; Q-009 answered by the user: 2 MB. The twist: a file attached to an anonymous question must not reveal its author, and file names (`Popescu_Ana_tema3.pdf`) and document properties commonly do. Storage: Neon Free has 1 GB per project (since October 2026, up from 0.5 GB); at 3 × 2 MB = 6 MB per question, about 170 questions with full attachments would fill it on their own, enough for a pilot of at least 20 questions.
- **Rejected:** a multipart library (a new dependency; the raw body parser of Express is enough); keeping original names; rejecting PDFs on anonymous questions (it blocks the main use, assignment sheets); SVG and HTML (they run scripts).
- **Evidence:** README.md (Cerințe funcționale, twist); https://neon.com/faqs/free-plan-limits-and-quotas; https://neon.com/docs/changelog/2026-10-02
- **Source:** user, M-02 plan, with conditions 1 and 2, 2026-12-17 · confidence high; the PDFs tested and the refusal: the user, 2026-12-19 (no real Word or Google Docs PDFs); Title, Subject, Keywords and annotation authors: the user, Q-017, 2026-12-19
- **Confirmed:** 2026-12-19

## D-030 · Following: students only, invisible to others, and it adds the follower to the answer emails
- **Status:** approved
- **Date:** 2026-12-17
- **Rule:** A student member can follow a question of their course and stop following it; not their own question (they already get its emails) and not a duplicate (they follow the earlier question; nobody is moved automatically on a merge). Staff cannot follow: they see every waiting question on the page of unanswered questions. Who follows, and how many, is never shown to anyone; the viewer sees only whether they follow. Following adds the follower to the answer emails (D-028).
- **Why:** The project sheet: „urmărire” (M-02). The user chose answer emails as what following gives.
- **Rejected:** voters as automatic followers (D-028); a list of followed questions (not chosen).
- **Evidence:** README.md (Cerințe funcționale)
- **Source:** user, M-02 plan, 2026-12-17 · confidence high
- **Confirmed:** 2026-12-17

## D-031 · Announcements: staff posts to the whole course, always named, on the course page, no email
- **Status:** approved
- **Date:** 2026-12-17
- **Rule:** The professor and assistants post announcements to their course, in markdown (D-015); they are always shown with the author's name (D-013), which comes only from `describeAuthors` (PATTERN-003). Every member sees them on the course page, newest first: the latest 3, then „Vezi toate (N)”. Only an announcement's own author edits or deletes it; deleting asks for confirmation. No email is sent (D-009).
- **Why:** The project sheet: „Cursuri cu membri …, anunțuri” (M-01). The user chose the course page only.
- **Rejected:** email per announcement, opt-in or for everyone (not chosen).
- **Evidence:** README.md (Cerințe funcționale); CONTEXT.md (Announcement)
- **Source:** user, M-02 plan, 2026-12-17 · confidence high
- **Confirmed:** 2026-12-17

## D-032 · A quote never carries a name, at any level
- **Status:** approved
- **Date:** 2026-12-19
- **Rule:** „Citează” on an answer or a comment copies its text as a markdown quote with an absolute link to the answer, and never the author's name, whatever the level and whoever quotes: also for a public post, also when the person quoting sees the name. The quote is built in the page from the tree it already shows (D-015); nothing is stored and the server adds nothing. The question itself is not quoted.
- **Why:** The twist (W-04): an anonymous post quoted in another thread must not reveal its author. The person quoting may see a name that the readers of the other thread may not (e.g. the professor quotes an answer anonymous to classmates in an announcement); the copy cannot know where it will be pasted. Students: „Mi-as simti intimitatea incalcata” (INTERVIEW.md, S.M. 7), „nu aș mai pune întrebări vreodată la acel curs” (P.F. 7).
- **Rejected:** the name for public posts only (not chosen); a quote stored as a reference and rendered with the author for each reader (a new table and syntax, and a name out of its context).
- **Evidence:** README.md (twist); INTERVIEW.md (S.M. 7, P.F. 7)
- **Source:** user, W-04 plan, 2026-12-19 · confidence high
- **Confirmed:** 2026-12-19

## D-033 · Export: the professor only, one JSON file, with the authors the professor may see
- **Status:** approved
- **Date:** 2026-12-19
- **Rule:** The professor of a course downloads it as one JSON file from the statistics page: its questions, answers and comments, with author fields only from `describeAuthors` with the professor as the viewer (PATTERN-003), so the export never shows more than the professor already sees in the app; attachments by their generic names, without the files. Assistants, students and admins cannot export. No other format.
- **Why:** The twist (W-04) and the technical requirement (T-01): anonymity enforced on every path, export included (D-010). The statistics page is already the professor's alone (D-026).
- **Rejected:** assistants exporting; CSV or a readable Markdown/HTML file (not chosen; answers and comments nest under questions); an export with the database's author ids (it would bypass D-010).
- **Evidence:** README.md (twist, Cerințe tehnice); D-010; D-026
- **Source:** user, W-04 plan, 2026-12-19 · confidence high
- **Confirmed:** 2026-12-19

