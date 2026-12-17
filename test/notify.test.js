// Emails about answers (M-07, D-027, D-028): who gets one, what it says, and
// the outbox that keeps an email until it is sent. The email transport is a
// fake that records what it is given.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { migrate, createPool, resetDb, createUser, createCourse, startApp, request, login } from './helpers.js';

const APP_URL = 'https://p43.example.org';
const EMAIL_ENV = { EMAIL_FROM: 'p43@pilot-mail.ro', APP_URL };

// Addresses on real-looking domains: reserved test domains are never sent to.
const PEOPLE = {
  asker: { email: 'asker@studenti.ro', role: 'student', displayName: 'Zoe Intrebescu' },
  other: { email: 'other@studenti.ro', role: 'student', displayName: 'Barbu Raspunzescu' },
  professor: { email: 'prof@ulbs.ro', role: 'professor', displayName: 'Pavel Numescu' },
  assistant: { email: 'asist@ulbs.ro', role: 'assistant', displayName: 'Sorin Ajutescu' },
  reserved: { email: 'reserved@ceva.test', role: 'student', displayName: 'Rezervat Test' },
  follower: { email: 'follower@studenti.ro', role: 'student', displayName: 'Fane Urmarescu' },
};

const transport = {
  sent: [],
  failing: false,
  async send(message) {
    if (this.failing) throw new Error('brevo: 503');
    this.sent.push(message);
  },
};

let pool;
let app;
let course;
const people = {};

before(async () => {
  await migrate('up');
  pool = createPool();
  app = await startApp(EMAIL_ENV, { transport });
});
after(async () => {
  await app.stop();
  await pool.end();
});
beforeEach(async () => {
  await resetDb(pool);
  transport.sent = [];
  transport.failing = false;
  for (const [key, person] of Object.entries(PEOPLE)) {
    const user = await createUser(pool, { ...person, role: 'user' });
    people[key] = { ...user, ...person, cookie: (await login(app.baseUrl, user.email, user.password)).cookie };
  }
  course = await createCourse(pool, {
    members: Object.fromEntries(Object.values(people).map(({ id, role }) => [id, role])), folders: ['Teme'],
  });
});

async function newQuestion(author = 'asker', title = 'Cum pornesc baza de date?') {
  const { rows } = await pool.query(
    `INSERT INTO questions (course_id, folder_id, author_id, anonymity, title, body)
     SELECT course_id, id, $2, 'public', $3, 'Text' FROM folders WHERE course_id = $1 RETURNING id`,
    [course.id, people[author].id, title],
  );
  return rows[0].id;
}

const inCourse = (path) => `/api/courses/${course.id}${path}`;
async function answer(questionId, who, anonymity = 'public') {
  const res = await request(app.baseUrl, inCourse(`/questions/${questionId}/answers`), {
    method: 'POST', cookie: people[who].cookie, body: { body: 'Rulează `docker compose up`.', ...(PEOPLE[who].role === 'student' ? { anonymity } : {}) },
  });
  assert.equal(res.status, 201);
  await app.emailIdle();
  return (await res.json()).answer.id;
}
const outbox = async () => (await pool.query('SELECT user_id, answer_id, status FROM email_outbox ORDER BY id')).rows;
const settings = (who, body) => request(app.baseUrl, '/api/me/notifications', {
  method: body ? 'PUT' : 'GET', cookie: people[who]?.cookie, body,
});

test('an answer sends one email to the student who asked, with the title and the link', async () => {
  const questionId = await newQuestion();
  const answerId = await answer(questionId, 'professor');
  assert.equal(transport.sent.length, 1);
  const [email] = transport.sent;
  assert.equal(email.to, PEOPLE.asker.email);
  assert.equal(email.from, EMAIL_ENV.EMAIL_FROM);
  assert.equal(email.subject, 'Răspuns nou la întrebarea ta');
  assert.match(email.text, /1 răspuns nou la întrebarea „Cum pornesc baza de date\?”/);
  assert.ok(email.text.includes(`${APP_URL}/question.html?course=${course.id}&question=${questionId}`));
  assert.deepEqual(await outbox(), [{ user_id: people.asker.id, answer_id: answerId, status: 'sent' }]);
});

test('no email for an answer to one\'s own question, an edit, or with the setting off', async () => {
  const questionId = await newQuestion();
  await answer(questionId, 'asker');
  assert.equal(transport.sent.length, 0);

  const answerId = await answer(questionId, 'other');
  assert.equal(transport.sent.length, 1);
  const edited = await request(app.baseUrl, inCourse(`/questions/${questionId}/answers/${answerId}`), {
    method: 'PUT', cookie: people.other.cookie, body: { body: 'Alt text' },
  });
  assert.equal(edited.status, 204);
  await app.emailIdle();
  assert.equal(transport.sent.length, 1);

  assert.equal((await settings('asker', { notifyAnswers: false, digest: 'off' })).status, 204);
  await answer(questionId, 'professor');
  assert.equal(transport.sent.length, 1);
  assert.equal((await outbox()).length, 1);
});

test('staff get no email about answers to their questions (D-009)', async () => {
  for (const who of ['professor', 'assistant']) {
    await answer(await newQuestion(who), 'other');
  }
  assert.equal(transport.sent.length, 0);
  assert.equal((await outbox()).length, 0);
});

test('a reserved test domain is never sent to: its email is marked skipped', async () => {
  const questionId = await newQuestion('reserved');
  await answer(questionId, 'professor');
  assert.equal(transport.sent.length, 0);
  assert.deepEqual((await outbox()).map((row) => row.status), ['skipped']);
});

test('a failed send stays pending, and the next send groups it with the new answer', async () => {
  const questionId = await newQuestion();
  transport.failing = true;
  await answer(questionId, 'professor');
  assert.equal(transport.sent.length, 0);
  const { rows: [failed] } = await pool.query('SELECT status, attempts, last_error FROM email_outbox');
  assert.deepEqual(failed, { status: 'pending', attempts: 1, last_error: 'brevo: 503' });

  transport.failing = false;
  await answer(questionId, 'other');
  assert.equal(transport.sent.length, 1);
  assert.match(transport.sent[0].text, /2 răspunsuri noi la întrebarea „Cum pornesc baza de date\?”/);
  assert.deepEqual((await outbox()).map((row) => row.status), ['sent', 'sent']);
});

test('answers to two questions go in one email, and parallel answers are sent once', async () => {
  const first = await newQuestion('asker', 'Prima întrebare');
  const second = await newQuestion('asker', 'A doua întrebare');
  transport.failing = true;
  await answer(first, 'professor');
  transport.failing = false;
  await Promise.all([answer(second, 'other'), answer(second, 'assistant'), answer(second, 'professor')]);
  await app.emailIdle();
  const counted = transport.sent.flatMap((email) => [...email.text.matchAll(/(\d+) răspuns/g)].map((m) => Number(m[1])));
  assert.equal(counted.reduce((a, b) => a + b, 0), 4, 'every answer told exactly once');
  assert.ok(transport.sent.some((email) => email.subject === 'Răspunsuri noi la întrebările tale' && email.text.includes('„Prima întrebare”') && email.text.includes('„A doua întrebare”')));
  assert.deepEqual((await outbox()).map((row) => row.status), ['sent', 'sent', 'sent', 'sent']);
});

test('an email names no one: not the author of the answer at any level, staff included (D-028)', async () => {
  const questionId = await newQuestion();
  for (const level of ['public', 'anonymous_to_classmates', 'anonymous_to_professor']) await answer(questionId, 'other', level);
  await answer(questionId, 'professor');
  await answer(questionId, 'assistant');
  assert.ok(transport.sent.length >= 1);
  for (const email of transport.sent) {
    const text = `${email.subject}\n${email.text}`.toLowerCase();
    assert.ok(!text.includes('@'), 'no email address in the subject or the text');
    for (const key of ['asker', 'other', 'professor', 'assistant']) {
      for (const part of [...PEOPLE[key].displayName.split(' '), PEOPLE[key].email.split('@')[0]]) {
        assert.ok(!text.includes(part.toLowerCase()), `the email contains ${part}`);
      }
    }
  }
});

async function follow(questionId, who) {
  const res = await request(app.baseUrl, inCourse(`/questions/${questionId}/follow`), { method: 'PUT', cookie: people[who].cookie });
  assert.equal(res.status, 200);
}
const sentTo = () => transport.sent.map((email) => email.to).sort();

test('an answer emails the students who follow the question too, each once (D-030)', async () => {
  const questionId = await newQuestion();
  await follow(questionId, 'follower');
  await follow(questionId, 'other');
  await answer(questionId, 'professor');
  assert.deepEqual(sentTo(), [PEOPLE.asker.email, PEOPLE.follower.email, PEOPLE.other.email].sort());
  const toFollower = transport.sent.find((email) => email.to === PEOPLE.follower.email);
  assert.equal(toFollower.subject, 'Răspuns nou la întrebarea ta');
  assert.match(toFollower.text, /1 răspuns nou la întrebarea „Cum pornesc baza de date\?”/);
  assert.ok(toFollower.text.includes(`${APP_URL}/question.html?course=${course.id}&question=${questionId}`));
  assert.equal((await outbox()).length, 3);
});

test('a follower gets no email for their own answer, nor with the setting off', async () => {
  const questionId = await newQuestion();
  await follow(questionId, 'follower');
  await follow(questionId, 'other');
  await answer(questionId, 'other');
  assert.deepEqual(sentTo(), [PEOPLE.asker.email, PEOPLE.follower.email].sort());

  transport.sent = [];
  assert.equal((await settings('follower', { notifyAnswers: false, digest: 'off' })).status, 204);
  await answer(questionId, 'professor');
  assert.deepEqual(sentTo(), [PEOPLE.asker.email, PEOPLE.other.email].sort());
});

test('a follower who is no longer a student of the course gets no email', async () => {
  const questionId = await newQuestion();
  await follow(questionId, 'follower');
  await pool.query("UPDATE course_members SET role = 'assistant' WHERE user_id = $1", [people.follower.id]);
  await answer(questionId, 'professor');
  assert.deepEqual(sentTo(), [PEOPLE.asker.email]);
});

test('a follower\'s email names no one either', async () => {
  const questionId = await newQuestion();
  await follow(questionId, 'follower');
  for (const level of ['public', 'anonymous_to_classmates', 'anonymous_to_professor']) await answer(questionId, 'other', level);
  await answer(questionId, 'professor');
  const emails = transport.sent.filter((email) => email.to === PEOPLE.follower.email);
  assert.ok(emails.length >= 1);
  for (const email of emails) {
    const text = `${email.subject}\n${email.text}`.toLowerCase();
    assert.ok(!text.includes('@'));
    for (const key of ['asker', 'other', 'professor', 'follower']) {
      for (const part of [...PEOPLE[key].displayName.split(' '), PEOPLE[key].email.split('@')[0]]) {
        assert.ok(!text.includes(part.toLowerCase()), `the email contains ${part}`);
      }
    }
  }
});

test('the settings: defaults, a change, bad values, and only with a session', async () => {
  assert.deepEqual(await (await settings('asker')).json(), { notifyAnswers: true, digest: 'off' });
  assert.equal((await settings('asker', { notifyAnswers: false, digest: 'weekly' })).status, 204);
  assert.deepEqual(await (await settings('asker')).json(), { notifyAnswers: false, digest: 'weekly' });
  assert.deepEqual(await (await settings('other')).json(), { notifyAnswers: true, digest: 'off' });
  for (const body of [{}, { notifyAnswers: 'yes', digest: 'off' }, { notifyAnswers: true, digest: 'monthly' }, { notifyAnswers: true }, []]) {
    assert.equal((await settings('asker', body)).status, 400, JSON.stringify(body));
  }
  assert.equal((await request(app.baseUrl, '/api/me/notifications')).status, 401);
  assert.equal((await request(app.baseUrl, '/api/me/notifications', { method: 'PUT', body: { notifyAnswers: true, digest: 'off' } })).status, 401);
});

test('without the email settings the answer is saved and its email waits in the outbox', async () => {
  const bare = await startApp({}, { transport });
  try {
    const { cookie } = await login(bare.baseUrl, PEOPLE.professor.email, people.professor.password);
    const questionId = await newQuestion();
    const res = await request(bare.baseUrl, inCourse(`/questions/${questionId}/answers`), { method: 'POST', cookie, body: { body: 'B' } });
    assert.equal(res.status, 201);
    await bare.emailIdle();
    assert.equal(transport.sent.length, 0);
    assert.deepEqual((await outbox()).map((row) => row.status), ['pending']);
  } finally {
    await bare.stop();
  }
});
