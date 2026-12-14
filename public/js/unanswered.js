// DS-p43-unanswered (D-024): the questions of a course without an answer from the
// professor or an assistant, oldest first, from GET /api/courses/:id, its
// /unanswered, /answer-counts and /vote-counts (C-001). Staff only: a student gets
// #forbidden. The server says what is past the SLA and how many minutes are left.
// Text is set with textContent only.
import { courseUrl, idFromUrl, loadPage, questionUrl } from './page.js';
import { formatCount, formatWhen } from './format.js';
import { authorFact, icon, textElement } from './posts.js';
import { answersText, dueText, summaryText } from './unanswered-text.js';

const courseId = idFromUrl('course');
const byId = (id) => document.getElementById(id);
for (const link of [byId('back'), ...document.querySelectorAll('.course-link')]) link.href = courseUrl(courseId);

const slaNote = (hours) => `Termenul de răspuns e de ${formatCount(hours, 'oră', 'ore')} de la întrebare, și în weekend. O întrebare iese din listă când îi răspunde profesorul sau un asistent, sau când un răspuns e validat.`;

function dueFact(question) {
  const fact = textElement('span', dueText(question.dueInMinutes, question.overdue), question.overdue ? 'late' : '');
  fact.prepend(icon(question.overdue ? 'late' : 'clock'));
  return fact;
}

function questionRow(question, folderName, answers, votes) {
  const item = document.createElement('li');
  const link = textElement('a', question.title);
  link.href = questionUrl(courseId, question.id);
  const facts = textElement('p', '', 'facts');
  facts.append(textElement('span', folderName), authorFact(question), textElement('span', formatWhen(question.createdAt)));
  facts.append(textElement('span', answersText(answers?.count ?? 0)));
  if (votes) facts.append(textElement('span', votes.count === 1 ? '1 vrea să știe' : `${votes.count} vor să știe`));
  facts.append(dueFact(question));
  item.append(link, facts);
  return item;
}

function show({ course }, { slaHours, questions }, { answerCounts }, { voteCounts }) {
  byId('back').textContent = `← ${course.name}`;
  byId('sla-note').textContent = slaNote(slaHours);
  const folderNames = new Map(course.folders.map(({ id, name }) => [id, name]));
  const answers = new Map(answerCounts.map((counts) => [counts.questionId, counts]));
  const votes = new Map(voteCounts.map((counts) => [counts.questionId, counts]));
  byId('questions').replaceChildren(...questions.map((question) => (
    questionRow(question, folderNames.get(question.folderId), answers.get(question.id), votes.get(question.id))
  )));
  const summary = summaryText(questions.length, questions.filter((question) => question.overdue).length);
  byId('summary-count').textContent = summary.count;
  byId('summary-rest').textContent = summary.rest;
  const late = byId('summary-late');
  late.textContent = summary.late;
  late.className = summary.anyLate ? 'late' : '';
  if (summary.anyLate) late.prepend(icon('late'));
  byId('summary').hidden = !questions.length;
  byId('questions').hidden = !questions.length;
  byId('empty').hidden = questions.length > 0;
}

const load = () => loadPage(['', '/unanswered', '/answer-counts', '/vote-counts'].map((path) => `/api/courses/${courseId}${path}`), show);
load();

// Back from a question that was just answered, the browser may show this page as it was.
globalThis.addEventListener('pageshow', (event) => {
  if (event.persisted) load();
});
