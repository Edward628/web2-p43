// DS-p43-ask: a new question, with POST /api/courses/:id/questions (C-001), or
// with ?question=<id> editing my own one, with PUT …/questions/:id. Nothing is
// preselected for a new question's folder and anonymity level; staff have no
// level (D-013). While the title of a new question is written, similar questions
// are shown, from POST …/questions/similar (D-018). Attachments: attach.js (D-029).
// Once sent → the question's page; else the text stays here.
// Text is set with textContent only.
import { postJson } from './api.js';
import { createAttachmentField } from './attach.js';
import { courseUrl, idFromUrl, loadPage, questionUrl } from './page.js';
import { bodyError, sendPost, showErrors } from './compose.js';
import { ROLE, formatAnswers } from './format.js';
import { textElement, validatedFact } from './posts.js';

const courseId = idFromUrl('course');
const questionId = idFromUrl('question'); // 0 for a new question
const isNew = questionId === 0;
const coursePath = `/api/courses/${courseId}`;
const questionPath = `${coursePath}/questions/${questionId}`;
const byId = (id) => document.getElementById(id);
const form = byId('form');
const title = byId('title');
const folder = byId('folder');
const body = byId('body');
const anonymity = byId('anonymity');
const files = createAttachmentField(form);

const COPY = {
  missing: {
    title: 'Scrie un titlu.', folder: 'Alege un folder.', body: 'Scrie întrebarea.', anonymity: 'Alege cine îți vede numele.',
  },
  edit: {
    'not-found-title': 'Nu găsim întrebarea',
    heading: 'Modifică întrebarea',
    submit: 'Salvează modificările',
    'not-sent-text': 'Modificările nu s-au salvat. Textul tău a rămas aici; încearcă din nou.',
  },
};

let oldLevel; // of the question being edited

function similarItem({ id, title: text, answerCount, validated }) {
  const link = textElement('a', text);
  link.href = questionUrl(courseId, id);
  link.target = '_blank'; // the text being written stays in this tab
  link.rel = 'noopener';
  const facts = textElement('p', '', 'facts');
  facts.append(textElement('span', formatAnswers(answerCount)));
  if (validated) facts.append(validatedFact());
  const item = document.createElement('li');
  item.append(link, facts);
  return item;
}

// Only a help: when nothing is found or the server does not answer, it shows
// nothing and the form works as before.
async function showSimilar() {
  const asked = title.value;
  const res = asked.trim() ? await postJson(`${coursePath}/questions/similar`, { title: asked }) : null;
  const found = res?.ok ? await res.json().catch(() => null) : null;
  if (asked !== title.value) return; // an older title; the answer for the new one comes next
  byId('similar-list').replaceChildren(...(found?.questions ?? []).map(similarItem));
  byId('similar').hidden = !found?.questions.length;
}

function watchTitle() {
  let timer;
  title.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(showSimilar, 500); // after a pause in writing
  });
  showSimilar(); // the browser may have kept a title
}

function showForm({ course }) {
  byId('back').textContent = `← ${course.name}`;
  for (const id of ['back', 'cancel']) byId(id).href = courseUrl(course.id);
  folder.append(...course.folders.map(({ id, name }) => {
    const option = textElement('option', name);
    option.value = id;
    return option;
  }));
  const isStudent = course.role === 'student';
  anonymity.hidden = !isStudent;
  byId('staff-note').hidden = isStudent;
  byId('staff-role').textContent = ROLE[course.role];
}

function showQuestion(answer, { question, attachments }, { source }) {
  showForm(answer);
  files.showKept(attachments);
  byId('cancel').href = questionUrl(courseId, questionId);
  title.value = question.title;
  folder.value = question.folderId;
  body.value = source;
  oldLevel = question.anonymity;
  form.elements.anonymity.value = oldLevel;
  byId('staff-note').hidden = true; // an old question of theirs may be anonymous
  byId('edit-note').hidden = anonymity.hidden;
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const level = form.elements.anonymity.value; // '' when none is chosen
  const valid = showErrors({
    title: title.value.trim() ? null : COPY.missing.title,
    folder: folder.value ? null : COPY.missing.folder,
    body: bodyError(body.value, COPY.missing.body),
    anonymity: level || anonymity.hidden ? null : COPY.missing.anonymity,
  });
  if (!valid || !files.check()) return;

  // An unchanged level is not sent: this page may be older than the question, and
  // must not bring back a name hidden since then.
  const post = {
    title: title.value, folderId: Number(folder.value), body: body.value, anonymity: level && level !== oldLevel ? level : undefined,
  };
  const sent = isNew
    ? await sendPost(form, `${coursePath}/questions`, post)
    : await sendPost(form, questionPath, post, 'PUT');
  if (!sent) return;
  savedId = sent.question?.id ?? questionId;
  await sendFiles();
});

// The attachments go once the question is saved (D-029); then its page.
let savedId;
async function sendFiles() {
  const url = questionUrl(courseId, savedId);
  if (await files.send(`${coursePath}/questions/${savedId}`, isNew, url)) location.replace(url); // Back does not return to the sent form
}
byId('files-retry').addEventListener('click', sendFiles);
byId('files-remove').addEventListener('click', () => {
  files.removeRejected();
  sendFiles();
});

if (isNew) {
  loadPage([coursePath], showForm);
  watchTitle();
} else {
  document.title = document.title.replace(byId('heading').textContent, COPY.edit.heading);
  for (const [id, text] of Object.entries(COPY.edit)) byId(id).textContent = text;
  loadPage([coursePath, questionPath, `${questionPath}/source`], showQuestion);
}
