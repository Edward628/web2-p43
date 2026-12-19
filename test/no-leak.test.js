// The anonymity test of the project sheet (D-010, D-013): no route gives away a
// hidden author. The routes are read from the running app, so a new route
// without a case here, or missing from README.md, fails the test.
//
// Each route is called as everyone who is not the author: without a session, as
// a signed-in non-member, another student, an assistant, the professor and an
// admin, with good and bad requests. The whole answer (body and headers) is
// searched for the author's id, name and email.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  migrate, createPool, resetDb, createUser, createCourse, randomPassword, startApp, request, login, openStream,
} from './helpers.js';

const STAFF = ['assistant', 'professor'];
const MEMBERS = ['student', ...STAFF];
const VIEWERS = ['nobody', 'outsider', ...MEMBERS, 'admin'];

// Ids far from any other number in an answer, names and emails found nowhere else.
const AUTHORS = {
  anonymous_to_professor: { id: 704_215_963, displayName: 'Zenobia Tainescu', email: 'ztainescu@ascuns.test' },
  anonymous_to_classmates: { id: 815_326_074, displayName: 'Xenofon Misterescu', email: 'xmisterescu@ascuns.test' },
  public: { id: 926_437_185, displayName: 'Wanda Deschisu', email: 'wdeschisu@ascuns.test' },
};

// Who may see the name at each level. The id and the email: no one, ever.
const SEES_NAME = { anonymous_to_professor: [], anonymous_to_classmates: STAFF, public: MEMBERS };

// A student waiting in the office-hours queue: only staff see the name (Q-003).
const QUEUER = { id: 637_548_296, displayName: 'Quirinus Asteptescu', email: 'qasteptescu@ascuns.test' };
const sessions = {}; // open, closed → id
// An assistant who is no viewer wrote the announcement, so no case is its author.
let announcer;
let announcementId;
let queuerEntry;

let pool;
let app;
let course;
let png; // test/fixtures/attachments/tiny.png
let folderId;
const cookies = {};
const passwords = {};
const questions = {}; // level → id of that author's question
const answers = {}; // level → id of that author's answer to their own question
const comments = {}; // level → id of that author's comment on their own answer

before(async () => {
  png = await readFile(new URL('fixtures/attachments/tiny.png', import.meta.url));
  await migrate('up');
  pool = createPool();
  await resetDb(pool);
  app = await startApp();
  const members = {};
  for (const who of VIEWERS.slice(1)) {
    const user = await createUser(pool, { email: `${who}@example.test`, role: who === 'admin' ? 'admin' : 'user', displayName: `Viewer ${who}` });
    if (MEMBERS.includes(who)) members[user.id] = who;
    passwords[who] = user.password;
    cookies[who] = (await login(app.baseUrl, user.email, user.password)).cookie;
  }
  for (const author of Object.values(AUTHORS)) {
    const user = await createUser(pool, { ...author, role: 'user' });
    await pool.query('UPDATE users SET id = $1 WHERE id = $2', [author.id, user.id]);
    author.password = user.password;
    members[author.id] = 'student';
  }
  const queuer = await createUser(pool, { ...QUEUER, role: 'user' });
  await pool.query('UPDATE users SET id = $1 WHERE id = $2', [QUEUER.id, queuer.id]);
  members[QUEUER.id] = 'student';
  announcer = await createUser(pool, { email: 'announcer@example.test', role: 'user', displayName: 'Anuntescu' });
  members[announcer.id] = 'assistant';
  course = await createCourse(pool, { name: 'Curs', members, folders: ['Teme'] });
  folderId = (await pool.query('SELECT id FROM folders')).rows[0].id;
  announcementId = (await pool.query(
    "INSERT INTO announcements (course_id, author_id, author_role, body) VALUES ($1, $2, 'assistant', 'Anunt') RETURNING id",
    [course.id, announcer.id],
  )).rows[0].id;
  // A closed session and an open one, where the queuer waits.
  for (const state of ['closed', 'open']) {
    const res = await request(app.baseUrl, `/api/courses/${course.id}/sessions`, {
      method: 'POST', cookie: cookies.professor, body: { mode: 'online', place: 'https://meet.example.test/oh' },
    });
    sessions[state] = (await res.json()).session.id;
    if (state === 'closed') await request(app.baseUrl, `/api/courses/${course.id}/sessions/${sessions.closed}`, { method: 'DELETE', cookie: cookies.professor });
  }
  const { cookie: queuerCookie } = await login(app.baseUrl, QUEUER.email, queuer.password);
  const joined = await request(app.baseUrl, `/api/courses/${course.id}/sessions/${sessions.open}/entries`, {
    method: 'POST', cookie: queuerCookie, body: { subject: 'Subiect la consultatii', kind: 'long', folderId },
  });
  queuerEntry = (await joined.json()).entry.id;
  // The authors post through the app, as in real use.
  for (const [anonymity, author] of Object.entries(AUTHORS)) {
    const { cookie } = await login(app.baseUrl, author.email, author.password);
    const res = await request(app.baseUrl, `/api/courses/${course.id}/questions`, {
      method: 'POST', cookie, body: { title: `Titlu ${anonymity}`, body: 'Text', folderId, anonymity },
    });
    if (res.status === 201) questions[anonymity] = (await res.json()).question.id;
    // An attachment, which must not name its author either (D-029).
    await request(app.baseUrl, `/api/courses/${course.id}/questions/${questions[anonymity]}/attachments`, { method: 'POST', cookie, file: png });
    const answer = await request(app.baseUrl, `/api/courses/${course.id}/questions/${questions[anonymity]}/answers`, {
      method: 'POST', cookie, body: { body: `Raspuns ${anonymity}`, anonymity },
    });
    if (answer.status === 201) answers[anonymity] = (await answer.json()).answer.id;
    const comment = await request(app.baseUrl, `/api/courses/${course.id}/questions/${questions[anonymity]}/answers/${answers[anonymity]}/comments`, {
      method: 'POST', cookie, body: { body: `Comentariu ${anonymity}`, anonymity },
    });
    if (comment.status === 201) comments[anonymity] = (await comment.json()).comment.id;
    // Voters are hidden from everyone, so each author votes on the earlier questions.
    for (const id of Object.values(questions)) {
      await request(app.baseUrl, `/api/courses/${course.id}/questions/${id}/vote`, { method: 'PUT', cookie });
      // Followers are hidden too.
      await request(app.baseUrl, `/api/courses/${course.id}/questions/${id}/follow`, { method: 'PUT', cookie });
    }
  }
});
after(async () => {
  await app.stop();
  await pool.end();
});

const inCourse = (path = '') => `/api/courses/${course.id}${path}`;
const BAD_IDS = ['0', 'abc', '999999', String(AUTHORS.anonymous_to_professor.id)];
const badBodies = (path) => [{ path, rawBody: '{not json' }, { path, body: {} }, { path, body: [] }];
const emails = () => Object.values(AUTHORS).map((a) => a.email);

const validationCases = () => Object.entries(questions).flatMap(([level, id]) => (
  [answers[level], ...BAD_IDS].map((answer) => ({ path: inCourse(`/questions/${id}/answers/${answer}/validation`) }))
));

const duplicateCases = () => [...Object.values(questions), ...BAD_IDS].map((id) => ({ path: inCourse(`/questions/${id}/duplicates`) }));
const separateCases = () => [...Object.values(questions), ...BAD_IDS].map((id) => ({ path: inCourse(`/questions/${id}/merge`) }));
const mergeCases = () => [...Object.values(questions), ...BAD_IDS].flatMap((id) => {
  const path = inCourse(`/questions/${id}/merge`);
  return [...badBodies(path), ...[...Object.values(questions), AUTHORS.public.id].map((into) => ({ path, body: { into } }))];
});

const sessionIds = () => [sessions.open, sessions.closed, ...BAD_IDS];
const sessionCases = (suffix, bodies = [undefined]) => () => sessionIds().flatMap((id) => {
  const path = inCourse(`/sessions/${id}${suffix}`);
  return bodies.map((body) => (body === 'bad' ? badBodies(path) : [{ path, body }])).flat();
});
const entryCases = (suffix, bodies = [undefined]) => () => [sessions.open, sessions.closed].flatMap((session) => (
  [queuerEntry, ...BAD_IDS].flatMap((id) => {
    const path = inCourse(`/sessions/${session}/entries/${id}${suffix}`);
    return bodies.map((body) => (body === 'bad' ? badBodies(path) : [{ path, body }])).flat();
  })
));

const voteCases = () => [...Object.values(questions), ...BAD_IDS].map((id) => ({ path: inCourse(`/questions/${id}/vote`) }));
const attachmentCases = () => [...Object.values(questions), ...BAD_IDS].flatMap((id) => (
  ['1', '2', 'x', ...BAD_IDS].map((number) => ({ path: inCourse(`/questions/${id}/attachments/${number}`) }))
));
const followCases = () => [...Object.values(questions), ...BAD_IDS].map((id) => ({ path: inCourse(`/questions/${id}/follow`) }));

// Edits of other people's posts, good and malformed, at each level.
const editCases = (suffix, body) => () => Object.keys(AUTHORS).flatMap((level) => {
  const ids = { question: questions[level], answer: answers[level], comment: comments[level] };
  const path = inCourse(suffix.replace(/:(\w+)/g, (_, kind) => ids[kind]));
  return [
    ...badBodies(path), { path, body: { ...body(), anonymity: level } }, { path, body: body() },
    ...BAD_IDS.map((id) => ({ path: path.replace(/\d+$/, id), body: body() })),
  ];
});
const sourceCases = (suffix) => () => Object.keys(AUTHORS).flatMap((level) => (
  [`/questions/${questions[level]}${suffix(answers[level])}/source`, ...BAD_IDS.map((id) => `/questions/${id}${suffix(id)}/source`)]
    .map((path) => ({ path: inCourse(path) }))
));

// Every route → the requests to make. A request with `freshLogin` gets its own
// session, because it ends or replaces the one it is sent with.
const CASES = {
  'GET /health': () => [{ path: '/health' }],
  'POST /api/auth/login': (who) => [
    ...badBodies('/api/auth/login'),
    ...emails().map((email) => ({ path: '/api/auth/login', body: { email, password: 'wrong-password' } })),
    ...(passwords[who] ? [{ path: '/api/auth/login', body: { email: `${who}@example.test`, password: passwords[who] }, freshLogin: true }] : []),
  ],
  'POST /api/auth/logout': () => [{ path: '/api/auth/logout', freshLogin: true }],
  'POST /api/register': () => [
    ...badBodies('/api/register'),
    ...emails().map((email) => ({
      path: '/api/register', invite: true, body: { displayName: 'X', email, password: randomPassword() },
    })),
  ],
  'GET /api/me': () => [{ path: '/api/me' }],
  'GET /api/me/notifications': () => [{ path: '/api/me/notifications' }],
  'POST /api/jobs/digest': () => [...badBodies('/api/jobs/digest'), { path: '/api/jobs/digest' }],
  'PUT /api/me/notifications': () => [...badBodies('/api/me/notifications'), { path: '/api/me/notifications', body: { notifyAnswers: true, digest: 'off' } }],
  'GET /api/courses': () => [{ path: '/api/courses' }],
  'GET /api/courses/:courseId': () => [{ path: inCourse() }, ...BAD_IDS.map((id) => ({ path: `/api/courses/${id}` }))],
  'GET /api/courses/:courseId/questions': () => [
    { path: inCourse('/questions') }, { path: inCourse(`/questions?folder=${folderId}`) }, { path: inCourse('/questions?folder=x') },
    // Search (D-025): the titles, texts and answers, and every part of every name.
    ...['Titlu', 'Text', 'Raspuns', 'Comentariu', ...Object.values(AUTHORS).flatMap((a) => a.displayName.split(' '))]
      .map((text) => ({ path: inCourse(`/questions?q=${encodeURIComponent(text)}`) })),
    { path: inCourse('/questions?state=unanswered') }, { path: inCourse('/questions?state=validated') }, { path: inCourse('/questions?state=x') },
  ],
  'POST /api/courses/:courseId/questions': () => [
    ...badBodies(inCourse('/questions')),
    ...Object.keys(AUTHORS).map((anonymity) => ({
      path: inCourse('/questions'),
      body: { title: 'T', body: 'B', folderId, anonymity, authorId: AUTHORS.anonymous_to_professor.id },
    })),
  ],
  'POST /api/courses/:courseId/questions/similar': () => [
    ...badBodies(inCourse('/questions/similar')),
    ...Object.keys(AUTHORS).map((level) => ({ path: inCourse('/questions/similar'), body: { title: `titlu ${level}` } })),
  ],
  'GET /api/courses/:courseId/questions/:questionId': () => [
    ...Object.values(questions).map((id) => ({ path: inCourse(`/questions/${id}`) })),
    ...BAD_IDS.map((id) => ({ path: inCourse(`/questions/${id}`) })),
  ],
  'GET /api/courses/:courseId/answer-counts': () => [{ path: inCourse('/answer-counts') }],
  'GET /api/courses/:courseId/announcements': () => [{ path: inCourse('/announcements') }],
  'POST /api/courses/:courseId/announcements': () => [
    ...badBodies(inCourse('/announcements')), { path: inCourse('/announcements'), body: { body: 'Anunt nou', authorId: AUTHORS.public.id } },
  ],
  'GET /api/courses/:courseId/announcements/:announcementId/source': () => (
    [announcementId, ...BAD_IDS].map((id) => ({ path: inCourse(`/announcements/${id}/source`) }))
  ),
  'PUT /api/courses/:courseId/announcements/:announcementId': () => [announcementId, ...BAD_IDS].flatMap((id) => [
    ...badBodies(inCourse(`/announcements/${id}`)), { path: inCourse(`/announcements/${id}`), body: { body: 'Alt text' } },
  ]),
  'DELETE /api/courses/:courseId/announcements/:announcementId': () => (
    [announcementId, ...BAD_IDS].map((id) => ({ path: inCourse(`/announcements/${id}`) }))
  ),
  'GET /api/courses/:courseId/questions/:questionId/answers': () => (
    [...Object.values(questions), ...BAD_IDS].map((id) => ({ path: inCourse(`/questions/${id}/answers`) }))
  ),
  'POST /api/courses/:courseId/questions/:questionId/answers': () => [
    ...Object.entries(questions).flatMap(([anonymity, id]) => {
      const path = inCourse(`/questions/${id}/answers`);
      return [...badBodies(path), { path, body: { body: 'B', anonymity, authorId: AUTHORS.anonymous_to_professor.id } }];
    }),
    ...BAD_IDS.map((id) => ({ path: inCourse(`/questions/${id}/answers`), body: { body: 'B', anonymity: 'public' } })),
  ],
  'GET /api/courses/:courseId/questions/:questionId/comments': () => (
    [...Object.values(questions), ...BAD_IDS].map((id) => ({ path: inCourse(`/questions/${id}/comments`) }))
  ),
  'POST /api/courses/:courseId/questions/:questionId/answers/:answerId/comments': () => [
    ...Object.entries(questions).flatMap(([anonymity, id]) => {
      const path = inCourse(`/questions/${id}/answers/${answers[anonymity]}/comments`);
      return [...badBodies(path), { path, body: { body: 'B', anonymity, authorId: AUTHORS.anonymous_to_professor.id } }];
    }),
    ...BAD_IDS.map((id) => ({ path: inCourse(`/questions/${questions.public}/answers/${id}/comments`), body: { body: 'B', anonymity: 'public' } })),
  ],
  'PUT /api/courses/:courseId/questions/:questionId': editCases('/questions/:question', () => ({ title: 'T', body: 'B', folderId })),
  'PUT /api/courses/:courseId/questions/:questionId/answers/:answerId': editCases('/questions/:question/answers/:answer', () => ({ body: 'B' })),
  'PUT /api/courses/:courseId/questions/:questionId/answers/:answerId/comments/:commentId':
    editCases('/questions/:question/answers/:answer/comments/:comment', () => ({ body: 'B' })),
  'GET /api/courses/:courseId/questions/:questionId/source': sourceCases(() => ''),
  'GET /api/courses/:courseId/questions/:questionId/answers/:answerId/source': sourceCases((id) => `/answers/${id}`),
  'GET /api/courses/:courseId/questions/:questionId/duplicates': duplicateCases,
  'PUT /api/courses/:courseId/questions/:questionId/merge': mergeCases,
  'DELETE /api/courses/:courseId/questions/:questionId/merge': separateCases,
  'GET /api/courses/:courseId/queue': () => [{ path: inCourse('/queue') }],
  'GET /api/courses/:courseId/unanswered': () => [{ path: inCourse('/unanswered') }, ...BAD_IDS.map((id) => ({ path: `/api/courses/${id}/unanswered` }))],
  'GET /api/courses/:courseId/stats': () => [{ path: inCourse('/stats') }, ...BAD_IDS.map((id) => ({ path: `/api/courses/${id}/stats` }))],
  'GET /api/courses/:courseId/export': () => [{ path: inCourse('/export') }, ...BAD_IDS.map((id) => ({ path: `/api/courses/${id}/export` }))],
  'GET /api/courses/:courseId/queue/events': () => [{ path: inCourse('/queue/events'), stream: true }],
  'POST /api/courses/:courseId/sessions': () => [
    ...badBodies(inCourse('/sessions')), { path: inCourse('/sessions'), body: { mode: 'in_person', place: 'Sala' } },
  ],
  'DELETE /api/courses/:courseId/sessions/:sessionId': () => [sessions.closed, ...BAD_IDS].map((id) => ({ path: inCourse(`/sessions/${id}`) })),
  'PUT /api/courses/:courseId/sessions/:sessionId/priority': sessionCases('/priority', ['bad', { folderId: null }, { get folderId() { return folderId; } }]),
  'POST /api/courses/:courseId/sessions/:sessionId/entries': sessionCases('/entries', ['bad', { subject: 'S', kind: 'short', get folderId() { return folderId; } }]),
  'DELETE /api/courses/:courseId/sessions/:sessionId/entries/mine': sessionCases('/entries/mine'),
  'PUT /api/courses/:courseId/sessions/:sessionId/entries/:entryId/kind': entryCases('/kind', ['bad', { kind: 'short' }]),
  'POST /api/courses/:courseId/sessions/:sessionId/next': sessionCases('/next'),
  'PUT /api/courses/:courseId/sessions/:sessionId/entries/:entryId/done': entryCases('/done'),
  'PUT /api/courses/:courseId/sessions/:sessionId/entries/:entryId/no-show': entryCases('/no-show'),
  'GET /api/courses/:courseId/vote-counts': () => [{ path: inCourse('/vote-counts') }],
  'PUT /api/courses/:courseId/questions/:questionId/vote': voteCases,
  'DELETE /api/courses/:courseId/questions/:questionId/vote': voteCases,
  'POST /api/courses/:courseId/questions/:questionId/attachments': () => [...Object.values(questions), ...BAD_IDS].flatMap((id) => [
    { path: inCourse(`/questions/${id}/attachments`), file: png },
    { path: inCourse(`/questions/${id}/attachments`), file: Buffer.from('<svg></svg>') },
  ]),
  'GET /api/courses/:courseId/questions/:questionId/attachments/:number': attachmentCases,
  'DELETE /api/courses/:courseId/questions/:questionId/attachments/:number': attachmentCases,
  'PUT /api/courses/:courseId/questions/:questionId/follow': followCases,
  'DELETE /api/courses/:courseId/questions/:questionId/follow': followCases,
  'PUT /api/courses/:courseId/questions/:questionId/answers/:answerId/validation': validationCases,
  'DELETE /api/courses/:courseId/questions/:questionId/answers/:answerId/validation': validationCases,
};

async function call(route, who, { path, body, rawBody, file, freshLogin, invite }) {
  let cookie = cookies[who];
  if (freshLogin && cookie) ({ cookie } = await login(app.baseUrl, `${who}@example.test`, passwords[who]));
  const sent = invite ? { ...body, token: await newInvite() } : body;
  const ip = `198.51.100.${VIEWERS.indexOf(who) + 1}`;
  return request(app.baseUrl, path, { method: route.split(' ')[0], cookie, body: sent, rawBody, file, ip });
}

// A stream does not end: what it sends while staff change the queue (closing
// the closed session again is a change that alters nothing).
async function streamWhileChanging(who, { path }) {
  const ip = `198.51.100.${VIEWERS.indexOf(who) + 1}`;
  const stream = await openStream(app.baseUrl, path, { cookie: cookies[who], ip });
  await request(app.baseUrl, inCourse(`/sessions/${sessions.closed}`), { method: 'DELETE', cookie: cookies.professor });
  const body = await stream.text(150);
  stream.close();
  return { status: stream.res.status, headers: stream.res.headers, text: async () => body };
}

async function newInvite() {
  const { hashInviteToken, newInviteToken } = await import('../src/auth/invite-token.js');
  const token = newInviteToken();
  await pool.query(
    `INSERT INTO course_invites (course_id, role, token_hash, max_uses, expires_at) VALUES ($1, 'student', $2, 1, now() + interval '1 day')`,
    [course.id, hashInviteToken(token)],
  );
  return token;
}

const found = (text, value) => text.toLowerCase().includes(String(value).toLowerCase());
const nameIn = (text, author) => author.displayName.split(' ').some((part) => found(text, part));

function assertNoLeak(text, who, where) {
  for (const [level, author] of Object.entries(AUTHORS)) {
    assert.ok(!found(text, author.id), `${where}: the id of the ${level} author`);
    assert.ok(!found(text, author.email.split('@')[0]), `${where}: the email of the ${level} author`);
    if (!SEES_NAME[level].includes(who)) assert.ok(!nameIn(text, author), `${where}: the name of the ${level} author`);
  }
  assert.ok(!found(text, QUEUER.id) && !found(text, QUEUER.email.split('@')[0]), `${where}: the id or email of the queuer`);
  if (!STAFF.includes(who)) assert.ok(!nameIn(text, QUEUER), `${where}: the name of the queuer`);
}

for (const route of Object.keys(CASES)) {
  for (const who of VIEWERS) {
    test(`no leak: ${route} as ${who}`, async () => {
      for (const req of CASES[route](who)) {
        const res = req.stream ? await streamWhileChanging(who, req) : await call(route, who, req);
        const text = `${res.status} ${JSON.stringify([...res.headers])}\n${await res.text()}`;
        assert.notEqual(res.status, 500, `${route} ${req.path}`);
        assertNoLeak(text, who, `${route} ${req.path} as ${who}`);
      }
      // A viewer who was signed out by a case would get empty 401s from here on.
      const me = await request(app.baseUrl, '/api/me', { cookie: cookies[who] });
      assert.equal(me.status, who === 'nobody' ? 401 : 200, `${who} lost the session`);
    });
  }
}

// Without this, the test above could pass on empty answers.
test('whoever may see a name does see it, and everyone sees the anonymous posts', async () => {
  for (const who of MEMBERS) {
    const list = await (await request(app.baseUrl, inCourse('/questions'), { cookie: cookies[who] })).json();
    for (const [level, author] of Object.entries(AUTHORS)) {
      const res = await request(app.baseUrl, inCourse(`/questions/${questions[level]}`), { cookie: cookies[who] });
      assert.equal(res.status, 200);
      const { question } = await res.json();
      const listed = list.questions.find((q) => q.id === questions[level]);
      for (const post of [question, listed]) {
        assert.equal(post.title, `Titlu ${level}`);
        assert.equal(post.mine, false);
        const visible = SEES_NAME[level].includes(who);
        assert.deepEqual(post.author, visible ? { displayName: author.displayName } : null, `${level} as ${who}`);
        assert.equal(post.anonymity, visible ? level : null, `${level} as ${who}`);
      }
    }
  }
});

test('the same holds for answers', async () => {
  for (const who of MEMBERS) {
    for (const [level, author] of Object.entries(AUTHORS)) {
      const res = await request(app.baseUrl, inCourse(`/questions/${questions[level]}/answers`), { cookie: cookies[who] });
      assert.equal(res.status, 200);
      const answer = (await res.json()).answers.find((a) => a.id === answers[level]);
      assert.deepEqual(answer.body, [{ type: 'paragraph', children: [{ type: 'text', value: `Raspuns ${level}` }] }]);
      assert.equal(answer.mine, false);
      const visible = SEES_NAME[level].includes(who);
      assert.deepEqual(answer.author, visible ? { displayName: author.displayName } : null, `${level} as ${who}`);
      assert.equal(answer.anonymity, visible ? level : null, `${level} as ${who}`);
    }
  }
});

test('the same holds for comments', async () => {
  for (const who of MEMBERS) {
    for (const [level, author] of Object.entries(AUTHORS)) {
      const res = await request(app.baseUrl, inCourse(`/questions/${questions[level]}/comments`), { cookie: cookies[who] });
      assert.equal(res.status, 200);
      const comment = (await res.json()).comments.find((c) => c.id === comments[level]);
      assert.equal(comment.body, `Comentariu ${level}`);
      assert.equal(comment.mine, false);
      const visible = SEES_NAME[level].includes(who);
      assert.deepEqual(comment.author, visible ? { displayName: author.displayName } : null, `${level} as ${who}`);
      assert.equal(comment.anonymity, visible ? level : null, `${level} as ${who}`);
    }
  }
});

test('staff do see who waits in the queue, and nobody else does', async () => {
  // The cases above have called the queuer and finished; they wait again here.
  await pool.query("UPDATE queue_entries SET status = 'waiting', called_at = NULL, finished_at = NULL WHERE id = $1", [queuerEntry]);
  for (const who of MEMBERS) {
    const text = await (await request(app.baseUrl, inCourse('/queue'), { cookie: cookies[who] })).text();
    assert.equal(text.includes(QUEUER.displayName), STAFF.includes(who), who);
  }
});

// All of it again with the questions merged. Last, because it changes them.
test('no route leaks when the questions are merged', async () => {
  const [first, ...later] = Object.values(questions);
  await pool.query('UPDATE questions SET merged_into = NULL');
  await pool.query('UPDATE questions SET merged_into = $1 WHERE id = ANY($2)', [first, later]);
  for (const who of VIEWERS) {
    for (const route of Object.keys(CASES).filter((r) => r.includes('/questions') || r.includes('-counts'))) {
      if (route.endsWith('/merge')) continue; // would change what is merged
      for (const req of CASES[route](who)) {
        const res = await call(route, who, req);
        const text = `${res.status} ${JSON.stringify([...res.headers])}\n${await res.text()}`;
        assert.notEqual(res.status, 500, `${route} ${req.path}`);
        assertNoLeak(text, who, `merged: ${route} ${req.path} as ${who}`);
      }
    }
  }
  const res = await request(app.baseUrl, inCourse(`/questions/${first}/duplicates`), { cookie: cookies.professor });
  assert.equal((await res.json()).duplicates.length, later.length);
});

// [method, path] of every route registered in the app.
function routesOf(stack) {
  return stack.flatMap((layer) => {
    if (layer.route) return Object.keys(layer.route.methods).map((m) => `${m.toUpperCase()} ${layer.route.path}`);
    return layer.handle?.stack ? routesOf(layer.handle.stack) : [];
  });
}

test('every route of the app has a case in this test', () => {
  const routes = routesOf(app.express.router.stack).sort();
  assert.ok(routes.includes('GET /health') && routes.length >= 10, routes.join(', '));
  assert.deepEqual(Object.keys(CASES).sort(), routes);
});

test('README.md lists exactly the routes this test covers', async () => {
  const readme = await readFile(new URL('../README.md', import.meta.url), 'utf8');
  const section = readme.split('## Rute acoperite de testul de anonimat')[1].split('\n## ')[0];
  const listed = [...section.matchAll(/^- `([A-Z]+ \/\S*)`/gm)].map((m) => m[1]);
  assert.deepEqual(listed.sort(), Object.keys(CASES).sort());
});
