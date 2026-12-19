// What the forms for a new or edited post share: the checks before sending, and sending.
// The server checks everything again.
import { postJson } from './api.js';
import { formatCount } from './format.js';

const MAX_BODY = 10_000;

// The error for a post's text, or null. missing: what to say when it is empty.
export function bodyError(text, missing) {
  if (!text.trim()) return missing;
  if (text.length <= MAX_BODY) return null;
  return `Textul are ${formatCount(text.length, 'caracter', 'caractere')}. Limita este 10.000.`;
}

// errors: { <field id>: text or null }. Shows them all under their fields and
// moves to the first one; true when there is none.
export function showErrors(errors) {
  for (const [id, text] of Object.entries(errors)) {
    const field = document.getElementById(id);
    const error = document.getElementById(`${id}-error`);
    if (text) field.setAttribute('aria-invalid', 'true');
    else field.removeAttribute('aria-invalid');
    error.textContent = text ?? '';
    error.hidden = !text;
  }
  const first = Object.keys(errors).find((id) => errors[id]);
  if (!first) return true;
  const field = document.getElementById(first);
  (field.querySelector('input') ?? field).focus(); // in a group: its first choice
  return false;
}

export function setBusy(form, submit, busy, label) {
  for (const control of form.elements) control.disabled = busy;
  if (busy) submit.setAttribute('aria-busy', 'true');
  else submit.removeAttribute('aria-busy');
  submit.textContent = label;
}

// Sends a new post, or with PUT an edited one. Resolves to the server's answer
// ({} for an edit, which has none), or { merged: true } when the question is a
// duplicate by now (409); or to null, after showing
// the form's .not-sent alert (or, for a lost session, the login page), with the
// text kept.
export async function sendPost(form, path, body, method = 'POST') {
  const submit = form.querySelector('[type=submit]');
  const notSent = form.querySelector('.not-sent');
  const label = submit.textContent;
  notSent.hidden = true;
  setBusy(form, submit, true, 'Se trimite…');
  const res = await postJson(path, body, method);
  const created = res?.status === 201 ? await res.json().catch(() => null) : null;
  setBusy(form, submit, false, label);
  if (res?.status === 204) return {};
  if (res?.status === 409) return { merged: true };
  if (created) return created;
  if (res?.status === 401) {
    location.assign('/login.html'); // not replace: Back returns to the text
    return null;
  }
  notSent.hidden = false;
  notSent.scrollIntoView({ block: 'nearest' }); // the button can be a screen below it
  return null;
}
