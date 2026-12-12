// DS-p43-home: shows the signed-in user's display name from GET /api/me and
// their courses, with the role in each, from GET /api/courses (C-001). Only an
// admin has a role outside a course. Text is set with textContent only.
import { courseUrl, loadPage } from './page.js';
import { ROLE } from './format.js';
import { textElement } from './posts.js';

const displayName = document.getElementById('display-name');
const role = document.getElementById('role');
const courses = document.getElementById('courses');
const noCourses = document.getElementById('no-courses');

function courseRow(course) {
  const item = document.createElement('li');
  const link = textElement('a', course.name);
  link.href = courseUrl(course.id);
  item.append(link, textElement('p', `Rolul tău: ${ROLE[course.role]}`, 'help'));
  return item;
}

loadPage(['/api/me', '/api/courses'], ({ user }, { courses: list }) => {
  displayName.textContent = user.displayName;
  role.hidden = user.role !== 'admin';
  courses.replaceChildren(...list.map(courseRow));
  courses.hidden = !list.length;
  noCourses.hidden = list.length > 0;
});
