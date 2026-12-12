// DS-p43-question: one question with its answers, comments and votes, from
// GET /api/courses/:id (the folder's name) and its questions/:id, /answers,
// /comments and vote-counts; a new answer with POST …/answers; my vote with PUT
// and DELETE …/vote (C-001). The answers are in answers.js. Text is set with
// textContent only.
import { createAnswerCard } from './answers.js';
import { call } from './api.js';
import { bodyError, sendPost, showErrors } from './compose.js';
import { ROLE, formatCount } from './format.js';
import { buildMarkdown } from './markdown.js';
import { courseUrl, editUrl, hideAlert, idFromUrl, loadPage, showAlert } from './page.js';
import { byline, icon } from './posts.js';

const questionId = idFromUrl('question');
const coursePath = `/api/courses/${idFromUrl('course')}`;
const questionPath = `${coursePath}/questions/${questionId}`;
const answersPath = `${questionPath}/answers`;
const commentsPath = `${questionPath}/comments`;
const byId = (id) => document.getElementById(id);
const form = byId('form');
const answerText = byId('answer');
const anonymity = byId('anonymity');
const voteButton = byId('vote');

const COPY = {
  vote: 'Și eu vreau să știu',
  // On my own question, where I cannot vote.
  votes: (count) => formatCount(count, 'persoană vrea să știe', 'persoane vor să știe'),
  missing: { answer: 'Scrie răspunsul.', anonymity: 'Alege cine îți vede numele.' },
  notVoted: ['Serverul nu răspunde acum.', 'Votul tău nu s-a schimbat. Încearcă din nou.'],
};

let role; // mine, in this course
let voted;
const cards = new Map(); // answer id → its card (answers.js)

function showVote({ count, mine }) {
  voted = mine;
  voteButton.setAttribute('aria-pressed', String(mine));
  voteButton.replaceChildren(...(mine ? [icon('check')] : []), count ? `${COPY.vote} · ${count}` : COPY.vote);
}

voteButton.addEventListener('click', async () => {
  voteButton.disabled = true;
  hideAlert();
  const res = await call(`${questionPath}/vote`, { method: voted ? 'DELETE' : 'PUT' });
  const answer = res?.ok ? await res.json().catch(() => null) : null;
  voteButton.disabled = false;
  if (res?.status === 401) location.replace('/login.html');
  else if (answer) showVote(answer.vote);
  else showAlert(COPY.notVoted);
  voteButton.focus({ preventScroll: true }); // it lost the focus while disabled
});

function showAnswers({ answers }) {
  for (const answer of answers) {
    const known = cards.get(answer.id);
    if (known) known.update(answer);
    else cards.set(answer.id, createAnswerCard(answer, { path: `${answersPath}/${answer.id}`, role, onAnswer, onComment }));
  }
  const byStudents = answers.filter((answer) => answer.authorRole === 'student');
  const byStaff = answers.filter((answer) => answer.authorRole !== 'student');
  byId('staff-answers').replaceChildren(...byStaff.map(({ id }) => cards.get(id).card));
  byId('student-answers').replaceChildren(...byStudents.map(({ id }) => cards.get(id).card));
  byId('staff-section').hidden = !byStaff.length;
  byId('student-section').hidden = !byStudents.length;
  byId('no-answers').hidden = answers.length > 0;
}

function showComments({ comments }) {
  for (const [answerId, { setComments }] of cards) {
    setComments(comments.filter((comment) => comment.answerId === answerId));
  }
}

// After a post is sent or edited: gets the list again and moves to that post.
async function refresh(path, show, newId) {
  const res = await call(path);
  const list = res?.ok ? await res.json().catch(() => null) : null;
  if (!list) {
    location.reload(); // the post is sent; loading the page says what is wrong now
    return;
  }
  show(list);
  byId(newId)?.focus();
}

const onAnswer = (id) => refresh(answersPath, showAnswers, `answer-${id}`);
const onComment = (id) => refresh(commentsPath, showComments, `comment-${id}`);

function showQuestion({ course }, { question }, answers, comments, { voteCounts }) {
  byId('back').textContent = `← ${course.name}`;
  byId('back').href = courseUrl(course.id);
  byId('folder').textContent = course.folders.find(({ id }) => id === question.folderId)?.name;
  byId('title').textContent = question.title;
  byId('byline').replaceChildren(byline(question));
  byId('body').replaceChildren(...buildMarkdown(question.body));

  const vote = voteCounts.find((counts) => counts.questionId === question.id) ?? { count: 0, mine: false };
  showVote(vote);
  voteButton.hidden = question.mine;
  byId('votes').hidden = !question.mine || !vote.count;
  byId('votes').textContent = COPY.votes(vote.count);

  byId('edit').hidden = !question.mine;
  byId('edit').href = editUrl(course.id, question.id);

  role = course.role;
  const isStudent = role === 'student';
  anonymity.hidden = !isStudent;
  byId('anonymous-hint').hidden = !isStudent;
  byId('staff-note').hidden = isStudent;
  byId('staff-role').textContent = ROLE[role];
  showAnswers(answers);
  showComments(comments);
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const level = form.elements.anonymity.value; // '' when none is chosen
  const valid = showErrors({
    answer: bodyError(answerText.value, COPY.missing.answer),
    anonymity: level || anonymity.hidden ? null : COPY.missing.anonymity,
  });
  if (!valid) return;
  const created = await sendPost(form, answersPath, { body: answerText.value, anonymity: level || undefined });
  if (!created) return;
  form.reset(); // the level too: it is chosen for each post (D-013)
  onAnswer(created.answer.id);
});

loadPage([coursePath, questionPath, answersPath, commentsPath, `${coursePath}/vote-counts`], showQuestion);
