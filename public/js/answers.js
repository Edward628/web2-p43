// The answers of DS-p43-question with their comments: one card for each answer.
// A card is updated in place, never rebuilt, so that a comment being written is
// not lost when an answer is sent or validated.
import { call } from './api.js';
import { sendPost, showErrors } from './compose.js';
import { buildMarkdown } from './markdown.js';
import { hideAlert, showAlert } from './page.js';
import { byline, textElement } from './posts.js';

const COPY = {
  comment: 'Comentează',
  validate: 'Marchează ca validat',
  unvalidate: 'Retrage validarea',
  missing: { text: 'Scrie comentariul.', level: 'Alege cine îți vede numele.' },
  notValidated: ['Serverul nu răspunde acum.', 'Validarea nu s-a schimbat. Încearcă din nou.'],
};

function secondaryButton(text) {
  const button = textElement('button', text, 'button-secondary');
  button.type = 'button';
  return button;
}

function commentItem(comment) {
  const item = document.createElement('li');
  item.id = `comment-${comment.id}`;
  item.tabIndex = -1; // takes the focus after it is sent
  item.append(byline(comment), textElement('p', comment.body));
  return item;
}

// path: the answer in the API. role: the viewer's, in the course. onComment(id)
// runs after a comment is sent.
export function createAnswerCard(answer, { path, role, onComment }) {
  const card = textElement('article', '', answer.authorRole === 'student' ? 'post' : 'post post-staff');
  card.id = `answer-${answer.id}`;
  card.tabIndex = -1; // takes the focus after it is sent
  const body = textElement('div', '', 'md');
  body.append(...buildMarkdown(answer.body));
  const comments = textElement('ul', '', 'comments');
  const actions = textElement('div', '', 'actions');
  const commentButton = secondaryButton(COPY.comment);
  const validateButton = role === 'professor' ? secondaryButton('') : null;
  actions.append(commentButton, ...(validateButton ? [validateButton] : []));
  card.append(byline(answer), body, comments, actions);

  let validated;
  function update(latest) {
    validated = latest.validated;
    card.firstElementChild.replaceWith(byline(latest));
    if (validateButton) validateButton.textContent = validated ? COPY.unvalidate : COPY.validate;
  }
  update(answer);

  function setComments(list) {
    comments.replaceChildren(...list.map(commentItem));
    comments.hidden = !list.length;
  }
  setComments([]);

  validateButton?.addEventListener('click', async () => {
    validateButton.disabled = true;
    hideAlert();
    const res = await call(`${path}/validation`, { method: validated ? 'DELETE' : 'PUT' });
    validateButton.disabled = false;
    if (res?.status === 401) location.replace('/login.html');
    else if (res?.ok) update({ ...answer, validated: !validated });
    else showAlert(COPY.notValidated);
    validateButton.focus({ preventScroll: true }); // it lost the focus while disabled
  });

  commentButton.addEventListener('click', () => {
    const form = document.getElementById('comment-template').content.cloneNode(true).firstElementChild;
    const text = form.querySelector('textarea');
    const level = form.querySelector('select');
    for (const [field, id] of [[text, `text-${answer.id}`], [level, `level-${answer.id}`]]) {
      field.id = id;
      field.parentElement.querySelector('label').htmlFor = id;
      field.parentElement.querySelector('.field-error').id = `${id}-error`;
      field.setAttribute('aria-describedby', `${id}-error`);
    }
    const isStudent = role === 'student';
    level.parentElement.hidden = !isStudent;

    function close() {
      form.remove();
      commentButton.hidden = false;
    }
    form.querySelector('[type=button]').addEventListener('click', () => {
      close();
      commentButton.focus();
    });
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const valid = showErrors({
        [text.id]: text.value.trim() ? null : COPY.missing.text,
        [level.id]: level.value || !isStudent ? null : COPY.missing.level,
      });
      if (!valid) return;
      const created = await sendPost(form, `${path}/comments`, { body: text.value, anonymity: level.value || undefined });
      if (!created) return;
      close();
      onComment(created.comment.id);
    });
    commentButton.hidden = true;
    card.append(form);
    text.focus();
  });

  return { card, update, setComments };
}
