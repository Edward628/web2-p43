// DS-p43-stats (D-026): the professor's statistics, from GET /api/courses/:id and
// its /stats (C-001), and the link to its /export (D-033). The professor only: anyone else gets #forbidden. Aggregate
// numbers only, as the server gives them. Text is set with textContent only.
import { courseUrl, idFromUrl, loadPage } from './page.js';
import { answeredLine, durationText, formatNumber, noQuestions } from './stats-text.js';

const courseId = idFromUrl('course');
const byId = (id) => document.getElementById(id);
for (const link of [byId('back'), ...document.querySelectorAll('.course-link')]) link.href = courseUrl(courseId);

function folderRow({ name, questions }) {
  const row = document.createElement('tr');
  const head = document.createElement('th');
  head.scope = 'row';
  head.textContent = name;
  const count = document.createElement('td');
  count.className = 'num';
  count.textContent = formatNumber(questions);
  row.append(head, count);
  return row;
}

function show({ course }, { answerTime, folders, participation }) {
  byId('back').textContent = `← ${course.name}`;
  byId('average').textContent = durationText(answerTime.averageMinutes);
  byId('answered').textContent = answeredLine(answerTime);
  const none = noQuestions(folders);
  byId('folders').replaceChildren(...folders.map(folderRow));
  byId('folders-table').hidden = none;
  byId('folders-note').hidden = none;
  byId('no-questions').hidden = !none;
  for (const [key, value] of Object.entries(participation)) byId(key).textContent = formatNumber(value);
}

// The course export (D-033): the server names the file and refuses everyone but the professor.
byId('export').href = `/api/courses/${courseId}/export`;

loadPage(['', '/stats'].map((path) => `/api/courses/${courseId}${path}`), show);
