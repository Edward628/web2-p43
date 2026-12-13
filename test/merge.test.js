// Merging duplicates (D-019): only a link changes, so every question keeps its
// author, level, answers, comments and votes, and can be separated again.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { migrate, createPool, resetDb, createUser, createCourse, startApp, request, login } from './helpers.js';

const SEEN_BY = { public: ['dan', 'vera', 'assistant', 'professor'], anonymous_to_classmates: ['assistant', 'professor'], anonymous_to_professor: [] };
const LEVELS = Object.keys(SEEN_BY);
const ROLE = { ana: 'student', ion: 'student', dan: 'student', vera: 'student', assistant: 'assistant', professor: 'professor' };
let pool;
let app;
let course;
let folderId;
const people = {};

before(async () => {
  await migrate('up');
  pool = createPool();
  app = await startApp();
});
after(async () => {
  await app.stop();
  await pool.end();
});
beforeEach(async () => {
  await resetDb(pool);
  const members = {};
  for (const [who, role] of Object.entries(ROLE)) {
    const user = await createUser(pool, { email: `${who}@example.test`, role: 'user', displayName: `Nume-${who}` });
    people[who] = { ...user, cookie: (await login(app.baseUrl, user.email, user.password)).cookie };
    members[user.id] = role;
  }
  course = await createCourse(pool, { members, folders: ['Teme'] });
  folderId = (await pool.query('SELECT id FROM folders')).rows[0].id;
});

const inCourse = (path, courseId = course.id) => `/api/courses/${courseId}${path}`;
const send = (method, path, who, body) => request(app.baseUrl, inCourse(path), { method, cookie: people[who].cookie, body });
const get = async (path, who = 'dan') => {
  const res = await send('GET', path, who);
  assert.equal(res.status, 200, path);
  return res.json();
};
async function create(path, who, body, kind) {
  const res = await send('POST', path, who, body);
  assert.equal(res.status, 201, path);
  return (await res.json())[kind].id;
}
const ask = (who = 'ana', title = 'Titlu', anonymity = 'public') => create('/questions', who, { title, body: `Text ${title}`, folderId, anonymity }, 'question');
const answer = (question, who = 'dan', anonymity = undefined) => (
  create(`/questions/${question}/answers`, who, { body: 'Raspuns', anonymity: anonymity ?? (ROLE[who] === 'student' ? 'public' : undefined) }, 'answer')
);
const merge = (id, into, who = 'professor') => send('PUT', `/questions/${id}/merge`, who, { into });
const separate = (id, who = 'professor') => send('DELETE', `/questions/${id}/merge`, who);
async function merged(id, into, who) {
  assert.equal((await merge(id, into, who)).status, 204);
}
async function refused(res, status, error) {
  assert.equal(res.status, status);
  assert.deepEqual(await res.json(), { error });
}
const links = async () => Object.fromEntries((await pool.query('SELECT id, merged_into FROM questions ORDER BY id')).rows.map((r) => [r.id, r.merged_into]));
const listed = async (who) => (await get('/questions', who)).questions.map(({ id }) => id).sort((a, b) => a - b);
const duplicatesOf = (id, who) => get(`/questions/${id}/duplicates`, who);
const votes = async (id, who) => {
  const found = (await get('/vote-counts', who)).voteCounts.find((v) => v.questionId === id);
  return found ? [found.count, found.mine] : [0, false];
};
const vote = async (method, id, who) => {
  const res = await send(method, `/questions/${id}/vote`, who);
  assert.equal(res.status, 200);
  const { count, mine } = (await res.json()).vote;
  return [count, mine];
};

test('merging and separating changes only the link: every post, level, vote and validation stays as it was', async () => {
  const a = await ask('ana', 'A', 'anonymous_to_professor');
  const b = await ask('ion', 'B', 'anonymous_to_classmates');
  for (const id of [a, b]) {
    const answerId = await answer(id, 'dan', 'anonymous_to_professor');
    await create(`/questions/${id}/answers/${answerId}/comments`, 'vera', { body: 'C', anonymity: 'anonymous_to_classmates' }, 'comment');
    assert.equal((await send('PUT', `/questions/${id}/answers/${answerId}/validation`, 'professor')).status, 204);
    await vote('PUT', id, 'vera');
  }
  const everything = async () => {
    const rows = [];
    for (const table of ['questions', 'answers', 'comments', 'question_votes']) rows.push((await pool.query(`SELECT * FROM ${table} ORDER BY 1, 2`)).rows);
    return { links: rows[0].map((q) => q.merged_into), posts: rows.map((list) => list.map((row) => ({ ...row, merged_into: undefined }))) };
  };
  const before = await everything();
  await merged(b, a);
  const during = await everything();
  assert.deepEqual(during.links, [null, a]);
  assert.deepEqual(during.posts, before.posts);
  assert.equal((await separate(b)).status, 204);
  assert.deepEqual(await everything(), before);
});

test('the list shows only the earlier question; both pages link to each other', async () => {
  const a = await ask('ana', 'A');
  const b = await ask('ion', 'B');
  const answerId = await answer(b);
  const commentId = await create(`/questions/${b}/answers/${answerId}/comments`, 'vera', { body: 'C', anonymity: 'public' }, 'comment');
  assert.deepEqual(await duplicatesOf(a), { mergedInto: null, duplicates: [] });
  await merged(b, a);
  assert.deepEqual(await listed(), [a]);
  assert.deepEqual(await duplicatesOf(b), { mergedInto: { id: a, title: 'A' }, duplicates: [] });
  const { mergedInto, duplicates } = await duplicatesOf(a);
  assert.equal(mergedInto, null);
  const { question } = await get(`/questions/${b}`);
  const { answers } = await get(`/questions/${b}/answers`);
  const { comments } = await get(`/questions/${b}/comments`);
  assert.deepEqual([answers[0].id, comments[0].id], [answerId, commentId]);
  assert.deepEqual(duplicates, [{ ...question, answers, comments }]);
  assert.equal((await separate(b)).status, 204);
  assert.deepEqual(await listed(), [a, b]);
  assert.deepEqual(await duplicatesOf(a), { mergedInto: null, duplicates: [] });
});

test('at every pair of levels, each viewer sees each author only as that question’s own level says', async () => {
  for (const first of LEVELS) {
    for (const second of LEVELS) {
      const a = await ask('ana', 'A', first);
      const b = await ask('ion', 'B', second);
      await answer(b, 'ion', second);
      await merged(b, a);
      for (const who of ['dan', 'assistant', 'professor']) {
        const where = `${first} + ${second} as ${who}`;
        const { question } = await get(`/questions/${a}`, who);
        const res = await send('GET', `/questions/${a}/duplicates`, who);
        const text = await res.text();
        const [duplicate] = JSON.parse(text).duplicates;
        const seen = (level, name) => (SEEN_BY[level].includes(who) ? [{ displayName: name }, level] : [null, null]);
        assert.deepEqual([question.author, question.anonymity], seen(first, 'Nume-ana'), where);
        assert.deepEqual([duplicate.author, duplicate.anonymity], seen(second, 'Nume-ion'), where);
        assert.deepEqual([duplicate.answers[0].author, duplicate.answers[0].anonymity], seen(second, 'Nume-ion'), where);
        assert.equal(text.includes('Nume-ion'), SEEN_BY[second].includes(who), where);
        assert.ok(!text.includes('Nume-ana') && !text.includes('example.test'), where);
      }
      assert.equal((await duplicatesOf(a, 'ion')).duplicates[0].mine, true);
      assert.equal((await duplicatesOf(a, 'ana')).duplicates[0].mine, false);
    }
  }
});

test('several duplicates of one question never take each other’s author or level', async () => {
  const a = await ask('ana', 'A');
  const asked = [['ion', 'public'], ['vera', 'anonymous_to_professor'], ['dan', 'anonymous_to_classmates'], ['vera', 'public']];
  for (const [who, level] of asked) await merged(await ask(who, 'D', level), a);
  for (const viewer of ['ana', 'assistant', 'professor']) {
    const { duplicates } = await duplicatesOf(a, viewer);
    const expected = asked.map(([who, level]) => (
      level === 'public' || (SEEN_BY[level].includes(viewer)) ? [`Nume-${who}`, level] : [undefined, null]
    ));
    assert.deepEqual(duplicates.map(({ author, anonymity }) => [author?.displayName, anonymity]), expected, viewer);
  }
});

test('only staff merge and separate, assistants too', async () => {
  const a = await ask();
  const b = await ask();
  for (const who of ['ana', 'dan']) {
    await refused(await merge(b, a, who), 403, 'forbidden');
    await refused(await separate(b, who), 403, 'forbidden');
  }
  assert.deepEqual(await links(), { [a]: null, [b]: null });
  await merged(b, a, 'assistant');
  assert.equal((await separate(b, 'assistant')).status, 204);
  assert.equal((await separate(b, 'assistant')).status, 204); // twice changes nothing more
  assert.deepEqual(await links(), { [a]: null, [b]: null });
});

test('only into an earlier question of the same course, that is not a duplicate', async () => {
  const other = await createCourse(pool, { name: 'Alt curs', members: { [people.professor.id]: 'professor' }, folders: ['X'] });
  const { rows: [foreign] } = await pool.query(
    `INSERT INTO questions (course_id, folder_id, author_id, anonymity, title, body)
     SELECT course_id, id, $2, 'public', 'T', 'B' FROM folders WHERE course_id = $1 RETURNING id`, [other.id, people.professor.id],
  );
  const a = await ask();
  const b = await ask();
  const c = await ask();
  for (const [id, into] of [[a, b], [a, a], [b, foreign.id], [b, 999_999], [b, 0], [b, String(a)], [b, null], [b, undefined], [b, 2 ** 40]]) {
    await refused(await merge(id, into), 400, 'bad_request');
  }
  for (const id of [foreign.id, 999_999, 'abc']) {
    await refused(await merge(id, a), 404, 'not_found');
    await refused(await separate(id), 404, 'not_found');
    assert.equal((await send('GET', `/questions/${id}/duplicates`, 'dan')).status, 404);
  }
  await merged(b, a);
  await refused(await merge(c, b), 409, 'merged'); // the earlier one is a duplicate itself
  await merged(b, a); // again: nothing changes
  const d = await ask();
  await merged(d, c);
  await refused(await merge(d, a), 409, 'merged'); // separate it first
  assert.deepEqual(await links(), { [foreign.id]: null, [a]: null, [b]: a, [c]: null, [d]: c });
});

test('the duplicates of a merged question follow it, with no chain, and each is separated on its own', async () => {
  const [a, b, c, d] = [await ask(), await ask(), await ask(), await ask()];
  await merged(c, b);
  await merged(d, b);
  await merged(b, a);
  assert.deepEqual(await links(), { [a]: null, [b]: a, [c]: a, [d]: a });
  assert.deepEqual((await duplicatesOf(a)).duplicates.map(({ id }) => id), [b, c, d]);
  assert.deepEqual((await duplicatesOf(c)).mergedInto.id, a);
  assert.equal((await separate(b)).status, 204);
  assert.deepEqual(await links(), { [a]: null, [b]: null, [c]: a, [d]: a }); // C stays with A
  assert.equal((await separate(c)).status, 204);
  assert.equal((await separate(d)).status, 204);
  assert.deepEqual(await listed(), [a, b, c, d]);
});

test('two merges at the same moment never make a chain', async () => {
  for (let i = 0; i < 15; i += 1) {
    const [a, b, c] = [await ask(), await ask(), await ask()];
    const results = await Promise.all([merge(b, a, 'professor'), merge(c, b, 'assistant')]);
    assert.equal(results[0].status, 204);
    assert.ok([204, 409].includes(results[1].status), String(results[1].status));
    const { rows } = await pool.query('SELECT d.id FROM questions d JOIN questions e ON e.id = d.merged_into WHERE e.merged_into IS NOT NULL');
    assert.deepEqual(rows, [], `round ${i}`);
  }
});

test('a duplicate takes no new answers; its answers still take comments, edits and the professor’s validation', async () => {
  const a = await ask();
  const b = await ask('ion');
  const answerId = await answer(b);
  await merged(b, a);
  await refused(await send('POST', `/questions/${b}/answers`, 'vera', { body: 'X', anonymity: 'public' }), 409, 'merged');
  await refused(await send('POST', `/questions/${b}/answers`, 'professor', { body: 'X' }), 409, 'merged');
  const path = `/questions/${b}/answers/${answerId}`;
  await create(`${path}/comments`, 'vera', { body: 'C', anonymity: 'anonymous_to_professor' }, 'comment');
  assert.equal((await send('PUT', path, 'dan', { body: 'Alt text' })).status, 204);
  await refused(await send('PUT', `${path}/validation`, 'assistant'), 403, 'forbidden');
  assert.equal((await send('PUT', `${path}/validation`, 'professor')).status, 204);
  assert.equal((await get(`/questions/${b}/answers`)).answers.length, 1);
  await answer(a, 'vera');
});

test('the author of a duplicate still edits it and changes its level', async () => {
  const a = await ask('ana', 'A');
  const b = await ask('ion', 'B', 'public');
  await merged(b, a);
  const edit = { title: 'B nou', body: 'Text', folderId, anonymity: 'anonymous_to_professor' };
  assert.equal((await send('PUT', `/questions/${b}`, 'ion', edit)).status, 204);
  const [duplicate] = (await duplicatesOf(a, 'professor')).duplicates;
  assert.deepEqual([duplicate.title, duplicate.author, duplicate.anonymity], ['B nou', null, null]);
  assert.equal((await links())[b], a);
});

test('the earlier question counts the answers of its duplicates, and is validated if one of them is', async () => {
  const [a, b, c] = [await ask(), await ask(), await ask()];
  await answer(a);
  const answerId = await answer(b);
  await answer(b, 'vera');
  await send('PUT', `/questions/${b}/answers/${answerId}/validation`, 'professor');
  await merged(b, a);
  await merged(c, a);
  assert.deepEqual((await get('/answer-counts')).answerCounts, [{ questionId: a, count: 3, validated: true }]);
  await separate(b);
  assert.deepEqual((await get('/answer-counts')).answerCounts, [{ questionId: a, count: 1, validated: false }, { questionId: b, count: 2, validated: true }]);
});

test('votes are counted together, each voter once; pressing again takes all of mine back', async () => {
  const [a, b, c] = [await ask('ana'), await ask('ion'), await ask('ion')];
  await vote('PUT', a, 'dan');
  for (const id of [b, c]) await vote('PUT', id, 'dan');
  await vote('PUT', b, 'vera');
  await vote('PUT', c, 'professor');
  await merged(b, a);
  await merged(c, a);
  assert.deepEqual(await votes(a, 'dan'), [3, true]);
  assert.deepEqual(await votes(a, 'vera'), [3, true]); // voted only on a duplicate
  assert.deepEqual(await votes(a, 'assistant'), [3, false]);
  assert.deepEqual(await votes(b, 'vera'), [2, true]); // the duplicate's own page: its own votes
  assert.deepEqual(await vote('PUT', a, 'assistant'), [4, true]);
  assert.deepEqual(await vote('DELETE', a, 'dan'), [3, false]);
  const { rows } = await pool.query('SELECT 1 FROM question_votes WHERE user_id = $1', [people.dan.id]);
  assert.equal(rows.length, 0);
  await separate(b);
  assert.deepEqual(await votes(a, 'vera'), [2, false]);
  assert.deepEqual(await votes(b, 'vera'), [1, true]);
});

test('a duplicate takes no new votes, but a vote can be taken back', async () => {
  const a = await ask('ana');
  const b = await ask('ion');
  await vote('PUT', b, 'dan');
  await vote('PUT', a, 'dan');
  await merged(b, a);
  await refused(await send('PUT', `/questions/${b}/vote`, 'vera'), 409, 'merged');
  assert.deepEqual(await vote('DELETE', b, 'dan'), [0, false]);
  assert.deepEqual(await votes(a, 'dan'), [1, true]); // the one on the earlier question stays
});

test('a vote of the earlier question’s author on the duplicate is not counted there, but stays and comes back', async () => {
  const a = await ask('ana', 'A');
  const b = await ask('ion', 'B');
  await vote('PUT', b, 'ana');
  await merged(b, a);
  assert.deepEqual(await votes(a, 'ana'), [0, false]);
  assert.deepEqual(await votes(a, 'dan'), [0, false]);
  assert.deepEqual(await vote('PUT', a, 'dan'), [1, true]);
  await refused(await send('DELETE', `/questions/${a}/vote`, 'ana'), 403, 'own_question');
  assert.deepEqual(await votes(b, 'ana'), [1, true]); // on the duplicate's page it is still a vote
  await separate(b);
  assert.deepEqual(await votes(a, 'ana'), [1, false]);
  assert.deepEqual(await votes(b, 'ana'), [1, true]);
});

test('a title like the one of a duplicate suggests the earlier question, with all the answers', async () => {
  const similar = async (body) => (await (await send('POST', '/questions/similar', 'professor', body)).json()).questions;
  const a = await ask('ana', 'Docker: cum pornesc baza de date?');
  const b = await ask('ion', 'Eroare ECONNREFUSED la teste');
  await answer(b);
  await merged(b, a);
  const expected = { id: a, title: 'Docker: cum pornesc baza de date?', answerCount: 1, validated: false };
  assert.deepEqual(await similar({ title: 'ECONNREFUSED la teste' }), [expected]);

  // For merging: only questions earlier than the one given.
  const c = await ask('ion', 'Docker: cum pornesc baza de date');
  assert.deepEqual((await similar({ title: 'Docker: cum pornesc baza de date' })).map(({ id }) => id).sort(), [a, c]);
  assert.deepEqual(await similar({ title: 'Docker: cum pornesc baza de date', before: c }), [expected]);
  assert.deepEqual(await similar({ title: 'Docker: cum pornesc baza de date', before: a }), []);
  for (const before of ['1', 0, 1.5, null]) assert.equal((await send('POST', '/questions/similar', 'professor', { title: 'Docker', before })).status, 400);
});
