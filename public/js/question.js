// DS-p43-question: one question with its answers, comments and votes, from
// GET /api/courses/:id (the folder's name) and its questions/:id, /answers,
// /comments, /duplicates and vote-counts; a new answer with POST …/answers; my
// vote with PUT and DELETE …/vote; following with PUT and DELETE …/follow; the attachments from …/attachments/:number (C-001). The answers are in answers.js, the merged
// questions in merge.js, the quotes in question-text.js (D-032). Text is set with textContent only.
import { createAnswerList } from './answers.js';
import { call } from './api.js';
import { bodyError, sendPost, showErrors } from './compose.js';
import { ROLE, attachmentFacts, formatCount } from './format.js';
import { buildMarkdown } from './markdown.js';
import { mergeOnClick, separateOnClick, showDuplicates, showMergedInto } from './merge.js';
import { courseUrl, editUrl, hideAlert, idFromUrl, loadPage, questionUrl, showAlert } from './page.js';
import { byline, icon, textElement } from './posts.js';
import { quoteAnswer, quoteComment, quoteNote } from './question-text.js';

const questionId = idFromUrl('question');
const courseId = idFromUrl('course');
const coursePath = `/api/courses/${courseId}`;
const questionsPath = `${coursePath}/questions`;
const questionPath = `${questionsPath}/${questionId}`;
const answersPath = `${questionPath}/answers`;
const duplicatesPath = `${questionPath}/duplicates`;
const byId = (id) => document.getElementById(id);
const form = byId('form');
const answerText = byId('answer');
const anonymity = byId('anonymity');
const voteButton = byId('vote');
const followButton = byId('follow');

const COPY = {
  vote: 'Și eu vreau să știu',
  // Where I cannot vote: on my own question or on a duplicate.
  votes: (count) => formatCount(count, 'persoană vrea să știe', 'persoane vor să știe'),
  missing: { answer: 'Scrie răspunsul.', anonymity: 'Alege cine îți vede numele.' },
  notVoted: ['Serverul nu răspunde acum.', 'Votul tău nu s-a schimbat. Încearcă din nou.'],
  follow: 'Urmărește',
  following: 'Urmărești',
  notFollowed: ['Nu am putut schimba urmărirea.', 'Verifică conexiunea la internet și încearcă din nou.'],
  image: (number) => `Atașamentul ${number}, imagine`,
};

let list; // the answers (answers.js)
let voted;
let followed;
let isStudent;
let isMine;
let isDuplicate;
let answeredElsewhere; // a question merged into this one has answers
let questionTitle;

// One note, moved to the answer last quoted. The quote has no author's name
// (D-032); when the browser does not let the page copy, it is shown to copy by hand.
const quoteNoteElement = textElement('div', '', 'note quote-note');
quoteNoteElement.setAttribute('role', 'status');

async function quote({ kind, post, answerId, card }) {
  const url = new URL(`${questionUrl(courseId, questionId)}#answer-${answerId}`, location.origin).href;
  const text = (kind === 'answer' ? quoteAnswer : quoteComment)(post, { title: questionTitle, url });
  const copied = await (navigator.clipboard?.writeText(text).then(() => true, () => false) ?? false);
  const [title, detail] = quoteNote(post, copied);
  const line = document.createElement('p');
  line.append(textElement('strong', title), ` ${detail}`);
  const shown = copied ? textElement('pre', text) : document.createElement('textarea');
  if (!copied) {
    Object.assign(shown, { readOnly: true, value: text });
    shown.setAttribute('aria-label', 'Citatul');
  }
  card.append(quoteNoteElement);
  quoteNoteElement.replaceChildren(line, shown);
  if (!copied) shown.select(); // selected, ready to copy; the focus stays on the button
}

function showVote({ count, mine }) {
  voted = mine;
  voteButton.setAttribute('aria-pressed', String(mine));
  // A duplicate takes no new votes, but mine can be taken back (D-019).
  const canVote = !isMine && (mine || !isDuplicate);
  voteButton.hidden = !canVote;
  byId('votes').hidden = canVote || !count;
  byId('votes').textContent = COPY.votes(count);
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
  else if (res?.status === 409 && await showMergedNow()) return;
  else showAlert(COPY.notVoted);
  (voteButton.hidden ? byId('earlier') : voteButton).focus({ preventScroll: true }); // it lost the focus while disabled
});

function showFollow(following) {
  followed = following;
  followButton.setAttribute('aria-pressed', String(following));
  // Students, not on their own question; a duplicate takes no new follower, but
  // one who follows it can stop (D-030, D-019).
  const canFollow = isStudent && !isMine && (following || !isDuplicate);
  followButton.hidden = !canFollow;
  byId('follow-help').hidden = !canFollow;
  followButton.replaceChildren(...(following ? [icon('check'), COPY.following] : [COPY.follow]));
}

followButton.addEventListener('click', async () => {
  followButton.disabled = true;
  hideAlert();
  const res = await call(`${questionPath}/follow`, { method: followed ? 'DELETE' : 'PUT' });
  const answer = res?.ok ? await res.json().catch(() => null) : null;
  followButton.disabled = false;
  if (res?.status === 401) location.replace('/login.html');
  else if (answer) showFollow(answer.following);
  else if (res?.status === 409 && await showMergedNow()) return;
  else showAlert(COPY.notFollowed);
  (followButton.hidden ? byId('earlier') : followButton).focus({ preventScroll: true }); // it lost the focus while disabled
});

function showAnswers({ byStaff, byStudents }) {
  byId('staff-answers').replaceChildren(...byStaff);
  byId('student-answers').replaceChildren(...byStudents);
  byId('staff-section').hidden = !byStaff.length;
  byId('student-section').hidden = !byStudents.length;
  byId('no-answers').hidden = byStaff.length + byStudents.length > 0 || answeredElsewhere;
}

// Someone merged this question after the page was loaded: shows the link to the
// earlier one, if the server gives it. The text being written stays.
// Images in a grid, each a link to itself; PDFs as rows, downloaded (D-029).
function showAttachments(attachments) {
  const images = [];
  const rows = [];
  for (const { number, name, mime, size } of attachments) {
    const url = `${questionPath}/attachments/${number}`;
    const link = document.createElement('a');
    link.href = url;
    const item = document.createElement('li');
    if (mime === 'application/pdf') {
      link.textContent = name;
      item.append(icon('file'), link, textElement('span', attachmentFacts({ size }), 'help'));
      rows.push(item);
    } else {
      const image = document.createElement('img');
      image.src = url;
      image.alt = COPY.image(number);
      link.append(image);
      item.append(link);
      images.push(item);
    }
  }
  byId('file-grid').replaceChildren(...images);
  byId('file-grid').hidden = !images.length;
  byId('file-rows').replaceChildren(...rows);
  byId('file-rows').hidden = !rows.length;
  byId('files').hidden = !attachments.length;
}

async function showMergedNow() {
  const res = await call(duplicatesPath);
  const found = res?.ok ? await res.json().catch(() => null) : null;
  if (!found?.mergedInto) return false;
  showMergedInto(courseId, found.mergedInto);
  byId('earlier').focus();
  return true;
}

function showQuestion({ course }, { question, following, attachments }, answers, comments, { voteCounts }, { mergedInto, duplicates }) {
  const { role } = course;
  isMine = question.mine;
  isStudent = role === 'student';
  isDuplicate = mergedInto !== null;
  answeredElsewhere = duplicates.some((duplicate) => duplicate.answers.length > 0);
  showMergedInto(course.id, mergedInto);
  byId('back').textContent = `← ${course.name}`;
  byId('back').href = courseUrl(course.id);
  byId('folder').textContent = course.folders.find(({ id }) => id === question.folderId)?.name;
  questionTitle = question.title;
  byId('title').textContent = question.title;
  byId('byline').replaceChildren(byline(question));
  byId('body').replaceChildren(...buildMarkdown(question.body));
  showAttachments(attachments);

  const vote = voteCounts.find((counts) => counts.questionId === question.id) ?? { count: 0, mine: false };
  showVote(vote);
  showFollow(following);

  byId('edit').hidden = !question.mine;
  byId('edit').href = editUrl(course.id, question.id);

  const isStaff = role !== 'student';
  byId('merge').hidden = !isStaff || isDuplicate;
  byId('separate').hidden = !isStaff || !isDuplicate;
  if (isStaff && isDuplicate) separateOnClick(byId('separate'), questionPath);
  else if (isStaff) mergeOnClick(byId('merge'), question, questionsPath);

  byId('answer-section').hidden = isDuplicate;
  byId('answer-below').hidden = isDuplicate;
  anonymity.hidden = !isStudent;
  byId('anonymous-hint').hidden = !isStudent;
  byId('staff-note').hidden = isStudent;
  byId('staff-role').textContent = ROLE[role];
  list = createAnswerList({ path: questionPath, role, show: showAnswers, onQuote: quote });
  list.showAnswers(answers);
  list.showComments(comments);
  showDuplicates(duplicates, { questionsPath, role });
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
  if (created.merged) {
    if (!await showMergedNow()) form.querySelector('.not-sent').hidden = false;
    return;
  }
  form.reset(); // the level too: it is chosen for each post (D-013)
  list.onAnswer(created.answer.id);
});

loadPage([coursePath, questionPath, answersPath, `${questionPath}/comments`, `${coursePath}/vote-counts`, duplicatesPath], showQuestion);
