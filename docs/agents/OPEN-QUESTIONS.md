# Open questions — web2-p43

<!-- graffino-agentic:begin v1 -->
> Unknowns. Work that depends on an open question is out of scope until it is
> answered. Only the user answers; an agent never answers by guessing. An agent may
> write a `Proposed answer` the evidence supports; the question stays
> `investigating` until the user confirms it.
> Answered entries stay, with the answer and date, and usually become a D- or PATTERN-.
<!-- graffino-agentic:end -->

## Index
- Q-001 · Which real course and professor run the pilot? · _answered_
- Q-002 · Which stack (language, framework) do we build with? · _answered_
- Q-003 · What is the queue priority rule, agreed with the professor? · _answered_
- Q-004 · What is the answer SLA? · _answered_
- Q-005 · What is the similarity threshold?
- Q-006 · Does the professor hold office hours during the pilot, and when? · _answered_
- Q-007 · Can staff ever see the author of a post marked anonymous to the professor? · _answered_
- Q-008 · Where do we host the app, its job and the attachments? · _answered_
- Q-009 · What is the attachment size limit? · _answered_
- Q-010 · Does a scheduled GitHub Actions trigger count as "the job runs on the server"?
- Q-011 · Remove the temporary probe routes in the courses plan · _answered_
- Q-012 · How do we log in locally over plain http, given the Secure session cookie? · _answered_
- Q-013 · Who gets the digest, given that the professor does not want summaries? · _answered_
- Q-014 · Who is staff on the pilot course besides the professor?
- Q-015 · Should the login page send a logged-in user to home?
- Q-016 · Does an answer stay validated after its author changes the text? · _answered_
- Q-017 · What about names in a PDF outside its author fields? · _answered_

---

## Q-001 · Which real course and professor run the pilot?
- **Status:** answered 2026-12-11
- **Blocks:** the pilot (DoD: ≥2 weeks, ≥20 real questions, ≥15 classmates), seed data, folders.
- **Who answers:** the professor (interview on 2026-12-11, backup professor on 2026-12-11).
- **Answer:** Ingineria sistemelor de programare, professor Alex Dorobantiu, who agreed to the pilot (INTERVIEW.md, professor 1).
- **Recorded as:** D-009

## Q-002 · Which stack (language, framework) do we build with?
- **Status:** answered 2026-12-10
- **Blocks:** AGENTS.md section 2 commands, CI, Docker Compose, the first /plan.
- **Who answers:** user.
- **Answer:** Node + Express + PostgreSQL; UI in plain HTML + JS served by the same server.
- **Recorded as:** D-001, D-002

## Q-003 · What is the queue priority rule, agreed with the professor?
- **Status:** answered 2026-12-14
- **Blocks:** the queue twist (non-FIFO priority, stable and explainable position).
- **Who answers:** the professor's interview (the shape of the rule); the values proposed by the assistant (Claude), accepted by the user.
- **Note:** in INTERVIEW.md, S.M. (11) and P.F. (11) prefer first come, first served; M.P. (11) prefers short questions first; B.L. (11) raises no-shows. The project sheet requires a rule that is not FIFO.
- **Partial answer (2026-12-11):** the professor: short questions jump ahead („Short as jump first”, professor 7), but moving someone must not delay those at the back too much („Daca l-am mutat sa nu intarie pe cei din urma”, professor 8). Still open: who marks a question as short (the student, staff, or a length rule), and the maximum delay a student can get from others jumping ahead.
- **Values (proposed by the assistant (Claude), accepted by the user, 2026-12-13; final 2026-12-14, D-021, `RULE`):** the student marks short or long when joining, and staff can change it; N = 2 (nobody is passed more than twice); a second visit in the same session joins at the back as a new arrival; the priority subject is one course folder, marked by staff, and passes like a short question; staff can mark a student called and absent for 5 minutes as not come („Nu a venit”), which removes them, and they can join again as new; estimated wait with no history: 5 min short, 15 min long; other students see only their own position and how many are ahead, staff see names and subjects.
- **Values for the estimated wait (proposed by the assistant (Claude), accepted by the user, 2026-12-13; final 2026-12-14, D-023, `ETA`):** per kind, the average of the latest 10 finished consultations of the course (call → „Am terminat”); the start value (5 / 15 min) only while there is none of that kind; a duration over 60 minutes counts as 60 (it stays stored as measured).
- **Answer (2026-12-14):** the shape of the rule comes from the professor's interview (short questions jump ahead, professor 7; without delaying those at the back too much, professor 8); the values were proposed by the assistant (Claude), accepted by the user, from that interview and from the students' (M.P. 11: short first; B.L. 11: no-shows). There will be no more questions to the professor. Every value stays in one place (`RULE`, `ETA`), so it can still change.
- **Recorded as:** D-021, D-022, D-023

## Q-004 · What is the answer SLA?
- **Status:** answered 2026-12-14
- **Blocks:** the "unanswered questions" page and its indicator.
- **Who answers:** the professor. The project sheet gives 48h only as an example.
- **Note (2026-12-11):** the professor answered „Depinde de intrebare” (professor 6), so no single value yet.
- **Answer (2026-12-14):** 48 hours, in calendar hours from when the question was asked, the same for every question (`SLA_HOURS`). The professor gave no value; the closest signal from the interviews is question 9 of the student interviews, which asks how a student wants to be told about an answer (immediately, daily or weekly), not how fast an answer must come (A.P. 9: „Maxim la doua zile dupa ce intreb”); the 48 h value follows the project sheet's example and was proposed by the assistant (Claude), accepted by the user. Calendar hours: „Raspund si raspund la orice ora” (professor 4).
- **Recorded as:** D-024

## Q-005 · What is the similarity threshold?
- **Status:** open
- **Blocks:** T-02 and DoD-3 (REQUIREMENTS.md), not the build: it starts with 0.3 (D-018).
- **Who answers:** user, calibrated on real pilot questions (project sheet).
- **Note (2026-12-12):** the user: 0.3, the default of `pg_trgm`, until the calibration. The calibration also records which real duplicates were missed, and why.

## Q-006 · Does the professor hold office hours during the pilot, and when?
- **Status:** answered 2026-12-11
- **Blocks:** running the queue in a real session (DoD, "if one existed").
- **Who answers:** the professor.
- **Answer:** Wednesday and Thursday, 9:00–13:00, in person and online (INTERVIEW.md, professor 9).
- **Recorded as:** D-009

## Q-007 · Can staff ever see the author of a post marked anonymous to the professor?
- **Status:** answered 2026-12-11
- **Blocks:** what "staff sees the author only at the allowed level" means for each role.
- **Who answers:** the professor.
- **Answer:** No. „Daca e anonym ramane anonym” (INTERVIEW.md, professor 10).
- **Recorded as:** D-010

## Q-008 · Where do we host the app, its job and the attachments?
- **Status:** answered 2026-12-10
- **Blocks:** deploy, the digest job (must run on the server), persistent attachment storage.
- **Who answers:** user, after checking the provider's current limits.
- **Answer:** Web on Render Free, database on Neon Free, digest triggered by a scheduled GitHub Actions workflow, attachments in Postgres.
- **Recorded as:** D-003, D-004, D-005

## Q-009 · What is the attachment size limit?
- **Status:** answered 2026-12-17
- **Blocks:** the upload route and its validation (D-005).
- **Who answers:** user. Neon Free has 1 GB of storage per project.
- **Answer:** 2 MB per file, at most 3 per question.
- **Recorded as:** D-029

## Q-010 · Does a scheduled GitHub Actions trigger count as "the job runs on the server"?
- **Status:** open
- **Blocks:** confidence that D-004 meets Lab 2 · A, rule 6.
- **Who answers:** the lab instructor.

## Q-011 · Remove the temporary probe routes in the courses plan
- **Status:** answered 2026-12-10
- **Blocks:** the courses plan must delete src/routes/role-probes.js and its tests, and replace the role matrix with real routes.
- **Who answers:** user.
- **Answer:** "Remove them in the courses plan, so they don't stay as dead code."

## Q-012 · How do we log in locally over plain http, given the Secure session cookie?
- **Status:** answered 2026-12-10
- **Blocks:** logging in from a browser on `npm run dev` (http://localhost:3000) for Part 3 (pages). express-session sends a `Secure` cookie only when the request is HTTPS (directly or via `X-Forwarded-Proto`), so on plain local http the login answers 200 but sets no cookie. Tests and curl work by sending `X-Forwarded-Proto: https`.
- **Who answers:** user.
- **Proposed answer:** none yet. Options seen: a local HTTPS proxy in front of the dev server; or `cookie.secure: 'auto'` only when an explicit local-dev variable is set (production stays `Secure`). Either changes the approved cookie rule for local use, so it needs the user's choice.
- **Answer:** option (b): `cookie.secure: 'auto'` only when an explicit local-dev variable is set; the app refuses to start if that variable is set with `NODE_ENV=production`.
- **Recorded as:** D-008

## Q-013 · Who gets the digest, given that the professor does not want summaries?
- **Status:** answered 2026-12-17
- **Blocks:** the digest job (D-004) and its recipients.
- **Who answers:** user.
- **Answer:** students who turn it on; staff get none (the user, M-07 plan).
- **Recorded as:** D-028

## Q-014 · Who is staff on the pilot course besides the professor?
- **Status:** open
- **Blocks:** seeding the assistant role on the pilot course; what an assistant may do compared with the professor.
- **Who answers:** the professor. In the interview: „Nu pot sa raspund la intrebare” (INTERVIEW.md, professor 2).
- **Note (2026-12-12):** the user: the pilot starts with the professor only. An assistant, if there is one, sees authors like the professor does (D-013).

## Q-015 · Should the login page send a logged-in user to home?
- **Status:** open
- **Blocks:** what `/login.html` does when a session already exists (today it shows the form; logging in again replaces the session).
- **Who answers:** user; it needs a mock state (DS-p43-login) if the answer is yes.
- **Recorded:** 2026-12-11, from the Part 3 plan (no mock showed it).

## Q-016 · Does an answer stay validated after its author changes the text?
- **Status:** answered 2026-12-12
- **Blocks:** nothing.
- **Who answers:** user.
- **Answer:** no. A changed text loses the validation; changing only the anonymity level keeps it.
- **Recorded as:** D-017

## Q-017 · What about names in a PDF outside its author fields?
- **Status:** answered 2026-12-19
- **Blocks:** nothing built; D-029 blanks only Author, Creator and the XMP creator.
- **Who answers:** user.
- **Context (2026-12-19, from the attachments build):** a PDF can carry a name elsewhere: the title (Chromium copies the page title, e.g. „Tema 3 Popescu Ana”; LibreOffice the document title), the author of each comment (`/T` on comment annotations, when an editor exports its comments), and the text itself. Today these stay; the form warns only about the text. Options: blank the title and comment authors too, refuse PDFs that have comments, or keep the warning only.
- **Answer:** blank the PDF Title, Subject and Keywords too, and the author (/T) of any annotation or comment, with the same rule: if any of them cannot be blanked for sure (e.g. inside a compressed stream), refuse the file. Keep the warning for the text itself.
- **Recorded as:** D-029
