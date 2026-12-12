// DS-p43-home: shows the signed-in user's display name from GET /api/me and
// their courses, with the role in each, from GET /api/courses (C-001), and logs
// out with POST /api/auth/logout. Only an admin has a role outside a course.
// 401 → the login page. Text is set with textContent only.
const content = document.getElementById('content');
const alertBox = document.getElementById('alert');
const alertTitle = document.getElementById('alert-title');
const alertText = document.getElementById('alert-text');
const retry = document.getElementById('retry');
const user = document.getElementById('user');
const loading = document.getElementById('loading');
const displayName = document.getElementById('display-name');
const role = document.getElementById('role');
const courses = document.getElementById('courses');
const noCourses = document.getElementById('no-courses');
const logout = document.getElementById('logout');

// Romanian role labels (CONTEXT.md).
const ROLE = { student: 'student', assistant: 'asistent', professor: 'profesor' };

const COPY = {
  loadError: [
    'Serverul nu răspunde acum.',
    'Dacă n-a fost folosit de ceva vreme, pornirea poate dura până la un minut. Încearcă din nou.',
  ],
  logoutError: ['Nu am putut ieși din cont.', 'Verifică conexiunea la internet și încearcă din nou.'],
};

function showAlert([title, text]) {
  alertTitle.textContent = title;
  alertText.textContent = text;
  alertBox.hidden = false;
}

// Resolves to the response, or null when there is no answer.
async function call(path, options) {
  try {
    return await fetch(path, options);
  } catch {
    return null;
  }
}

// The name becomes a link when the course page exists (PR 6 of the pilot plan).
function courseRow(course) {
  const item = document.createElement('li');
  const title = document.createElement('strong');
  title.textContent = course.name;
  const facts = document.createElement('p');
  facts.className = 'help';
  facts.textContent = `Rolul tău: ${ROLE[course.role]}`;
  item.append(title, facts);
  return item;
}

async function loadUser() {
  alertBox.hidden = true;
  retry.hidden = true;
  user.hidden = true;
  loading.hidden = false;
  content.setAttribute('aria-busy', 'true');

  const answers = await Promise.all([call('/api/me'), call('/api/courses')]);
  if (answers.some((res) => res && res.status === 401)) {
    location.replace('/login.html');
    return;
  }
  let me = null;
  let list = null;
  if (answers.every((res) => res && res.ok)) {
    try {
      [{ user: me }, { courses: list }] = await Promise.all(answers.map((res) => res.json()));
    } catch {
      me = null;
    }
  }

  loading.hidden = true;
  content.removeAttribute('aria-busy');
  if (!me) {
    showAlert(COPY.loadError);
    retry.hidden = false;
    return;
  }
  displayName.textContent = me.displayName;
  role.hidden = me.role !== 'admin';
  courses.replaceChildren(...list.map(courseRow));
  courses.hidden = !list.length;
  noCourses.hidden = list.length > 0;
  user.hidden = false;
}

logout.addEventListener('click', async () => {
  alertBox.hidden = true;
  const res = await call('/api/auth/logout', { method: 'POST' });
  if (res && res.ok) {
    location.replace('/login.html');
    return;
  }
  showAlert(COPY.logoutError);
});

retry.addEventListener('click', loadUser);

loadUser();
