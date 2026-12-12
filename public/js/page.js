// What the pages behind the login share: the request helper, the alert, the
// loading states and the log out button. Every such page has the elements
// looked up here, except #not-found, which only the pages of a course have.
const byId = (id) => document.getElementById(id);
const content = byId('content');
const alertBox = byId('alert');
const retry = byId('retry');
const loading = byId('loading');
const ready = byId('ready');
const notFound = byId('not-found');

// Romanian role labels (CONTEXT.md).
export const ROLE = { student: 'student', assistant: 'asistent', professor: 'profesor' };

const COPY = {
  loadError: [
    'Serverul nu răspunde acum.',
    'Dacă n-a fost folosit de ceva vreme, pornirea poate dura până la un minut. Încearcă din nou.',
  ],
  logoutError: ['Nu am putut ieși din cont.', 'Verifică conexiunea la internet și încearcă din nou.'],
};

function showAlert([title, text]) {
  byId('alert-title').textContent = title;
  byId('alert-text').textContent = text;
  alertBox.hidden = false;
}

// Resolves to the response, or null when there is no answer.
export async function call(path, options) {
  try {
    return await fetch(path, options);
  } catch {
    return null;
  }
}

export function postJson(path, body) {
  return call(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
}

// An id from the page's URL, safe to put in a path. A missing or malformed one
// becomes 0 or NaN, which the server answers with a 404.
export function idFromUrl(name) {
  return Number(new URLSearchParams(location.search).get(name));
}

export const courseUrl = (courseId) => `/course.html?course=${courseId}`;
export const askUrl = (courseId) => `/ask.html?course=${courseId}`;
export const questionUrl = (courseId, id) => `/question.html?course=${courseId}&question=${id}`;

// Gets every path, then calls show with the answers and reveals #ready.
// 401 → the login page; 404 → #not-found; anything else → an alert and retry.
export async function loadPage(paths, show) {
  for (const el of [alertBox, retry, ready, notFound]) if (el) el.hidden = true;
  loading.hidden = false;
  content.setAttribute('aria-busy', 'true');

  const answers = await Promise.all(paths.map((path) => call(path)));
  if (answers.some((res) => res?.status === 401)) {
    location.replace('/login.html');
    return;
  }
  let data = null;
  if (answers.every((res) => res?.ok)) {
    data = await Promise.all(answers.map((res) => res.json())).catch(() => null);
  }

  loading.hidden = true;
  content.removeAttribute('aria-busy');
  if (data) {
    show(...data);
    ready.hidden = false;
  } else if (notFound && answers.some((res) => res?.status === 404)) {
    notFound.hidden = false;
  } else {
    showAlert(COPY.loadError);
    retry.hidden = false;
    retry.onclick = () => loadPage(paths, show);
  }
}

byId('logout').addEventListener('click', async () => {
  alertBox.hidden = true;
  const res = await call('/api/auth/logout', { method: 'POST' });
  if (res?.ok) location.replace('/login.html');
  else showAlert(COPY.logoutError);
});
