// The answers of DS-p43-question with their comments: one card for each answer.
// Cards and comments are updated in place, never rebuilt, so that a text being
// written is not lost when something else is sent or validated.
import { call } from './api.js';
import { openForm } from './inline-form.js';
import { buildMarkdown } from './markdown.js';
import { hideAlert, showAlert } from './page.js';
import { byline, textElement } from './posts.js';

const COPY = {
  comment: 'Comentează',
  quote: 'Citează',
  edit: 'Modifică',
  validate: 'Marchează ca validat',
  unvalidate: 'Retrage validarea',
  notValidated: ['Serverul nu răspunde acum.', 'Validarea nu s-a schimbat. Încearcă din nou.'],
  notOpened: ['Serverul nu răspunde acum.', 'Nu am putut deschide răspunsul tău. Încearcă din nou.'],
};

function secondaryButton(text) {
  const button = textElement('button', text, 'button-secondary');
  button.type = 'button';
  return button;
}

// „Citează”, named for a screen reader by what it quotes (D-032).
function quoteButton(className, what) {
  const button = textElement('button', COPY.quote, className);
  button.type = 'button';
  button.append(textElement('span', ` ${what}`, 'visually-hidden'));
  return button;
}

// path: the comment in the API. onQuote(comment) quotes it.
function createCommentItem(comment, { path, role, onComment, onQuote }) {
  const item = document.createElement('li');
  item.id = `comment-${comment.id}`;
  item.tabIndex = -1; // takes the focus after it is sent
  const text = textElement('p', '');
  const body = textElement('span', '');
  const quote = quoteButton('link-button', 'comentariul');
  text.append(body, ' ', quote);
  item.append(byline(comment), text);
  let current;
  function update(latest) {
    current = latest;
    item.firstElementChild.replaceWith(byline(latest));
    body.textContent = latest.body;
  }
  update(comment);
  quote.addEventListener('click', () => onQuote(current, quote));

  if (comment.mine) {
    const editButton = secondaryButton(COPY.edit);
    const actions = textElement('div', '', 'actions');
    actions.append(editButton);
    item.append(actions);
    const showText = (shown) => { text.hidden = actions.hidden = !shown; };
    editButton.addEventListener('click', () => {
      const { form, focus } = openForm({
        template: 'comment-template',
        key: `comment-${comment.id}`,
        path,
        old: { text: current.body, level: current.anonymity },
        asksLevel: role === 'student',
        onSent: () => { showText(true); onComment(comment.id); },
        onCancel: () => { showText(true); editButton.focus(); },
      });
      showText(false);
      item.append(form);
      focus();
    });
  }
  return { item, update };
}

// path: the answer in the API. role: the viewer's, in the course. onAnswer(id)
// runs after the answer is edited, onComment(id) after a comment is sent or edited.
// onQuote({ kind, post, answerId, card, button }) quotes the answer or a comment.
function createAnswerCard(answer, { path, role, onAnswer, onComment, onQuote }) {
  const card = textElement('article', '', answer.authorRole === 'student' ? 'post' : 'post post-staff');
  card.id = `answer-${answer.id}`;
  card.tabIndex = -1; // takes the focus after it is sent
  const body = textElement('div', '', 'md');
  const comments = textElement('ul', '', 'comments');
  const actions = textElement('div', '', 'actions');
  const commentButton = secondaryButton(COPY.comment);
  const quoteAnswerButton = quoteButton('button-secondary', 'răspunsul');
  const editButton = answer.mine ? secondaryButton(COPY.edit) : null;
  const validateButton = role === 'professor' ? secondaryButton('') : null;
  actions.append(...[commentButton, quoteAnswerButton, editButton, validateButton].filter(Boolean));
  card.append(byline(answer), body, comments, actions);

  let current;
  function update(latest) {
    current = latest;
    card.firstElementChild.replaceWith(byline(latest));
    body.replaceChildren(...buildMarkdown(latest.body));
    if (validateButton) validateButton.textContent = latest.validated ? COPY.unvalidate : COPY.validate;
  }
  update(answer);

  const quote = (kind, post, button) => onQuote({ kind, post, answerId: answer.id, card, button });
  quoteAnswerButton.addEventListener('click', () => quote('answer', current, quoteAnswerButton));

  const items = new Map(); // comment id → its item
  function setComments(list) {
    for (const comment of list) {
      const known = items.get(comment.id);
      if (known) known.update(comment);
      else {
        const onQuoteComment = (latest, button) => quote('comment', latest, button);
        items.set(comment.id, createCommentItem(comment, { path: `${path}/comments/${comment.id}`, role, onComment, onQuote: onQuoteComment }));
      }
    }
    comments.replaceChildren(...list.map(({ id }) => items.get(id).item));
    comments.hidden = !list.length;
  }
  setComments([]);

  validateButton?.addEventListener('click', async () => {
    validateButton.disabled = true;
    hideAlert();
    const { validated } = current;
    const res = await call(`${path}/validation`, { method: validated ? 'DELETE' : 'PUT' });
    validateButton.disabled = false;
    if (res?.status === 401) location.replace('/login.html');
    else if (res?.ok) update({ ...current, validated: !validated });
    else showAlert(COPY.notValidated);
    validateButton.focus({ preventScroll: true }); // it lost the focus while disabled
  });

  commentButton.addEventListener('click', () => {
    const { form, focus } = openForm({
      template: 'comment-template',
      key: `${answer.id}`,
      path: `${path}/comments`,
      asksLevel: role === 'student',
      onSent: (created) => { commentButton.hidden = false; onComment(created.comment.id); },
      onCancel: () => { commentButton.hidden = false; commentButton.focus(); },
    });
    commentButton.hidden = true;
    card.append(form);
    focus();
  });

  editButton?.addEventListener('click', async () => {
    editButton.disabled = true;
    hideAlert();
    const res = await call(`${path}/source`);
    const found = res?.ok ? await res.json().catch(() => null) : null;
    editButton.disabled = false;
    if (res?.status === 401) return location.replace('/login.html');
    if (!found) {
      showAlert(COPY.notOpened);
      return editButton.focus({ preventScroll: true });
    }
    const showText = (shown) => { body.hidden = actions.hidden = !shown; };
    const { form, focus } = openForm({
      template: 'answer-template',
      key: `answer-${answer.id}`,
      path,
      old: { text: found.source, level: current.anonymity },
      asksLevel: role === 'student' && answer.authorRole === 'student',
      onSent: () => { showText(true); onAnswer(answer.id); },
      onCancel: () => { showText(true); editButton.focus(); },
    });
    showText(false);
    body.after(form);
    focus();
  });

  return { card, update, setComments };
}

// The answers of one question, kept up to date after each one sent or edited.
// path: the question in the API. show({ byStaff, byStudents }) puts the cards on
// the page. onQuote: as in createAnswerCard.
export function createAnswerList({ path, role, show, onQuote }) {
  const cards = new Map(); // answer id → its card

  function showAnswers({ answers }) {
    for (const answer of answers) {
      const known = cards.get(answer.id);
      if (known) known.update(answer);
      else cards.set(answer.id, createAnswerCard(answer, { path: `${path}/answers/${answer.id}`, role, onAnswer, onComment, onQuote }));
    }
    const cardsOf = (list) => list.map(({ id }) => cards.get(id).card);
    show({
      byStaff: cardsOf(answers.filter((answer) => answer.authorRole !== 'student')),
      byStudents: cardsOf(answers.filter((answer) => answer.authorRole === 'student')),
    });
  }

  function showComments({ comments }) {
    for (const [answerId, { setComments }] of cards) {
      setComments(comments.filter((comment) => comment.answerId === answerId));
    }
  }

  // After a post is sent or edited: gets the list again and moves to that post.
  async function refresh(kind, showList, newId) {
    const res = await call(`${path}/${kind}`);
    const list = res?.ok ? await res.json().catch(() => null) : null;
    if (!list) {
      location.reload(); // the post is sent; loading the page says what is wrong now
      return;
    }
    showList(list);
    document.getElementById(newId)?.focus();
  }
  const onAnswer = (id) => refresh('answers', showAnswers, `answer-${id}`);
  const onComment = (id) => refresh('comments', showComments, `comment-${id}`);

  return { showAnswers, showComments, onAnswer };
}
