// DS-p43-question: one question with its answers, from GET /api/courses/:id (the
// folder's name), …/questions/:id and …/questions/:id/answers; a new answer,
// with POST …/answers; the professor validates an answer with PUT and DELETE
// …/answers/:id/validation (C-001). The comments and votes come in PR 8 of the
// pilot plan. Text is set with textContent only.
import { call } from './api.js';
import { bodyError, sendPost, showErrors } from './compose.js';
import { ROLE } from './format.js';
import { buildMarkdown } from './markdown.js';
import { courseUrl, hideAlert, idFromUrl, loadPage, showAlert } from './page.js';
import { byline, textElement } from './posts.js';

const coursePath = `/api/courses/${idFromUrl('course')}`;
const questionPath = `${coursePath}/questions/${idFromUrl('question')}`;
const answersPath = `${questionPath}/answers`;
const byId = (id) => document.getElementById(id);
const form = byId('form');
const answerText = byId('answer');
const anonymity = byId('anonymity');

const COPY = {
  validate: 'Marchează ca validat',
  unvalidate: 'Retrage validarea',
  missing: { answer: 'Scrie răspunsul.', anonymity: 'Alege cine îți vede numele.' },
  notValidated: ['Serverul nu răspunde acum.', 'Validarea nu s-a schimbat. Încearcă din nou.'],
};

let canValidate = false; // only the professor

function validationButton(answer, card) {
  const button = textElement('button', answer.validated ? COPY.unvalidate : COPY.validate, 'button-secondary');
  button.type = 'button';
  button.addEventListener('click', async () => {
    button.disabled = true;
    hideAlert();
    const res = await call(`${answersPath}/${answer.id}/validation`, { method: answer.validated ? 'DELETE' : 'PUT' });
    if (res?.status === 401) {
      location.replace('/login.html');
    } else if (res?.ok) {
      const updated = answerCard({ ...answer, validated: !answer.validated });
      card.replaceWith(updated);
      updated.querySelector('button').focus();
    } else {
      button.disabled = false;
      showAlert(COPY.notValidated);
    }
  });
  return button;
}

function answerCard(answer) {
  const card = textElement('article', '', answer.authorRole === 'student' ? 'post' : 'post post-staff');
  card.id = `answer-${answer.id}`;
  card.tabIndex = -1; // takes the focus after it is sent
  const body = textElement('div', '', 'md');
  body.append(...buildMarkdown(answer.body));
  card.append(byline(answer), body);
  if (canValidate) {
    const actions = textElement('div', '', 'actions');
    actions.append(validationButton(answer, card));
    card.append(actions);
  }
  return card;
}

function showAnswers({ answers }) {
  const byStudents = answers.filter((answer) => answer.authorRole === 'student');
  const byStaff = answers.filter((answer) => answer.authorRole !== 'student');
  byId('staff-answers').replaceChildren(...byStaff.map(answerCard));
  byId('student-answers').replaceChildren(...byStudents.map(answerCard));
  byId('staff-section').hidden = !byStaff.length;
  byId('student-section').hidden = !byStudents.length;
  byId('no-answers').hidden = answers.length > 0;
}

function showQuestion({ course }, { question }, answers) {
  byId('back').textContent = `← ${course.name}`;
  byId('back').href = courseUrl(course.id);
  byId('folder').textContent = course.folders.find(({ id }) => id === question.folderId)?.name;
  byId('title').textContent = question.title;
  byId('byline').replaceChildren(byline(question));
  byId('body').replaceChildren(...buildMarkdown(question.body));

  const isStudent = course.role === 'student';
  anonymity.hidden = !isStudent;
  byId('anonymous-hint').hidden = !isStudent;
  byId('staff-note').hidden = isStudent;
  byId('staff-role').textContent = ROLE[course.role];
  canValidate = course.role === 'professor';
  showAnswers(answers);
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const level = form.elements.anonymity.value; // '' when none is chosen
  const valid = showErrors({
    answer: bodyError(answerText.value, COPY.missing.answer),
    anonymity: level || anonymity.hidden ? null : COPY.missing.anonymity,
  });
  if (!valid) return;
  const created = await sendPost(form, answersPath, { body: answerText.value, anonymity: level || undefined });
  if (!created) return;

  form.reset(); // the level too: it is chosen for each post (D-013)
  const res = await call(answersPath);
  const answers = res?.ok ? await res.json().catch(() => null) : null;
  if (!answers) {
    location.reload(); // the answer is sent; loading the page says what is wrong now
    return;
  }
  showAnswers(answers);
  byId(`answer-${created.answer.id}`).focus();
});

loadPage([coursePath, questionPath, answersPath], showQuestion);
