// DS-p43-settings (D-028): the account's email settings, from
// GET /api/me/notifications and GET /api/courses, saved with PUT (C-001).
import { postJson } from './api.js';
import { loadPage } from './page.js';
import { onlyStaff } from './settings-text.js';

const byId = (id) => document.getElementById(id);
const form = byId('settings');
const submit = form.querySelector('[type=submit]');
const COPY = { save: 'Salvează', saving: 'Se salvează…' };

function show(settings, { courses }) {
  const staff = onlyStaff(courses);
  byId('staff').hidden = !staff;
  form.hidden = staff;
  byId('notify-answers').checked = settings.notifyAnswers;
  form.elements.digest.value = settings.digest;
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  byId('saved').hidden = true;
  byId('save-error').hidden = true;
  for (const control of form.elements) control.disabled = true;
  submit.textContent = COPY.saving;
  const res = await postJson('/api/me/notifications', {
    notifyAnswers: byId('notify-answers').checked, digest: form.elements.digest.value,
  }, 'PUT');
  for (const control of form.elements) control.disabled = false;
  submit.textContent = COPY.save;
  if (res?.status === 401) {
    location.assign('/login.html');
    return;
  }
  const note = byId(res?.status === 204 ? 'saved' : 'save-error');
  note.hidden = false;
  note.scrollIntoView({ block: 'nearest' });
});

loadPage(['/api/me/notifications', '/api/courses'], show);
