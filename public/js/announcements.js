// DS-p43-course: the announcements (D-031), from GET …/announcements, newest
// first. Staff write one with POST; its author edits it with PUT (the markdown
// from …/source) or deletes it with DELETE, after a confirmation. Text is set
// with textContent only.
import { call } from './api.js';
import { bodyError, sendPost, showErrors } from './compose.js';
import { SHOWN_ANNOUNCEMENTS, allAnnouncementsLabel } from './course-text.js';
import { buildMarkdown } from './markdown.js';
import { hideAlert, showAlert } from './page.js';
import { byline, textElement } from './posts.js';

const byId = (id) => document.getElementById(id);
const section = byId('announcements');
const list = byId('announcement-list');
const form = byId('announcement-form');
const text = byId('announcement-text');
const writeButton = byId('write-announcement');
const allButton = byId('all-announcements');

const COPY = {
  missing: 'Scrie anunțul.',
  publish: 'Publică anunțul',
  save: 'Salvează modificările',
  notPublished: 'Anunțul nu s-a publicat.',
  notSaved: 'Modificările nu s-au salvat.',
  notOpened: ['Anunțul nu s-a deschis pentru modificare.', 'Verifică conexiunea la internet și încearcă din nou.'],
  notDeleted: ['Anunțul nu s-a șters.', 'Verifică conexiunea la internet și încearcă din nou.'],
  notReloaded: ['Serverul nu răspunde acum.', 'Lista de anunțuri nu s-a actualizat. Reîncarcă pagina.'],
};

let path;
let isStaff = false;
let announcements = [];
let expanded = false;
let editing = null; // the id of the announcement being edited, or null for a new one

function item(announcement) {
  const li = textElement('li', '', 'post post-staff');
  li.id = `announcement-${announcement.id}`;
  const body = textElement('div', '', 'md');
  body.append(...buildMarkdown(announcement.body));
  li.append(byline(announcement), body);
  if (announcement.mine) {
    const actions = textElement('div', '', 'actions');
    const edit = textElement('button', 'Modifică', 'link-button');
    const remove = textElement('button', 'Șterge', 'link-button');
    for (const button of [edit, remove]) button.type = 'button';
    edit.addEventListener('click', () => openEdit(announcement.id, li));
    remove.addEventListener('click', () => askDelete(announcement.id, li, remove));
    actions.append(edit, remove);
    li.append(actions);
  }
  return li;
}

function render() {
  if (list.contains(form)) closeForm(); // the edited announcement is redrawn
  const shown = expanded ? announcements : announcements.slice(0, SHOWN_ANNOUNCEMENTS);
  list.replaceChildren(...shown.map(item));
  section.hidden = !isStaff && !announcements.length;
  byId('no-announcements').hidden = !isStaff || announcements.length > 0 || !form.hidden;
  allButton.hidden = announcements.length <= SHOWN_ANNOUNCEMENTS;
  allButton.textContent = allAnnouncementsLabel(announcements.length, expanded);
  allButton.setAttribute('aria-expanded', String(expanded));
}

// role: the viewer's role in the course; list: GET …/announcements.
export function showAnnouncements(courseId, role, { announcements: all }) {
  path = `/api/courses/${courseId}/announcements`;
  isStaff = role !== 'student';
  writeButton.hidden = !isStaff;
  announcements = all;
  closeForm();
  render();
}

// After a change: the list again, from the server.
async function reload() {
  const res = await call(path);
  const data = res?.ok ? await res.json().catch(() => null) : null;
  if (data) {
    announcements = data.announcements;
    render();
  } else {
    showAlert(COPY.notReloaded);
  }
}

function openForm(old) {
  hideAlert();
  form.hidden = false;
  writeButton.hidden = true;
  byId('no-announcements').hidden = true;
  text.value = old ?? '';
  text.setSelectionRange(0, 0);
  showErrors({ 'announcement-text': null });
  form.querySelector('.not-sent').hidden = true;
  form.querySelector('[type=submit]').textContent = old === undefined ? COPY.publish : COPY.save;
  byId('announcement-not-sent').textContent = old === undefined ? COPY.notPublished : COPY.notSaved;
  text.focus();
}

function closeForm() {
  form.hidden = true;
  section.querySelector('.head').after(form); // back from an announcement being edited
  writeButton.hidden = !isStaff;
  editing = null;
}

writeButton.addEventListener('click', () => {
  editing = null;
  openForm();
});

byId('cancel-announcement').addEventListener('click', () => {
  const edited = editing;
  closeForm();
  render();
  focusAfter(edited);
});

async function openEdit(id, li) {
  const res = await call(`${path}/${id}/source`);
  const data = res?.ok ? await res.json().catch(() => null) : null;
  if (res?.status === 401) return location.replace('/login.html');
  if (!data) return showAlert(COPY.notOpened);
  editing = id;
  // In place of the text and its buttons, which come back with the list.
  for (const part of li.querySelectorAll('.md, .actions, .note')) part.hidden = true;
  li.append(form);
  openForm(data.source);
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!showErrors({ 'announcement-text': bodyError(text.value, COPY.missing) })) return;
  const target = editing === null ? path : `${path}/${editing}`;
  const sent = await sendPost(form, target, { body: text.value }, editing === null ? 'POST' : 'PUT');
  if (!sent) return;
  const edited = editing;
  closeForm();
  await reload();
  focusAfter(edited);
});

// Back to where the form was opened from: „Scrie un anunț”, or the edited
// announcement's „Modifică”.
function focusAfter(edited) {
  const button = edited === null ? writeButton : byId(`announcement-${edited}`)?.querySelector('.actions button');
  (button && !button.hidden ? button : byId('announcements-title')).focus();
}

function askDelete(id, li, removeButton) {
  const actions = li.querySelector('.actions');
  const note = byId('delete-template').content.cloneNode(true).firstElementChild;
  const [confirm, cancel] = note.querySelectorAll('button');
  actions.hidden = true;
  li.append(note);
  cancel.addEventListener('click', () => {
    note.remove();
    actions.hidden = false;
    removeButton.focus();
  });
  confirm.addEventListener('click', async () => {
    hideAlert();
    confirm.disabled = true;
    const res = await call(`${path}/${id}`, { method: 'DELETE' });
    confirm.disabled = false;
    if (res?.status === 401) return location.replace('/login.html');
    if (res?.status === 204 || res?.status === 404) { // 404: deleted already
      await reload();
      return (isStaff ? writeButton : byId('announcements-title')).focus();
    }
    showAlert(COPY.notDeleted);
  });
  confirm.focus();
}

allButton.addEventListener('click', () => {
  expanded = !expanded;
  render();
  allButton.focus();
});
