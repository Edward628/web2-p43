// What the forms for a new post share: the checks before sending and the busy
// state. The server checks everything again.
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
