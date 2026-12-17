// The digest (M-07 N2, D-004, D-027, D-028): who gets it, which period it
// covers, that it is sent once per period, and the job route that runs it.
// runDigest is called with a fixed time; the route uses the real one.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { migrate, createPool, resetDb, createUser, createCourse, startApp, request } from './helpers.js';

const APP_URL = 'https://p43.example.org';
const SECRET = 'a-long-random-job-secret-for-tests';
const runDigest = (...args) => import('../src/digest.js').then((m) => m.runDigest(...args));
const createMailer = (...args) => import('../src/mail.js').then((m) => m.createMailer(...args));

// Monday 21 December 2026, 07:17 in Bucharest (UTC+2).
const MONDAY = '2026-12-21T05:17:00Z';
const TUESDAY = '2026-12-22T05:17:00Z';
const local = (day, time = '12:00') => `${day}T${time}:00+02:00`;

const PEOPLE = {
  daily: { email: 'daily@studenti.ro', displayName: 'Zoe Zilnicescu' },
  weekly: { email: 'weekly@studenti.ro', displayName: 'Victor Saptamanescu' },
  off: { email: 'off@studenti.ro', displayName: 'Oana Opritescu' },
  asker: { email: 'asker@studenti.ro', displayName: 'Barbu Intrebescu' },
  prof: { email: 'prof@ulbs.ro', displayName: 'Pavel Numescu' },
  reserved: { email: 'reserved@ceva.test', displayName: 'Rezervat Test' },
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
let mailer;
let course;
let other; // a course where „daily” is the professor
const people = {};

before(async () => {
  await migrate('up');
  pool = createPool();
  mailer = await createMailer(pool, { transport, from: 'p43@pilot-mail.ro', appUrl: APP_URL });
});
after(async () => {
  await pool.end();
});
beforeEach(async () => {
  await resetDb(pool);
  transport.sent = [];
  transport.failing = false;
  for (const [key, person] of Object.entries(PEOPLE)) {
    people[key] = await createUser(pool, { ...person, role: 'user' });
  }
  course = await createCourse(pool, {
    name: 'Ingineria sistemelor de programare',
    members: {
      [people.daily.id]: 'student', [people.weekly.id]: 'student', [people.off.id]: 'student',
      [people.asker.id]: 'student', [people.prof.id]: 'professor', [people.reserved.id]: 'student',
    },
    folders: ['Teme', 'Examen'],
  });
  other = await createCourse(pool, { name: 'Alt curs', members: { [people.daily.id]: 'professor', [people.asker.id]: 'student' }, folders: ['Altele'] });
  await setDigest('daily', 'daily');
  await setDigest('weekly', 'weekly');
  await setDigest('reserved', 'daily');
  await setDigest('prof', 'daily');
});

async function setDigest(who, digest, notifyAnswers = true) {
  await pool.query(
    `INSERT INTO notification_settings (user_id, notify_answers, digest) VALUES ($1, $2, $3)
     ON CONFLICT (user_id) DO UPDATE SET notify_answers = excluded.notify_answers, digest = excluded.digest`,
    [people[who].id, notifyAnswers, digest],
  );
}

async function question(title, createdAt, { author = 'asker', inCourse = course, folder = 'Teme', mergedInto = null } = {}) {
  const { rows } = await pool.query(
    `INSERT INTO questions (course_id, folder_id, author_id, anonymity, title, body, created_at, merged_into)
     SELECT $1, id, $2, 'anonymous_to_professor', $3, 'Text', $4, $6 FROM folders WHERE course_id = $1 AND name = $5 RETURNING id`,
    [inCourse.id, people[author].id, title, createdAt, folder, mergedInto],
  );
  return rows[0].id;
}

async function answer(questionId, author, createdAt) {
  await pool.query(
    `INSERT INTO answers (question_id, author_id, author_role, anonymity, body, created_at) VALUES ($1, $2, 'student', 'anonymous_to_professor', 'R', $3)`,
    [questionId, people[author].id, createdAt],
  );
}

const to = (who) => transport.sent.filter((email) => email.to === PEOPLE[who].email);
const run = (now) => runDigest(pool, mailer, now);

test('the daily digest: yesterday\'s new questions in the courses where one is a student', async () => {
  const kept = await question('Cum pornesc Docker?', local('2026-12-20', '09:00'), { folder: 'Teme' });
  await question('Ce intră la examen?', local('2026-12-20', '23:59'), { folder: 'Examen' });
  await question('Prea veche', local('2026-12-19', '23:59'));
  await question('De azi', local('2026-12-21', '00:00'));
  await question('Din alt curs', local('2026-12-20'), { inCourse: other, folder: 'Altele' });
  await question('Duplicat', local('2026-12-20'), { mergedInto: kept });
  await question('A mea', local('2026-12-20'), { author: 'daily' });

  await run(MONDAY);
  const [email, ...more] = to('daily');
  assert.equal(more.length, 0);
  assert.equal(email.subject, 'Întrebările noi de ieri');
  assert.match(email.text, /Ingineria sistemelor de programare: 2 întrebări noi/);
  assert.match(email.text, /„Cum pornesc Docker\?” \(Teme\)/);
  assert.match(email.text, /„Ce intră la examen\?” \(Examen\)/);
  assert.ok(email.text.includes(`${APP_URL}/question.html?course=${course.id}&question=${kept}`));
  for (const title of ['Prea veche', 'De azi', 'Din alt curs', 'Duplicat', 'A mea']) assert.ok(!email.text.includes(title), title);

  assert.equal(to('off').length, 0, 'the digest is off by default');
  assert.equal(to('prof').length, 0, 'staff get none, even with the setting on');
  assert.equal(to('reserved').length, 0, 'a reserved test domain is never sent to');
  const { rows } = await pool.query("SELECT status FROM email_outbox o JOIN digest_log d ON d.id = o.digest_id WHERE d.user_id = $1", [people.reserved.id]);
  assert.deepEqual(rows, [{ status: 'skipped' }]);
});

test('one digest per period: a repeated run sends nothing, the next day covers only that day', async () => {
  await question('Luni', local('2026-12-20'));
  await run(MONDAY);
  await run(MONDAY);
  await run('2026-12-21T20:00:00Z');
  assert.equal(to('daily').length, 1);

  await question('Marti', local('2026-12-21'));
  await run(TUESDAY);
  assert.equal(to('daily').length, 2);
  assert.ok(to('daily')[1].text.includes('„Marti”') && !to('daily')[1].text.includes('„Luni”'));
});

test('a missed run is caught up by the next one, at most 7 days back', async () => {
  await question('Miercuri', local('2026-12-16'));
  await run('2026-12-17T05:17:00Z');
  assert.ok(to('daily')[0].text.includes('„Miercuri”'));
  await question('Joi', local('2026-12-17'));
  await question('Vineri', local('2026-12-18'));
  await question('Duminica', local('2026-12-20'));
  await run(MONDAY);
  const last = to('daily').at(-1);
  assert.equal(to('daily').length, 2);
  for (const day of ['Joi', 'Vineri', 'Duminica']) assert.ok(last.text.includes(`„${day}”`), day);
  assert.ok(!last.text.includes('„Miercuri”'));

  // Weeks later, the catch-up stops at 7 days.
  await question('Acum 8 zile', local('2027-01-10'));
  await question('Acum 2 zile', local('2027-01-16'));
  await run('2027-01-18T05:17:00Z');
  assert.ok(to('daily').at(-1).text.includes('„Acum 2 zile”') && !to('daily').at(-1).text.includes('„Acum 8 zile”'));
});

test('an empty period sends nothing, and is not sent later either', async () => {
  await run(MONDAY);
  assert.equal(transport.sent.length, 0);
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM email_outbox')).rows[0].n, 0);
  await question('Tarzie, dar din perioada trecuta', local('2026-12-20'));
  await run('2026-12-21T09:00:00Z');
  assert.equal(to('daily').length, 0);
});

test('the weekly digest: last week, Monday to Sunday, once', async () => {
  await question('Luni trecut', local('2026-12-14', '00:00'));
  await question('Duminica', local('2026-12-20', '23:00'));
  await question('Cu doua saptamani in urma', local('2026-12-13'));
  await run(MONDAY);
  await run(TUESDAY);
  const [email, ...more] = to('weekly');
  assert.equal(more.length, 0);
  assert.equal(email.subject, 'Întrebările noi din săptămâna trecută');
  assert.ok(email.text.includes('„Luni trecut”') && email.text.includes('„Duminica”'));
  assert.ok(!email.text.includes('„Cu doua saptamani in urma”'));
});

test('answers to one\'s own questions are in the digest only when answer emails are off', async () => {
  const mine = await question('Intrebarea mea', local('2026-12-10'), { author: 'daily' });
  await answer(mine, 'asker', local('2026-12-20', '10:00'));
  await answer(mine, 'weekly', local('2026-12-20', '11:00'));
  await answer(mine, 'daily', local('2026-12-20', '12:00'));
  await run(MONDAY);
  assert.equal(to('daily').length, 0, 'answer emails on: they were already told');

  await pool.query('TRUNCATE digest_log CASCADE');
  await setDigest('daily', 'daily', false);
  await run(MONDAY);
  const [email] = to('daily');
  assert.match(email.text, /Răspunsuri noi la întrebările tale/);
  assert.match(email.text, /2 răspunsuri noi la „Intrebarea mea”/);
});

test('a digest names no one', async () => {
  for (const author of ['asker', 'weekly', 'off']) await question(`De la ${author}`, local('2026-12-20'), { author });
  await setDigest('daily', 'daily', false);
  const mine = await question('Intrebarea mea', local('2026-12-10'), { author: 'daily' });
  await answer(mine, 'asker', local('2026-12-20'));
  await run(MONDAY);
  assert.equal(to('daily').length, 1);
  const text = `${to('daily')[0].subject}\n${to('daily')[0].text}`.toLowerCase();
  assert.ok(!text.includes('@'));
  for (const person of Object.values(PEOPLE)) {
    for (const part of person.displayName.split(' ')) assert.ok(!text.includes(part.toLowerCase()), part);
  }
});

test('a failed send stays pending and the next run sends it, with waiting answer emails', async () => {
  await question('Ieri', local('2026-12-20'));
  transport.failing = true;
  await run(MONDAY);
  assert.equal(transport.sent.length, 0);
  transport.failing = false;
  await run('2026-12-21T06:17:00Z');
  assert.equal(to('daily').length, 1);
  assert.ok(to('daily')[0].text.includes('„Ieri”'));
});

test('the job route: only with the secret; off without one', async () => {
  const app = await startApp({ DIGEST_JOB_SECRET: SECRET }, { transport });
  const bare = await startApp({}, { transport });
  try {
    const job = (base, auth, method = 'POST') => fetch(`${base}/api/jobs/digest`, { method, headers: auth ? { Authorization: auth } : {} });
    assert.equal((await job(app.baseUrl)).status, 401);
    assert.equal((await job(app.baseUrl, 'Bearer wrong')).status, 401);
    assert.equal((await job(app.baseUrl, SECRET)).status, 401);
    assert.equal((await job(bare.baseUrl, `Bearer ${SECRET}`)).status, 503);
    const res = await job(app.baseUrl, `Bearer ${SECRET}`);
    assert.equal(res.status, 200);
    assert.deepEqual(Object.keys(await res.json()).sort(), ['mail', 'queued']);
    assert.equal((await request(app.baseUrl, '/api/jobs/digest')).status, 404);
  } finally {
    await app.stop();
    await bare.stop();
  }
});
