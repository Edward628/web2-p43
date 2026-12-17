// Which answer gets an email, and what the email says (D-028). An email names
// no one: it says which questions got how many new answers, with their links,
// and the page shows the rest under the usual rules (D-010).

// The question's author gets one when they are a student of the course, the
// answer is not their own and their setting is on. Staff get none (D-009).
// SQL run in the same statement as the answer's insert, so both are saved
// together; the arguments are SQL expressions for the answer, its author and
// the question.
export const queueAnswerEmail = (answer, author, question) => `
  INSERT INTO email_outbox (kind, user_id, answer_id)
  SELECT 'answer', q.author_id, ${answer}
  FROM questions q
  JOIN course_members m ON m.course_id = q.course_id AND m.user_id = q.author_id
  LEFT JOIN notification_settings s ON s.user_id = q.author_id
  WHERE q.id = ${question} AND q.author_id <> ${author} AND m.role = 'student' AND coalesce(s.notify_answers, true)
  RETURNING user_id`;

// Romanian: 1 răspuns nou, 2–19 răspunsuri noi, 20 de răspunsuri noi.
function newAnswers(n) {
  if (n === 1) return '1 răspuns nou';
  const de = n % 100 >= 20 || n % 100 === 0 ? 'de ' : '';
  return `${n} ${de}răspunsuri noi`;
}

// rows: one per answer, with course_id, question_id and title.
export function answerEmail(appUrl, rows) {
  const questions = Map.groupBy(rows, (row) => row.question_id);
  const lines = [...questions.values()].map((answers) => {
    const { course_id: courseId, question_id: questionId, title } = answers[0];
    return `${newAnswers(answers.length)} la întrebarea „${title}”:\n${appUrl}/question.html?course=${courseId}&question=${questionId}`;
  });
  return {
    subject: questions.size === 1 && rows.length === 1 ? 'Răspuns nou la întrebarea ta' : (questions.size === 1 ? 'Răspunsuri noi la întrebarea ta' : 'Răspunsuri noi la întrebările tale'),
    text: `${lines.join('\n\n')}\n\n—\nPrimești acest e-mail pentru că ai pus întrebarea. Îl poți opri din pagina Notificări: ${appUrl}/settings.html\n`,
  };
}
