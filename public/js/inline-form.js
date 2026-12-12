// The forms that open inside an answer card of DS-p43-question: a new comment,
// and editing one's own answer or comment. Each is a copy of a <template>, with
// its own ids.
import { bodyError, sendPost, showErrors } from './compose.js';

const COPY = {
  save: 'Salvează modificările',
  notSaved: 'Modificările nu s-au salvat. Textul tău a rămas aici; încearcă din nou.',
  missing: {
    'comment-template': 'Scrie comentariul.', 'answer-template': 'Scrie răspunsul.', level: 'Alege cine îți vede numele.',
  },
};

// The answer form's choice of level, copied before anyone uses it.
const levelChoice = document.getElementById('anonymity').cloneNode(true);

function nameField(field, id) {
  field.id = id;
  const error = field.querySelector('.field-error') ?? field.parentElement.querySelector('.field-error');
  error.id = `${id}-error`;
  field.setAttribute('aria-describedby', error.id);
  const label = field.parentElement.querySelector('label');
  if (label && !field.contains(label)) label.htmlFor = id;
}

// template: the id of the <template>. key: unique on the page. path: where the
// text goes; old: { text, level } of the post being edited, or nothing for a new
// one. asksLevel: false for staff posts, which are always named (D-013).
// onSent(answer) and onCancel() run after the form is gone.
export function openForm({ template, key, path, old, asksLevel, onSent, onCancel }) {
  const form = document.getElementById(template).content.cloneNode(true).firstElementChild;
  const text = form.querySelector('textarea');
  const slot = form.querySelector('.level-slot');
  if (slot) {
    const choice = levelChoice.cloneNode(true);
    const help = choice.querySelector('.help');
    help.id = `level-${key}-help`;
    for (const radio of choice.querySelectorAll('input')) radio.name = `level-${key}`;
    slot.replaceWith(choice);
  }
  const level = form.querySelector('select, fieldset');
  nameField(text, `text-${key}`);
  nameField(level, `level-${key}`);
  if (slot) level.setAttribute('aria-describedby', `level-${key}-error level-${key}-help`);
  (slot ? level : level.parentElement).hidden = !asksLevel;
  const chosen = () => (slot ? form.elements[`level-${key}`].value : level.value);

  if (old) {
    text.value = old.text;
    text.setSelectionRange(0, 0); // else the focus scrolls a long text to its end
    if (slot) form.elements[`level-${key}`].value = old.level;
    else level.value = old.level;
    form.querySelector('[type=submit]').textContent = COPY.save;
    form.querySelector('.not-sent span').textContent = COPY.notSaved;
  }

  form.querySelector('[type=button]').addEventListener('click', () => {
    form.remove();
    onCancel();
  });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const valid = showErrors({
      [text.id]: bodyError(text.value, COPY.missing[template]),
      [level.id]: chosen() || !asksLevel ? null : COPY.missing.level,
    });
    if (!valid) return;
    // An unchanged level is not sent: this page may be older than the post, and
    // must not bring back a name hidden since then.
    const anonymity = asksLevel && chosen() !== old?.level ? chosen() : undefined;
    const answer = await sendPost(form, path, { body: text.value, anonymity }, old ? 'PUT' : 'POST');
    if (!answer) return;
    form.remove();
    onSent(answer);
  });
  return { form, focus: () => text.focus() };
}
