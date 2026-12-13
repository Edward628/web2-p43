// Merged questions on DS-p43-question (D-019): the questions merged into this
// one, the link from a duplicate to the earlier question, and for staff merging
// and separating, with PUT and DELETE …/merge.
import { createAnswerList } from './answers.js';
import { call, postJson } from './api.js';
import { sendPost, showErrors } from './compose.js';
import { formatDay } from './format.js';
import { buildMarkdown } from './markdown.js';
import { hideAlert, questionUrl, showAlert } from './page.js';
import { byline, textElement } from './posts.js';

const COPY = {
  separate: 'Separă întrebarea',
  noAnswers: 'Niciun răspuns la această întrebare.',
  noChoice: 'Alege o întrebare.',
  notMerged: ['Serverul nu răspunde acum.', 'Întrebările nu s-au unit. Încearcă din nou.'],
  notSeparated: ['Serverul nu răspunde acum.', 'Întrebările nu s-au separat. Încearcă din nou.'],
};
const byId = (id) => document.getElementById(id);

// button: separates the question at path, then loads the page again.
export function separateOnClick(button, path) {
  button.addEventListener('click', async () => {
    button.disabled = true;
    hideAlert();
    const res = await call(`${path}/merge`, { method: 'DELETE' });
    if (res?.status === 401) return location.replace('/login.html');
    if (res?.ok) return location.reload();
    button.disabled = false;
    showAlert(COPY.notSeparated);
    button.focus({ preventScroll: true }); // it lost the focus while disabled
  });
}

// One of the questions merged into this one, with its own author and answers.
function duplicateItem(duplicate, { path, role }) {
  const item = textElement('article', '', 'duplicate');
  const body = textElement('div', '', 'md');
  body.append(...buildMarkdown(duplicate.body));
  item.append(textElement('h3', duplicate.title), byline(duplicate), body);
  if (role !== 'student') {
    const button = textElement('button', COPY.separate, 'button-secondary');
    button.type = 'button';
    separateOnClick(button, path);
    const actions = textElement('div', '', 'actions');
    actions.append(button);
    item.append(actions);
  }
  if (!duplicate.answers.length) {
    item.append(textElement('p', COPY.noAnswers, 'help'));
    return item;
  }
  const cards = document.createElement('div');
  item.append(cards);
  const list = createAnswerList({ path, role, show: ({ byStaff, byStudents }) => cards.replaceChildren(...byStaff, ...byStudents) });
  list.showAnswers(duplicate);
  list.showComments(duplicate);
  return item;
}

export function showDuplicates(duplicates, { questionsPath, role }) {
  byId('duplicates-section').hidden = !duplicates.length;
  byId('duplicates').replaceChildren(...duplicates.map((duplicate) => (
    duplicateItem(duplicate, { path: `${questionsPath}/${duplicate.id}`, role })
  )));
}

export function showMergedInto(courseId, earlier) {
  byId('merged-into').hidden = !earlier;
  if (!earlier) return;
  byId('earlier').textContent = earlier.title;
  byId('earlier').href = questionUrl(courseId, earlier.id);
}

function optionGroup(label, questions) {
  const group = document.createElement('optgroup');
  group.label = label;
  group.append(...questions.map(({ id, title, createdAt }) => {
    const option = textElement('option', `${title} (${formatDay(createdAt)})`);
    option.value = id;
    return option;
  }));
  return group;
}

// The questions this one can be merged into, the similar ones first; null when
// the server does not answer.
async function earlierQuestions({ id, title }, questionsPath) {
  const [listed, found] = await Promise.all([call(questionsPath), postJson(`${questionsPath}/similar`, { title, before: id })]);
  if (listed?.status === 401) location.replace('/login.html');
  const list = listed?.ok ? await listed.json().catch(() => null) : null;
  if (!list) return null;
  const earlier = new Map(list.questions.filter((question) => question.id < id).map((question) => [question.id, question]));
  // Without the similar ones the whole list is still there.
  const similar = found?.ok ? await found.json().catch(() => null) : null;
  const first = (similar?.questions ?? []).map((question) => earlier.get(question.id)).filter(Boolean);
  return { similar: first, others: [...earlier.values()].filter((question) => !first.includes(question)) };
}

// button: opens the form that merges the question into an earlier one.
export function mergeOnClick(button, question, questionsPath) {
  button.addEventListener('click', async () => {
    button.disabled = true;
    hideAlert();
    const earlier = await earlierQuestions(question, questionsPath);
    button.disabled = false;
    if (!earlier) {
      showAlert(COPY.notMerged);
      button.focus({ preventScroll: true });
      return;
    }
    const { similar, others } = earlier;
    byId('no-earlier').hidden = similar.length + others.length > 0;
    if (!byId('no-earlier').hidden) {
      button.focus({ preventScroll: true });
      return;
    }

    const form = byId('merge-template').content.cloneNode(true).firstElementChild;
    const select = form.querySelector('select');
    if (similar.length) select.append(optionGroup('Asemănătoare', similar));
    if (others.length) select.append(optionGroup('Toate întrebările mai vechi', others));
    form.querySelector('[type=button]').addEventListener('click', () => {
      form.remove();
      button.hidden = false;
      button.focus();
    });
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (!showErrors({ into: select.value ? null : COPY.noChoice })) return;
      const sent = await sendPost(form, `${questionsPath}/${question.id}/merge`, { into: Number(select.value) }, 'PUT');
      // Also when someone else has just merged one of them: the page shows it.
      if (sent) location.reload();
    });
    button.hidden = true;
    byId('question').append(form);
    select.focus();
  });
}
