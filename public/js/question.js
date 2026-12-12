// DS-p43-question: one question, from GET /api/courses/:id/questions/:id, and
// its folder's name from GET /api/courses/:id (C-001). The answers come in PR 7
// of the pilot plan. Text is set with textContent only.
import { courseUrl, idFromUrl, loadPage } from './page.js';
import { buildMarkdown } from './markdown.js';
import { byline } from './posts.js';

const courseId = idFromUrl('course');
const questionId = idFromUrl('question');
const byId = (id) => document.getElementById(id);

function showQuestion({ course }, { question }) {
  byId('back').textContent = `← ${course.name}`;
  byId('back').href = courseUrl(course.id);
  byId('folder').textContent = course.folders.find(({ id }) => id === question.folderId)?.name;
  byId('title').textContent = question.title;
  byId('byline').replaceChildren(byline(question));
  byId('body').replaceChildren(...buildMarkdown(question.body));
}

loadPage([`/api/courses/${courseId}`, `/api/courses/${courseId}/questions/${questionId}`], showQuestion);
