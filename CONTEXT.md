# CONTEXT — web2-p43 vocabulary

<!-- graffino-agentic:begin v1 -->
> The approved terms for this project. Use each term exactly as defined, in the part
> of speech given. Never swap in a synonym; never use a word on an _Avoid_ line.
<!-- graffino-agentic:end -->

Terms come from the P43 project sheet. Romanian term in brackets, as used in the UI.

**Course** (noun) — one real course with its members; every question belongs to one course. [curs]
_Avoid_: class, subject

**Member** (noun) — a user enrolled in a course with one role: student, assistant or professor. [membru]
_Avoid_: participant

**Student** (noun) — the member role of someone taking the course. [student]

**Assistant** (noun) — the staff role of a teaching assistant in the course. [asistent]

**Professor** (noun) — the staff role of the professor who runs the course. [profesor]

**Staff** (noun) — the assistants and the professor of a course. [staff]
_Avoid_: teachers, admins

**Admin** (noun) — the platform-wide role that manages courses and users; not a course role. [admin]
_Avoid_: superuser

**Folder** (noun) — a label that groups questions in a course, e.g. homework, exam, logistics. [folder / etichetă]
_Avoid_: category, tag

**Announcement** (noun) — a post from staff to the whole course; not a question. [anunț]
_Avoid_: news, notice

**Quote** (noun) — an answer or a comment copied as markdown into another post, with a link back and never the author's name (D-032). [citat]

**Question** (noun) — a post by a member asking something, written in markdown, with an anonymity level. [întrebare]
_Avoid_: thread, topic, ticket

**Answer** (noun) — a reply to a question, from a student or from staff, shown separately. [răspuns]
_Avoid_: reply, response

**Validated answer** (noun) — an answer the professor marked as correct. [răspuns validat]
_Avoid_: accepted answer, best answer

**Comment** (noun) — a short note on an answer. [comentariu]
_Avoid_: reply

**Me-too vote** (noun) — a member's signal "I want to know too" on a question. [și eu vreau să știu]
_Avoid_: like, upvote

**Attachment** — an image or PDF the author of a question adds to it, at most 3; named `atasament-<n>`, never by its original name, with no author inside (D-029). [atașament]

**Follow** (verb) — a student asks for the answer emails of someone else's question; nobody sees who follows. [urmărește]
_Avoid_: subscribe, watch

**Anonymity level** (noun) — who may see a post's author: public, anonymous to classmates, or anonymous to the professor too. [nivel de anonimat]
_Avoid_: privacy setting

**Duplicate** (noun) — a question that asks the same thing as an earlier one. [duplicat]
_Avoid_: copy, repeat

**Merge** (verb) — staff join a duplicate into an earlier question, keeping all answers and each question's anonymity level. [fuziune]
_Avoid_: combine, delete

**SLA** (noun) — the time within which staff should answer a question. [SLA de răspuns]
_Avoid_: deadline

**Office hours session** (noun) — a time the professor opens, in person or online, when students line up with a subject. [sesiune de consultații]
_Avoid_: meeting, appointment

**Queue** (noun) — the ordered list of students waiting in an office hours session; not first-come-first-served. [coadă]
_Avoid_: waitlist, line

**Priority rule** (noun) — the rule agreed with the professor that orders the queue. [regulă de prioritate]
_Avoid_: algorithm, score

**Estimated wait** (noun) — the time a student is told to wait, learned from real session durations. [timp estimat]
_Avoid_: ETA

**Digest** (noun) — a daily or weekly email that groups new activity, sent by a job. [digest]
_Avoid_: newsletter, summary

**Export** (noun) — the course's questions, answers and comments in one JSON file, downloaded by the professor, with the authors as the professor sees them in the app (D-033). [export]
_Avoid_: backup, dump (the owner's `pg_dump` of the database is a different thing)

**Pilot** (noun) — the real run of the platform on one course, at least 2 weeks, with at least 15 classmates. [pilot]
_Avoid_: test run, beta
