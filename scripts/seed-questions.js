// Example questions and answers for the test course (D-014), for demos: different
// folders and anonymity levels, a near-duplicate pair for the merge (D-019), and
// questions without a staff answer for the SLA (D-024). All names are the test
// accounts'. A question is added with its answers only when the test course has
// no question with its title yet, so a second run adds nothing, and nothing
// already there is changed or deleted (a merge or an edit done in a demo stays).
// author: the key of a test account; student2 falls back to student when the
// second test student is not set. hoursAgo: when it was asked, from the first run.
export const QUESTIONS = [
  {
    folder: 'Teme și laborator', author: 'student', anonymity: 'anonymous_to_classmates', hoursAgo: 96,
    title: 'Cum pornesc baza de date în Docker la laborator?',
    body: 'Am rulat `docker compose up`, dar testele spun `ECONNREFUSED 127.0.0.1:5432`. Ce am greșit?',
    answers: [
      {
        author: 'assistant', anonymity: 'public', hoursAgo: 90, validated: true,
        body: 'Containerul pornește, dar Postgres mai are nevoie de câteva secunde. Folosește `docker compose up -d --wait`: așteaptă până trece verificarea de sănătate.',
      },
      {
        author: 'student2', anonymity: 'public', hoursAgo: 88,
        body: 'La mine a mers după ce am oprit Postgres-ul instalat local, care ocupa portul 5432.',
      },
    ],
  },
  {
    folder: 'Proiect', author: 'student2', anonymity: 'public', hoursAgo: 52,
    title: 'Se poate prezenta proiectul și în altă săptămână?',
    body: 'În săptămâna prezentărilor am două examene. Se poate muta prezentarea?',
    answers: [
      {
        author: 'professor', anonymity: 'public', hoursAgo: 30, validated: true,
        body: 'Da, cu o săptămână mai târziu. Scrieți-mi până vineri ce zi vă convine.',
      },
    ],
  },
  {
    folder: 'Examen', author: 'student', anonymity: 'anonymous_to_professor', hoursAgo: 72,
    title: 'Ce capitole intră la examen?',
    body: 'Intră și capitolul despre testare, sau doar cele de până la vacanță?',
    answers: [],
  },
  {
    folder: 'Teme și laborator', author: 'student2', anonymity: 'public', hoursAgo: 20,
    title: 'Nu pornește baza de date în Docker la laboratorul 5',
    body: 'După `docker compose up` aplicația nu se poate conecta la baza de date. Mai pățește cineva?',
    answers: [
      {
        author: 'student', anonymity: 'anonymous_to_classmates', hoursAgo: 18,
        body: 'Cred că e aceeași problemă ca la întrebarea despre Docker de săptămâna trecută.',
      },
    ],
  },
  {
    folder: 'Logistică', author: 'student', anonymity: 'public', hoursAgo: 5,
    title: 'Laboratorul de joi se mută în altă sală?',
    body: 'Am auzit că sala obișnuită e ocupată joi. Unde ne vedem?',
    answers: [
      { author: 'student2', anonymity: 'anonymous_to_professor', hoursAgo: 4, body: 'Eu știu că tot în sala obișnuită, dar nu sunt sigur.' },
    ],
  },
];

// members: key → { id, role } of the test accounts in the course.
export async function seedQuestions(client, courseId, members) {
  const member = (key) => members[key] ?? members.student;
  let added = 0;
  for (const question of QUESTIONS) {
    const { rows: existing } = await client.query('SELECT 1 FROM questions WHERE course_id = $1 AND title = $2', [courseId, question.title]);
    if (existing.length) continue;
    const { rows: [{ id }] } = await client.query(
      `INSERT INTO questions (course_id, folder_id, author_id, anonymity, title, body, created_at)
       SELECT $1, id, $3, $4, $5, $6, now() - make_interval(hours => $7) FROM folders WHERE course_id = $1 AND name = $2
       RETURNING id`,
      [courseId, question.folder, member(question.author).id, question.anonymity, question.title, question.body, question.hoursAgo],
    );
    for (const answer of question.answers) {
      const author = member(answer.author);
      await client.query(
        `INSERT INTO answers (question_id, author_id, author_role, anonymity, body, created_at, validated_at)
         VALUES ($1, $2, $3, $4, $5, now() - make_interval(hours => $6), CASE WHEN $7 THEN now() - make_interval(hours => $6) END)`,
        [id, author.id, author.role, answer.anonymity, answer.body, answer.hoursAgo, Boolean(answer.validated)],
      );
    }
    added += 1;
  }
  return added;
}
