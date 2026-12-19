// DS-p43-ask: the attachments field (D-029). Files are chosen here and sent one
// by one with POST …/questions/:id/attachments once the question is saved;
// attachments deleted in an edit go with DELETE …/attachments/:number on save
// (C-001). The original names stay in this page: the server never gets them.
// Text is set with textContent only; the texts are in ask-text.js.
import { call } from './api.js';
import { setBusy } from './compose.js';
import { formatSize } from './format.js';
import { icon, textElement } from './posts.js';
import {
  MAX_FILES, TOO_MANY, chosenText, failedAlert, fileError, isPdf, refusedAlert, rejectedAlert, uploadingText,
} from './ask-text.js';

const byId = (id) => document.getElementById(id);

// A lost session: the login page (not replace: Back returns here).
function signIn() {
  location.assign('/login.html');
  return false;
}

export function createAttachmentField(form) {
  const input = byId('files');
  const list = byId('file-list');
  const error = byId('files-error');
  const status = byId('uploading');
  const submit = form.querySelector('[type=submit]');
  let kept = []; // the question's attachments, in an edit
  const deleted = []; // their numbers, deleted on save
  let chosen = []; // { file, error }, not sent yet
  let batch = []; // the files of this save, for "2 din 2"
  let tooMany = false;
  const refused = []; // names of PDFs the server refused
  let rejected = null; // a file the server refused for good, until it is removed

  function row(name, size, action, remove, problem) {
    const button = textElement('button', action, 'link-button');
    button.type = 'button';
    button.append(textElement('span', ` ${name}`, 'visually-hidden'));
    button.addEventListener('click', () => {
      remove();
      tooMany = false;
      show();
      input.focus();
    });
    const item = document.createElement('li');
    item.append(icon('file'), textElement('span', name, 'file-name'), textElement('span', formatSize(size), 'help'), button);
    if (problem) item.append(textElement('p', problem, 'field-error'));
    if (problem) item.className = 'has-error';
    return item;
  }

  function show() {
    list.replaceChildren(
      ...kept.map((attachment) => row(attachment.name, attachment.size, 'Șterge', () => {
        kept = kept.filter((other) => other !== attachment);
        deleted.push(attachment.number);
      })),
      ...chosen.map((item) => row(item.file.name, item.file.size, 'Scoate', () => {
        chosen = chosen.filter((other) => other !== item);
      }, item.error)),
    );
    list.hidden = !list.children.length;
    byId('files-chosen').textContent = chosenText(chosen.length);
    error.textContent = tooMany ? TOO_MANY : '';
    error.hidden = !tooMany;
    if (tooMany || chosen.some((item) => item.error)) input.setAttribute('aria-invalid', 'true');
    else input.removeAttribute('aria-invalid');
    byId('files-deleted').hidden = !kept.length && !deleted.length;
    const files = [...kept.map(({ name, mime }) => ({ name, type: mime })), ...chosen.map((item) => item.file)];
    byId('pdf-note').hidden = !files.some(isPdf);
  }

  input.addEventListener('change', () => {
    const picked = [...input.files];
    input.value = ''; // the same file can be chosen again after "Scoate"
    const room = Math.max(0, MAX_FILES - kept.length - chosen.length);
    chosen.push(...picked.slice(0, room).map((file) => ({ file, error: fileError(file) })));
    tooMany = picked.length > room;
    show();
  });

  // action: 'retry' (it may go next time), 'remove' (it never will) or null.
  function showAlert([title, text], questionHref, action = null) {
    byId('files-alert-title').textContent = title;
    byId('files-alert-text').textContent = text;
    byId('files-alert').hidden = false;
    byId('files-actions').hidden = false;
    byId('files-retry').hidden = action !== 'retry';
    byId('files-remove').hidden = action !== 'remove';
    byId('files-question').href = questionHref;
    byId('files-alert').scrollIntoView({ block: 'nearest' });
    const first = { retry: 'files-retry', remove: 'files-remove' }[action] ?? 'files-question';
    byId(first).focus({ preventScroll: true });
  }

  return {
    // An edit: the question's attachments.
    showKept(attachments) {
      kept = attachments;
      show();
    },

    // "Scoate" in the alert: the refused file leaves the list; send() goes on with the rest.
    removeRejected() {
      chosen = chosen.filter((item) => item !== rejected);
      rejected = null;
      show();
    },

    // False, with the input focused, when a chosen file has an error.
    check() {
      if (!chosen.some((item) => item.error)) return true;
      input.focus();
      return false;
    },

    // After the question is saved: the deletes, then the uploads. Resolves to
    // true when all went; else shows why, keeps the form busy and resolves to
    // false. Sending again continues with what did not go.
    async send(questionPath, isNew, questionHref) {
      if (!deleted.length && !chosen.length && !refused.length) return true;
      byId('files-alert').hidden = true;
      byId('files-actions').hidden = true;
      if (!batch.length) batch = [...chosen];
      const label = submit.textContent;
      setBusy(form, submit, true, 'Se trimite…');
      while (deleted.length) {
        const res = await call(`${questionPath}/attachments/${deleted[0]}`, { method: 'DELETE' });
        if (res?.status === 401) return signIn();
        if (!res?.ok && res?.status !== 404) { // the form's own alert: saving again finishes it
          setBusy(form, submit, false, label);
          form.querySelector('.not-sent').hidden = false;
          return false;
        }
        deleted.shift();
      }
      for (const item of [...chosen]) {
        status.textContent = uploadingText(batch.indexOf(item) + 1, batch.length);
        const res = await call(`${questionPath}/attachments`, {
          method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: item.file,
        });
        if (res?.status === 401) return signIn();
        const answer = res ? await res.json().catch(() => null) : null;
        if (res?.status !== 201 && answer?.error !== 'pdf_author') {
          status.textContent = '';
          // A 4xx answer will be the same next time: only "Scoate" helps.
          const forGood = res && res.status >= 400 && res.status < 500 && res.status !== 408 && res.status !== 429;
          if (forGood) rejected = item;
          showAlert((forGood ? rejectedAlert : failedAlert)(item.file.name, isNew), questionHref, forGood ? 'remove' : 'retry');
          return false;
        }
        if (res.status !== 201) refused.push(item.file.name);
        chosen = chosen.filter((other) => other !== item);
      }
      status.textContent = '';
      if (!refused.length) return true;
      showAlert(refusedAlert(refused, isNew), questionHref, false);
      return false;
    },
  };
}
