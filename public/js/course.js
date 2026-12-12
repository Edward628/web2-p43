// DS-p43-course: the questions of a course, newest first, from
// GET /api/courses/:id, its /questions, /answer-counts and /vote-counts (C-001). The
// list comes whole, so the folder filter works here, without another request.
// Text is set with textContent only.
import { askUrl, idFromUrl, loadPage, questionUrl } from './page.js';
import { ROLE, describeAuthor, formatCount, formatWhen } from './format.js';
import { icon, textElement } from './posts.js';

const courseId = idFromUrl('course');
const byId = (id) => document.getElementById(id);
const folder = byId('folder');
const questions = byId('questions');

const COPY = { emptyFolder: (name) => `Nicio întrebare în ${name}.` };

// On one line: Ana Pop · anonim pentru colegi
function authorFact(question) {
  const { name, level, hidden } = describeAuthor(question);
  const fact = textElement('span', level ? `${name} · ${level.toLowerCase()}` : name);
  if (hidden) fact.prepend(icon('hidden'));
  return fact;
}

// answers: { count, validated }, votes: { count }, or undefined when there is none
function questionRow(question, folderName, answers, votes) {
  const item = document.createElement('li');
  const link = textElement('a', question.title);
  link.href = questionUrl(courseId, question.id);
  const facts = textElement('p', '', 'facts');
  facts.append(textElement('span', folderName), authorFact(question), textElement('span', formatWhen(question.createdAt)));
  facts.append(textElement('span', answers ? formatCount(answers.count, 'răspuns', 'răspunsuri') : 'niciun răspuns'));
  if (votes) facts.append(textElement('span', votes.count === 1 ? '1 vrea să știe' : `${votes.count} vor să știe`));
  if (answers?.validated) {
    const validated = textElement('span', 'Răspuns validat', 'ok');
    validated.prepend(icon('check'));
    facts.append(validated);
  }
  item.append(link, facts);
  return item;
}

function showCourse({ course }, { questions: all }, { answerCounts }, { voteCounts }) {
  byId('course-name').textContent = course.name;
  byId('role').textContent = ROLE[course.role];
  for (const link of document.querySelectorAll('.ask-link')) link.href = askUrl(course.id);

  const folderNames = new Map(course.folders.map(({ id, name }) => [id, name]));
  const answers = new Map(answerCounts.map((counts) => [counts.questionId, counts]));
  const votes = new Map(voteCounts.map((counts) => [counts.questionId, counts]));
  const choices = course.folders.map(({ id, name }) => {
    const option = textElement('option', name);
    option.value = id;
    return option;
  });
  const chosen = folder.value;
  folder.replaceChildren(folder.options[0], ...choices); // "Toate" stays first
  folder.value = chosen;

  function showQuestions() {
    const id = Number(folder.value); // 0: all of them
    const shown = all.filter((question) => !id || question.folderId === id);
    questions.replaceChildren(...shown.map((question) => (
      questionRow(question, folderNames.get(question.folderId), answers.get(question.id), votes.get(question.id))
    )));
    questions.hidden = !shown.length;
    byId('empty-folder').hidden = !all.length || shown.length > 0;
    byId('empty-folder-title').textContent = COPY.emptyFolder(folderNames.get(id));
  }
  folder.onchange = showQuestions;
  showQuestions();
  byId('ask').hidden = !all.length; // the empty state has its own
  byId('list-head').hidden = !all.length;
  byId('empty').hidden = all.length > 0;
}

const load = () => loadPage(['', '/questions', '/answer-counts', '/vote-counts'].map((path) => `/api/courses/${courseId}${path}`), showCourse);
load();

// Back from a question, the browser may show this page as it was: without the new
// question or answer.
globalThis.addEventListener('pageshow', (event) => {
  if (event.persisted) load();
});
