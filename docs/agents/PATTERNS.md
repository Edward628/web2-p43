# Patterns — web2-p43

<!-- graffino-agentic:begin v1 -->
> How we build things here. Copy only `approved` entries. `candidate` = seen once or
> not yet confirmed; agents add these freely. Promotion needs the user's OK.
<!-- graffino-agentic:end -->

## Index
- PATTERN-001 · HTTP tests run the real app against a real Postgres · approved
- PATTERN-002 · Page scripts: elements by id, text by textContent, no inline code · approved
- PATTERN-003 · Posts get their author fields only from describeAuthors, and every route has a no-leak case · approved
- PATTERN-004 · Pages behind the login load through loadPage, and forms send through sendPost · approved
- PATTERN-005 · A mock whose content follows a rule is generated from the rule's code · approved
- PATTERN-006 · Page text that depends on data lives in a <screen>-text.js module without DOM, tested in node · approved
- PATTERN-007 · A route that answers with counts is tested twice with only the anonymous author changed · approved
- PATTERN-008 · Code that cleans uploaded files is tested on files from the real tools, kept as fixtures, and on files built in the test · approved
- PATTERN-009 · Markdown that a page writes is tested by a round trip through the server's parser · approved

---

## PATTERN-001 · HTTP tests run the real app against a real Postgres
- **Status:** approved
- **Date:** 2026-12-10
- **How:** `node:test` + built-in `fetch` against `createApp(config)` listening on port 0, with `TEST_DATABASE_URL`; migrate up in `before`, truncate in `beforeEach`. Every request sends `X-Forwarded-Proto: https` and an `X-Forwarded-For` IP, as Render's proxy does, so Secure cookies and per-IP limits behave as in production. Restart = stop one app instance and start another on the same database.
- **Example:** test/helpers.js; test/auth.test.js
- **Source:** agent (deploy skeleton build) · confidence medium
- **Confirmed:** 2026-12-15

## PATTERN-002 · Page scripts: elements by id, text by textContent, no inline code
- **Status:** approved
- **Date:** 2026-12-11
- **How:** One `<script type="module" src="/js/<page>.js">` per page, in `<head>`; no inline `<script>`, `<style>`, `style=` or `on*=`, so helmet's CSP stays `'self'` only. The script finds elements by `id`, sets text with `textContent` only (never `innerHTML`), and shows a state by toggling `hidden` (`[hidden] { display: none !important; }` in app.css). A fetch that gets no answer is shown like a 5xx ("server unreachable"). User-facing copy sits in a `COPY` object at the top. test/pages.test.js enforces the no-inline and no-HTML-writing rules.
- **Example:** public/login.html + public/js/login.js; public/index.html + public/js/home.js
- **Source:** agent (deploy skeleton Part 3 build) · confidence medium
- **Confirmed:** 2026-12-15

## PATTERN-003 · Posts get their author fields only from describeAuthors, and every route has a no-leak case
- **Status:** approved
- **Date:** 2026-12-12
- **How:** A route that answers with posts selects `author_id` and `anonymity`, passes the rows to `describeAuthors(pool, viewer, rows)` and spreads the result into an answer built field by field (never `...row`). No other course code reads names, emails or the `users` table. A new route gets a case in `CASES` (test/no-leak.test.js) and a line in README.md; the test reads the routes from the running app and fails without them. Before relying on the test, break the rule on purpose and see it fail.
- **Example:** src/routes/questions.js; src/routes/answers.js; src/routes/comments.js; src/authorship.js; test/no-leak.test.js
- **Source:** agent (pilot Q&A, PR 5) · confidence medium
- **Confirmed:** 2026-12-15

## PATTERN-004 · Pages behind the login load through loadPage, and forms send through sendPost
- **Status:** approved
- **Date:** 2026-12-12
- **How:** A page script calls `loadPage(paths, show)` (public/js/page.js), which handles the skeleton, 401 → login, 404 → `#not-found`, and the alert with retry; `show` only fills in the elements. A form checks its fields with `showErrors` and sends with `sendPost` (public/js/compose.js), which keeps the text when sending fails. Code that can be tested without a browser (format.js, markdown.js, compose.js) touches no element when it is imported.
- **Example:** public/js/question.js; public/js/ask.js; test/page-scripts.test.js
- **Source:** agent (pilot Q&A, PR 6 and 7) · confidence medium
- **Confirmed:** 2026-12-19

## PATTERN-005 · A mock whose content follows a rule is generated from the rule's code
- **Status:** approved
- **Date:** 2026-12-13
- **How:** Where a mock shows what a rule computes (an order, counts, explanations), those parts sit between `<!-- generated:NAME -->` markers and a script fills them by running the real rule (`src/…`) and the page's own text module (`public/js/…`, no DOM) on the mock's example data. A test fails when the mock differs from what the script gives, so the mock, the page and the rule cannot drift apart. The screenshot stubs reuse the same example data.
- **Example:** scripts/queue-mock.js, test/queue-mock.test.js, public/js/queue-text.js (DS-p43-queue)
- **Source:** user (fix to the DS-p43-queue mock, 2026-12-13) · confidence medium
- **Confirmed:** 2026-12-13

## PATTERN-006 · Page text that depends on data lives in a <screen>-text.js module without DOM, tested in node
- **Status:** approved
- **Date:** 2026-12-14
- **How:** Texts built from data (counts, filters, states) are pure functions in `public/js/<screen>-text.js`, with no DOM and no `document`; the page script only puts what they return into elements with textContent (PATTERN-002). `test/page-scripts.test.js` imports the module in node and checks the exact Romanian text, including plural forms (`formatCount`) and words that must not appear (such as „staff” in text for students).
- **Example:** public/js/queue-text.js (DS-p43-queue), public/js/course-text.js (DS-p43-course, M-05 S1); test/page-scripts.test.js
- **Source:** agent, from the queue page and M-05 S1 · confidence medium
- **Confirmed:** 2026-12-15

## PATTERN-007 · A route that answers with counts is tested twice with only the anonymous author changed
- **Status:** approved
- **Date:** 2026-12-15
- **How:** The no-leak test looks for names and emails, so it cannot see a number that gives an author away. A route that answers with counts or other aggregates gets a test that builds the same posts twice, changing only who wrote the anonymous ones (one of them also with a public post, so a distinct count would point to them), and asserts that the two full answers are equal. Before relying on it, make the route count distinct authors and see the test fail.
- **Example:** test/stats.test.js ("the numbers are the same whoever wrote the anonymous posts"); src/routes/stats.js
- **Source:** agent (M-08 S1), approved by the user · confidence medium
- **Confirmed:** 2026-12-19

## PATTERN-008 · Code that cleans uploaded files is tested on files from the real tools, kept as fixtures, and on files built in the test
- **Status:** approved
- **Date:** 2026-12-19
- **How:** Files made once with the real tools (LibreOffice, Chromium) go in `test/fixtures/<feature>/` with a README that says how each was made, and the names in them are made up. The cases the tools do not produce (a compressed object stream, a hostile string, a broken file) are built byte by byte in the test. An image test compares the cleaned file with the original real file, byte for byte; a PDF test checks that only blanked bytes changed.
- **Example:** test/files.test.js; test/fixtures/attachments/README.md
- **Source:** agent (attachments build, D-029) · confidence medium
- **Confirmed:** 2026-12-19

## PATTERN-009 · Markdown that a page writes is tested by a round trip through the server's parser
- **Status:** approved
- **Date:** 2026-12-19
- **How:** When a page script turns a post's tree (D-015) back into markdown, the test sends a list of sources through `renderMarkdown`, then through the page's writer, then through `renderMarkdown` again, and compares the two trees (adjacent texts joined). The sources include the tricky cases: punctuation markdown acts on, text lines that would start a block, code with backticks, lists one after the other, URLs with parentheses or entities. Each escaping rule is broken once on purpose, to confirm a source fails.
- **Example:** test/page-scripts.test.js (quoting); public/js/question-text.js
- **Source:** agent (W-04 quoting, D-032) · confidence medium
- **Confirmed:** 2026-12-19
