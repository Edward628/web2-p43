// DS-p43-ask: a new question, with POST /api/courses/:id/questions (C-001).
// Nothing is preselected for the folder or the anonymity level; staff have no
// level (D-013). 201 → the question's page; 401 → the login page; anything
// else, or no answer → the text stays here. Text is set with textContent only.
import { ROLE, courseUrl, idFromUrl, loadPage, postJson, questionUrl } from './page.js';
import { bodyError, setBusy, showErrors } from './compose.js';
import { textElement } from './posts.js';

const courseId = idFromUrl('course');
const byId = (id) => document.getElementById(id);
const form = byId('form');
const title = byId('title');
const folder = byId('folder');
const body = byId('body');
const anonymity = byId('anonymity');
const submit = byId('submit');
const notSent = byId('not-sent');

const COPY = {
  send: 'Trimite întrebarea',
  sending: 'Se trimite…',
  missing: {
    title: 'Scrie un titlu.', folder: 'Alege un folder.', body: 'Scrie întrebarea.', anonymity: 'Alege cine îți vede numele.',
  },
};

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

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  notSent.hidden = true;
  const level = form.elements.anonymity.value; // '' when none is chosen
  const valid = showErrors({
    title: title.value.trim() ? null : COPY.missing.title,
    folder: folder.value ? null : COPY.missing.folder,
    body: bodyError(body.value, COPY.missing.body),
    anonymity: level || anonymity.hidden ? null : COPY.missing.anonymity,
  });
  if (!valid) return;

  setBusy(form, submit, true, COPY.sending);
  const res = await postJson(`/api/courses/${courseId}/questions`, {
    title: title.value, folderId: Number(folder.value), body: body.value, anonymity: level || undefined,
  });
  const created = res?.status === 201 ? await res.json().catch(() => null) : null;
  if (created) {
    location.replace(questionUrl(courseId, created.question.id)); // Back does not return to the sent form
    return;
  }
  setBusy(form, submit, false, COPY.send);
  if (res?.status === 401) {
    location.assign('/login.html'); // not replace: Back returns to the text
    return;
  }
  notSent.hidden = false;
  notSent.scrollIntoView({ block: 'nearest' }); // the button can be a screen below it
});

loadPage([`/api/courses/${courseId}`], showForm);
