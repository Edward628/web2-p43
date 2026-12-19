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
- `400 {"error":"bad_request"}`: body not JSON, email / password missing, empty or
  not a string, or a NUL character in the email.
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

### GET /api/me/notifications
My email settings (D-028): emails about answers to my questions, and the digest.
- `200 {"notifyAnswers":boolean,"digest":"off"|"daily"|"weekly"}`; with nothing
  saved yet, the defaults `{"notifyAnswers":true,"digest":"off"}`.
- `401 {"error":"unauthorized"}` without a session.

### PUT /api/me/notifications
Body `{"notifyAnswers":boolean,"digest":"off"|"daily"|"weekly"}`, both required.
Answer emails go only to students; staff can save the settings, but get no email.
- `204` saved. `400 {"error":"bad_request"}` for a missing or wrong value.
- `401 {"error":"unauthorized"}` without a session.

### POST /api/jobs/digest
The digest job (D-004), called by the scheduled workflow `.github/workflows/digest.yml`.
Header `Authorization: Bearer <DIGEST_JOB_SECRET>`; no body. Logs the daily and weekly
periods that ended (once per person, kind and period), queues an email for those with
something new, and sends every pending email when mail is set (D-027).
- `200 {"queued":number,"mail":boolean}`: counts only, never people.
- `401 {"error":"unauthorized"}` without the secret or with a wrong one.
- `503 {"error":"not_configured"}` when the server has no `DIGEST_JOB_SECRET`.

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

### GET /api/courses/:courseId/questions
The questions of the course, without the duplicates (D-019), filtered (D-025):
- `?folder=<id>` keeps one folder.
- `?state=unanswered`: no answer written by staff and no validated answer, on the question
  or on one of its duplicates (D-024); `?state=validated`: with a validated answer.
- `?q=<text>`, at most 200 characters: full-text search, in Romanian and without diacritics,
  over the titles and texts of questions and the texts of answers, never author names. A
  matching duplicate gives its earlier question. The best match comes first, a match in a
  title before one in a text. Text without any word (empty, spaces, punctuation) gives the
  whole list. Without `q` the list is newest first.
- `200 {"questions":[{"id","title","folderId","createdAt","mine","author","anonymity"}]}`;
  with a search each question also has `"foundInAnswer"`: `true` when only the text of an
  answer matched, and the answer has `"words"`: `"all"` when the results have every word,
  `"some"` when no question had them all and these have some of them, the most words first
  (a word counts 2 in a title, 1 in a text or an answer; words of 1–2 letters are left out
  there, unless the search has nothing else).
- `400 {"error":"bad_request"}`: `folder` is not an id, `state` is not one of the two, or
  `q` is repeated or longer than 200 characters.

**Author fields**, on every post (D-010, D-013), decided in one place on the server:

| Who asks | `mine` | `author` | `anonymity` |
|---|---|---|---|
| the author | `true` | `null` | the level |
| someone who may see the author | `false` | `{"displayName"}` | the level |
| anyone else | `false` | `null` | `null` |

The levels: `public` (every member sees the author), `anonymous_to_classmates` (only the
assistants and the professor), `anonymous_to_professor` (no one). No answer has the id
or the email of an author.

### POST /api/courses/:courseId/questions
Body: `{"title": string, "body": string, "folderId": number, "anonymity": string}`. Any
other field is ignored; the author is the signed-in member.
- `201 {"question":{"id"}}`
- `400 {"error":"bad_request"}`: title not 1 to 150 characters, body (markdown) not 1 to
  10,000, a folder that is not in this course, or, for a student, a missing or unknown
  level. There is no default level.
- `400 {"error":"staff_not_anonymous"}`: staff posts are always public; staff may leave
  `anonymity` out.

### POST /api/courses/:courseId/questions/similar
Questions of the course like the one being written (D-018). Body: `{"title": string}`,
with the same rules as for a question. The title is not stored. Optional `"before": id`:
only questions earlier than that one, for merging. For a similar duplicate the earlier
question is given (D-019).
- `200 {"questions":[{"id","title","answerCount","validated"}]}`: at most 3, the most
  similar first. Nothing about the authors.
- `400 {"error":"bad_request"}`: no valid title, or `before` is not an id.

### GET /api/courses/:courseId/questions/:questionId
- `200 {"question":{...as in the list, "body":[node]},"following":boolean,"attachments":[{"number","name","mime","size"}]}`;
  `following`: I follow the question (D-030); nobody learns who else does. `attachments`:
  its files, by number (1–3), named `atasament-<number>.<ext>`, `size` in bytes (D-029).
- `404 {"error":"not_found"}`: no such question in this course.

### GET /api/courses/:courseId/questions/:questionId/answers
The answers of the question, oldest first.
- `200 {"answers":[{"id","createdAt","authorRole","validated","mine","author","anonymity","body":[node]}]}`.
  `authorRole` is the author's course role when they wrote the answer; `validated` says
  whether the professor marked it as correct; the author fields are the ones above.
- `404 {"error":"not_found"}`: no such question in this course.

### POST /api/courses/:courseId/questions/:questionId/answers
Body: `{"body": string, "anonymity": string}`, with the same rules as for a question. Any
other field is ignored.
- `201 {"answer":{"id"}}`
- `400 {"error":"bad_request"}`, `400 {"error":"staff_not_anonymous"}`: as for a question.
- `404 {"error":"not_found"}`: no such question in this course.
- `409 {"error":"merged"}`: the question is a duplicate; answer the earlier one (D-019).

### PUT and DELETE /api/courses/:courseId/questions/:questionId/answers/:answerId/validation
PUT marks the answer as validated, DELETE takes it back. Several answers can be validated.
- `204`, also when nothing changes.
- `403 {"error":"forbidden"}`: not the professor of the course.
- `404 {"error":"not_found"}`: no such answer to this question.

### GET /api/courses/:courseId/answer-counts
For the question list: the questions of the course that have answers. The answers of a
duplicate count for the earlier question (D-019).
- `200 {"answerCounts":[{"questionId","count","validated"}]}`; `validated`: at least one
  answer is validated.

### GET /api/courses/:courseId/questions/:questionId/comments
The comments on all the answers of the question, oldest first.
- `200 {"comments":[{"id","answerId","createdAt","mine","author","anonymity","body":string}]}`.
  A comment is plain text, not a tree; the author fields are the ones above.
- `404 {"error":"not_found"}`: no such question in this course.

### POST /api/courses/:courseId/questions/:questionId/answers/:answerId/comments
Body: `{"body": string, "anonymity": string}`, with the same rules as for a question, but at
most 1,000 characters. Any other field is ignored.
- `201 {"comment":{"id"}}`
- `400 {"error":"bad_request"}`, `400 {"error":"staff_not_anonymous"}`: as for a question.
- `404 {"error":"not_found"}`: no such answer to this question.

### PUT and DELETE /api/courses/:courseId/questions/:questionId/vote
PUT adds my "Și eu vreau să știu" vote, DELETE takes it back; one vote per member.
- `200 {"vote":{"count":number,"mine":boolean}}`, also when nothing changes.
- `403 {"error":"own_question"}`: nobody votes on their own question.
- `409 {"error":"merged"}`: PUT on a duplicate; the vote goes to the earlier question.
- DELETE on an earlier question takes back my votes on its duplicates too.
- `404 {"error":"not_found"}`: no such question in this course.

### GET /api/courses/:courseId/announcements
The announcements of the course, newest first (D-031). They are always named (D-013).
- `200 {"announcements":[{"id","createdAt","authorRole","mine","author","anonymity":"public"|null,"body":[node]}]}`;
  the author fields as for an answer (my own: `mine`, `author` null).

### POST /api/courses/:courseId/announcements
Body: `{"body": string}`, markdown, 1 to 10,000 characters. Any other field is ignored.
No email is sent (D-009).
- `201 {"announcement":{"id"}}`
- `400 {"error":"bad_request"}`: the text is missing, empty or too long.
- `403 {"error":"staff_only"}`: students do not post announcements.

### GET /api/courses/:courseId/announcements/:announcementId/source
The markdown, for the edit form; only for the author.
- `200 {"source":string}`
- `404 {"error":"not_found"}`: no such announcement of mine in this course.

### PUT and DELETE /api/courses/:courseId/announcements/:announcementId
PUT replaces the text (body as for POST); DELETE removes the announcement. Only its author.
- `204`
- `400 {"error":"bad_request"}`: PUT with a missing, empty or too long text.
- `403 {"error":"not_author"}`: someone else's announcement.
- `404 {"error":"not_found"}`: no such announcement in this course.

### PUT and DELETE /api/courses/:courseId/questions/:questionId/follow
PUT follows the question, DELETE stops; a follower gets its answer emails (D-028, D-030).
No answer says who follows or how many.
- `200 {"following":boolean}`, also when nothing changes.
- `403 {"error":"students_only"}`: staff do not follow; they see every waiting question.
- `403 {"error":"own_question"}`: the author already gets the emails.
- `409 {"error":"merged"}`: PUT on a duplicate; follow the earlier question. DELETE works.
- `404 {"error":"not_found"}`: no such question in this course.

### POST /api/courses/:courseId/questions/:questionId/attachments
The question's author attaches a file (D-029). The body is the file itself, at most 2 MB;
its type is decided from its first bytes, never from `Content-Type` or a name. Images lose
their metadata (a JPEG keeps its orientation only); in a PDF, Author, Creator, the /Info
Title, Subject and Keywords, annotation authors and their XMP copies are blanked with spaces
of the same length (D-029).
- `201 {"attachment":{"number","name","mime","size"}}`: the lowest free number.
- `403 {"error":"not_author"}`: someone else's question.
- `409 {"error":"merged"}`: a duplicate (D-019). `409 {"error":"too_many"}`: it has 3.
- `413 {"error":"bad_request"}`: more than 2 MB.
- `415 {"error":"unsupported_type"}`: not PNG, JPEG, GIF, WebP or PDF.
- `422 {"error":"malformed"}`: an image that does not parse.
- `422 {"error":"pdf_author"}`: a PDF where one of those fields cannot be blanked for sure
  (inside a compressed object or XMP stream, a reference, encrypted, unreadable).
- `404 {"error":"not_found"}`: no such question in this course.

### GET /api/courses/:courseId/questions/:questionId/attachments/:number
The file, for every member: its stored type, `nosniff`, `Cache-Control: private, no-cache`,
`Content-Disposition: inline` for an image and `attachment` for a PDF, with the generic name.
- `404 {"error":"not_found"}`: no such file, question or course.

### DELETE /api/courses/:courseId/questions/:questionId/attachments/:number
The question's author deletes a file; its number is free again.
- `204`. `403 {"error":"not_author"}`. `404 {"error":"not_found"}`.

### GET /api/courses/:courseId/vote-counts
The questions of the course that have votes. No answer says who voted. An earlier question
counts the votes of its duplicates too, each voter once and without its own author; a
duplicate has only its own votes (D-019).
- `200 {"voteCounts":[{"questionId","count","mine"}]}`; `mine`: I voted.

### GET /api/courses/:courseId/questions/:questionId/duplicates
The questions merged into this one, oldest first, or the one it was merged into (D-019).
- `200 {"mergedInto":{"id","title"}|null,"duplicates":[{...as one question, "answers":[...],"comments":[...]}]}`.
  Every question, answer and comment has its own author fields, as on its own page.
- `404 {"error":"not_found"}`: no such question in this course.

### PUT and DELETE /api/courses/:courseId/questions/:questionId/merge
Staff only. PUT merges the question into an earlier one, body `{"into": id}`; the questions
already merged into it follow. DELETE separates this question only. Nothing else changes.
- `204`, also when nothing changes.
- `400 {"error":"bad_request"}`: `into` is not an earlier question of this course.
- `403 {"error":"forbidden"}`: a student.
- `404 {"error":"not_found"}`: no such question in this course.
- `409 {"error":"merged"}`: `into` is a duplicate itself, or this question is already
  merged into another one.

### GET /api/courses/:courseId/unanswered
The unanswered questions of the course (D-024), for staff only: no answer written by staff
and no validated answer, on the question or on one of its duplicates; without the
duplicates; oldest first. The SLA is 48 calendar hours from the question.
- `200 {"slaHours":48,"questions":[{"id","title","folderId","createdAt","mine","author","anonymity","dueAt","overdue","dueInMinutes"}]}`.
  `dueAt` = `createdAt` + 48 h; `overdue`: `true` from `dueAt` on, as the server's clock
  says; `dueInMinutes`: the minutes left, rounded, negative once past.
- `403 {"error":"forbidden"}`: the viewer is a student of the course.

### GET /api/courses/:courseId/stats
The professor's statistics (M-08, D-026), for the professor of the course only: the whole
course, computed on request. Aggregate counts only, never a number per person and never a
count of distinct authors of posts, so they never tell who wrote an anonymous post (D-010).
- `200 {"answerTime":{"averageMinutes","answered","waiting"},"folders":[{"id","name","questions"}],"participation":{"students","queueStudents","questions","studentAnswers","comments","votes"}}`.
  `answerTime`: over the earlier questions (not duplicates); a question is answered at its
  first answer written by staff or its first validated answer, on it or on one of its
  duplicates (D-024); `averageMinutes` is the mean from the question to that moment, rounded,
  `null` while `answered` is 0; `waiting` = still unanswered. `folders`: every folder of the
  course with its questions, duplicates counted, most first, then by name. `participation`:
  students in the course, students who joined an office-hours queue at least once, questions
  and comments (without the public ones by members who are staff now), answers written as a
  student, me-too votes by students.
- `403 {"error":"forbidden"}`: the viewer is an assistant or a student of the course.

### GET /api/courses/:courseId/export
The course export (W-04, D-033), for the professor of the course only: one JSON file,
downloaded (`Content-Disposition: attachment; filename="curs-<id>-export-<YYYY-MM-DD>.json"`,
`Cache-Control: private, no-store`). Every question, answer and comment is exactly what the
routes above give the professor: the author fields come only from `describeAuthors` with the
professor as the viewer, so a post anonymous to the professor has `"author":null` and
`"anonymity":null` (D-010). Post bodies are the trees of allowed elements (D-015), never the
markdown source, which only the author reads. Attachments by their generic names, never the files.
- `200 {"exportedAt","course":{"id","name","folders":[{"id","name"}]},"questions":[...]}`.
  `questions`: oldest first, duplicates included; each is the question of
  `GET …/questions/:questionId` plus `"mergedInto"` (the earlier question's id, or `null`),
  `"attachments"` as on that route, and `"answers"`: those of `GET …/answers`, oldest first,
  each with `"comments"`: its comments as in `GET …/comments`, oldest first.
- `403 {"error":"forbidden"}`: the viewer is an assistant or a student of the course.

### The office-hours queue (D-021)
One open session per course. Staff are the assistants and the professor; the order
and its values are in `src/queue-rule.js` (Q-003); the estimated wait in `src/eta.js` (D-023).

#### GET /api/courses/:courseId/queue
- `200 {"session":null}`: no open session.
- For a student: `200 {"session":{...},"waiting":number,"mine":null|{...}}`. `session`:
  `{"id","mode":"in_person"|"online","place","openedAt","priorityFolderId","maxPasses","noShowMinutes"}`;
  `place` is the room, and `null` for an online session (the link goes only to the
  student called). `mine` is my latest entry in the session:
  `{"id","subject","kind","folderId","status","joinedAt","calledAt","position","ahead","passedBy","priority","link"}`;
  `position`, `ahead`, `passedBy` and `priority` (`"short"`, `"folder"` or null) are set
  only while I wait; `link` only when I am called to an online session. Nothing about
  anyone else, beyond how many wait. While I wait, also
  `"estimate":{"minutes","basedOn","startMinutes":{"short","long"}}`: my estimated wait, the sum
  over those ahead of the average of the latest 10 finished consultations of their kind in this
  course (each counted as at most 60 minutes), or of the start value while there is none;
  `basedOn` is how many real durations it comes from (0: only start values). `null` when I am
  not waiting. Staff get no estimate and no durations.
- For staff: `200 {"session":{...},"waiting":number,"entries":[...]}`, with `place` always
  set. `entries`: those called, then those waiting in order:
  `{"id","name":{"displayName"},"subject","kind","folderId","status","joinedAt","calledAt","position","passedBy","priority"}`.
  No answer has a user's id or email.

#### GET /api/courses/:courseId/queue/events
The live stream of the queue (D-020), for every member: `200`, `Content-Type:
text/event-stream`. After each change of the course's queue (a session opened or
closed, the priority folder, someone joining, leaving, called, finished or removed)
it sends `data: changed`, and nothing else: the page then reads `GET …/queue`, which
says what this viewer may see. Refused requests send nothing. A comment line (`:`)
every 25 s keeps a quiet stream open. `401` without a session, `404` for a non-member.

#### POST /api/courses/:courseId/sessions
Staff open a session. Body `{"mode":"in_person","place":room}` (1 to 150 characters) or
`{"mode":"online","place":link}` (an `https://` link, at most 500 characters).
- `201 {"session":{"id"}}`
- `400 {"error":"bad_request"}`, `403 {"error":"forbidden"}` (a student),
  `409 {"error":"session_open"}` (one is open).

#### DELETE /api/courses/:courseId/sessions/:sessionId
Staff close it. `204`, also when it is closed already; `403`; `404 {"error":"not_found"}`.

#### PUT /api/courses/:courseId/sessions/:sessionId/priority
Staff mark the folder whose questions pass like short ones. Body `{"folderId": id | null}`.
`204`; `400` (not a folder of the course); `403`; `404`; `409 {"error":"closed"}`.

#### POST /api/courses/:courseId/sessions/:sessionId/entries
A student joins. Body `{"subject": 1 to 150 characters, "kind":"short"|"long","folderId": id}`.
- `201 {"entry":{"id"}}`
- `400`; `403` (staff); `404`; `409 {"error":"in_queue"}` (already waiting or called);
  `409 {"error":"closed"}`. Joining again after leaving, being seen or removed is a new arrival.

#### DELETE /api/courses/:courseId/sessions/:sessionId/entries/mine
I leave. `204`, also when I was not in the queue; `404` (no such session).

#### PUT /api/courses/:courseId/sessions/:sessionId/entries/:entryId/kind
Staff change a waiting question's kind. Body `{"kind":"short"|"long"}`.
`204`; `400`; `403`; `404`; `409 {"error":"not_waiting"}`.

#### POST /api/courses/:courseId/sessions/:sessionId/next
Staff call the first in order. `200 {"entry":{"id"}}`; `403`; `404`;
`409 {"error":"empty"}`; `409 {"error":"closed"}`.

#### PUT …/sessions/:sessionId/entries/:entryId/done and …/no-show
Staff, for a student called. `done` records the time from the call (the duration);
`no-show` removes a student called at least `noShowMinutes` ago, with no duration.
`204`; `403`; `404`; `409 {"error":"not_called"}`; `409 {"error":"too_early"}` (no-show only).

### Editing one's own post
- PUT /api/courses/:courseId/questions/:questionId, body `{"title","body","folderId","anonymity"?}`
- PUT /api/courses/:courseId/questions/:questionId/answers/:answerId, body `{"body","anonymity"?}`
- PUT /api/courses/:courseId/questions/:questionId/answers/:answerId/comments/:commentId, body `{"body","anonymity"?}`

The fields have the same rules as for a new post. Without `anonymity` the post keeps its
level; send it only when the author changes it, because an older page may not know that
the name was hidden meanwhile. No response says that a post was edited.
- `204`, no body. A new text takes back the validation of an answer; a new level does not.
- `400 {"error":"bad_request"}`: as for a new post.
- `400 {"error":"staff_not_anonymous"}`: staff may keep the level a post already has (from
  when they were a student) or make it public. An answer written as staff stays public.
- `403 {"error":"not_author"}`: the same for every other member, at every level.
- `404 {"error":"not_found"}`: no such post under this course, question and answer.

### GET …/questions/:questionId/source and GET …/questions/:questionId/answers/:answerId/source
The markdown of my own post, for the edit form. (A comment is plain text already.)
- `200 {"source":string}`
- `404 {"error":"not_found"}`: no such post, or it is not mine.

### The tree of a post
`body` is a tree, never HTML (D-015). Nodes, by `type`: `paragraph`, `blockquote`,
`listItem`, `emphasis`, `strong` (`children`); `heading` (`depth`, `children`); `list`
(`ordered`, `start`, `children`); `link` (`url`: http, https or mailto, `children`);
`text`, `inlineCode`, `code` (`value`); `break`, `thematicBreak`.

### Static files
Everything else is served from `public/` when the file exists; otherwise Express answers 404.

### Server errors
`500 {"error":"server_error"}`; details go to the server log only.
