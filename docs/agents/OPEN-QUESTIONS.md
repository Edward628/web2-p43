# Open questions — web2-p43

<!-- graffino-agentic:begin v1 -->
> Unknowns. Work that depends on an open question is out of scope until it is
> answered. Only the user answers; an agent never answers by guessing. An agent may
> write a `Proposed answer` the evidence supports; the question stays
> `investigating` until the user confirms it.
> Answered entries stay, with the answer and date, and usually become a D- or PATTERN-.
<!-- graffino-agentic:end -->

## Index
- Q-001 · Which real course and professor run the pilot?
- Q-002 · Which stack (language, framework) do we build with? · _answered_
- Q-003 · What is the queue priority rule, agreed with the professor?
- Q-004 · What is the answer SLA?
- Q-005 · What is the similarity threshold?
- Q-006 · Does the professor hold office hours during the pilot, and when?
- Q-007 · Can staff ever see the author of a post marked anonymous to the professor?
- Q-008 · Where do we host the app, its job and the attachments? · _answered_
- Q-009 · What is the attachment size limit?
- Q-010 · Does a scheduled GitHub Actions trigger count as "the job runs on the server"?

---

## Q-001 · Which real course and professor run the pilot?
- **Status:** open
- **Blocks:** the pilot (DoD: ≥2 weeks, ≥20 real questions, ≥15 classmates), seed data, folders.
- **Who answers:** the professor (interview on 2026-12-10, backup professor on 2026-12-11).

## Q-002 · Which stack (language, framework) do we build with?
- **Status:** answered 2026-12-10
- **Blocks:** AGENTS.md section 2 commands, CI, Docker Compose, the first /plan.
- **Who answers:** user.
- **Answer:** Node + Express + PostgreSQL; UI in plain HTML + JS served by the same server.
- **Recorded as:** D-001, D-002

## Q-003 · What is the queue priority rule, agreed with the professor?
- **Status:** open
- **Blocks:** the queue twist (non-FIFO priority, stable and explainable position).
- **Who answers:** the professor.
- **Proposed answer:** none. Note: in INTERVIEW.md, S.M. (11) and P.F. (11) prefer first come, first served; M.P. (11) prefers short questions first; B.L. (11) raises no-shows. The project sheet requires a rule that is not FIFO.

## Q-004 · What is the answer SLA?
- **Status:** open
- **Blocks:** the "unanswered questions" page and its indicator.
- **Who answers:** the professor. The project sheet gives 48h only as an example.

## Q-005 · What is the similarity threshold?
- **Status:** open
- **Blocks:** duplicate detection while writing a question.
- **Who answers:** user, calibrated on real pilot questions (project sheet).

## Q-006 · Does the professor hold office hours during the pilot, and when?
- **Status:** open
- **Blocks:** running the queue in a real session (DoD, "if one existed").
- **Who answers:** the professor.

## Q-007 · Can staff ever see the author of a post marked anonymous to the professor?
- **Status:** open
- **Blocks:** what "staff sees the author only at the allowed level" means for each role.
- **Who answers:** the professor.

## Q-008 · Where do we host the app, its job and the attachments?
- **Status:** answered 2026-12-10
- **Blocks:** deploy, the digest job (must run on the server), persistent attachment storage.
- **Who answers:** user, after checking the provider's current limits.
- **Answer:** Web on Render Free, database on Neon Free, digest triggered by a scheduled GitHub Actions workflow, attachments in Postgres.
- **Recorded as:** D-003, D-004, D-005

## Q-009 · What is the attachment size limit?
- **Status:** open
- **Blocks:** the upload route and its validation (D-005).
- **Who answers:** user. Neon Free has 1 GB of storage per project.

## Q-010 · Does a scheduled GitHub Actions trigger count as "the job runs on the server"?
- **Status:** open
- **Blocks:** confidence that D-004 meets Lab 2 · A, rule 6.
- **Who answers:** the lab instructor.
