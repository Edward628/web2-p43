// DS-p43-ask: a new question, with POST /api/courses/:id/questions (C-001).
// Nothing is preselected for the folder or the anonymity level; staff have no
// level (D-013). Once sent → the question's page; else the text stays here.
// Text is set with textContent only.
import { courseUrl, idFromUrl, loadPage, questionUrl } from './page.js';
import { bodyError, sendPost, showErrors } from './compose.js';
import { ROLE } from './format.js';
import { textElement } from './posts.js';

const courseId = idFromUrl('course');
const byId = (id) => document.getElementById(id);
const form = byId('form');
const title = byId('title');
const folder = byId('folder');
const body = byId('body');
const anonymity = byId('anonymity');

const COPY = {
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
  const level = form.elements.anonymity.value; // '' when none is chosen
  const valid = showErrors({
    title: title.value.trim() ? null : COPY.missing.title,
    folder: folder.value ? null : COPY.missing.folder,
    body: bodyError(body.value, COPY.missing.body),
    anonymity: level || anonymity.hidden ? null : COPY.missing.anonymity,
  });
  if (!valid) return;

  const created = await sendPost(form, `/api/courses/${courseId}/questions`, {
    title: title.value, folderId: Number(folder.value), body: body.value, anonymity: level || undefined,
  });
  if (created) location.replace(questionUrl(courseId, created.question.id)); // Back does not return to the sent form
});

loadPage([`/api/courses/${courseId}`], showForm);
