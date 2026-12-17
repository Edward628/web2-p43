// DS-p43-course: the questions of a course, from GET /api/courses/:id, its
// /questions, /answer-counts and /vote-counts (C-001); its announcements are in
// announcements.js. The search, the folder and
// the state are applied by the server (D-025): a search is sent with „Caută” or
// Enter, the folder and the state as soon as they change. Text is set with
// textContent only.
import { showAnnouncements } from './announcements.js';
import { call } from './api.js';
import { askUrl, idFromUrl, loadPage, questionUrl, queueUrl, statsUrl, unansweredUrl } from './page.js';
import { ROLE, formatAnswers, formatWhen } from './format.js';
import { authorFact, textElement, validatedFact } from './posts.js';
import { FOUND_IN_ANSWER, SEARCH_ERROR, emptyText, foundLine } from './course-text.js';

const courseId = idFromUrl('course');
const byId = (id) => document.getElementById(id);
const form = byId('filters');
const search = byId('q');
const folder = byId('folder');
const state = byId('state');
const questions = byId('questions');
const searchButton = byId('search');

const COPY = { search: 'Caută', searching: 'Se caută…' };

// answers: { count, validated }, votes: { count }, or undefined when there is none
function questionRow(question, folderName, answers, votes) {
  const item = document.createElement('li');
  const link = textElement('a', question.title);
  link.href = questionUrl(courseId, question.id);
  const facts = textElement('p', '', 'facts');
  if (question.foundInAnswer) facts.append(textElement('span', FOUND_IN_ANSWER));
  facts.append(textElement('span', folderName), authorFact(question), textElement('span', formatWhen(question.createdAt)));
  facts.append(textElement('span', formatAnswers(answers?.count)));
  if (votes) facts.append(textElement('span', votes.count === 1 ? '1 vrea să știe' : `${votes.count} vor să știe`));
  if (answers?.validated) facts.append(validatedFact());
  item.append(link, facts);
  return item;
}

// What the course page knows after its first load.
let page = null; // { folderNames, answers, votes }
let shown = { search: null, folderId: 0, state: null }; // the filters of the list on screen
let latest = 0; // the newest list request; older answers are ignored

const chosen = () => ({ search: search.value.trim() || null, folderId: Number(folder.value), state: state.value || null });

function showList(list, filters, words) {
  shown = filters;
  const { folderNames, answers, votes } = page;
  questions.replaceChildren(...list.map((question) => (
    questionRow(question, folderNames.get(question.folderId), answers.get(question.id), votes.get(question.id))
  )));
  questions.hidden = !list.length;
  const line = list.length ? foundLine(list.length, filters, words) : null;
  byId('found').hidden = !line;
  if (line) [byId('found-count').textContent, byId('found-rest').textContent] = line;
  const filtered = filters.search || filters.folderId || filters.state;
  byId('empty-folder').hidden = list.length > 0 || !filtered;
  if (!list.length && filtered) {
    [byId('empty-folder-title').textContent, byId('empty-folder-help').textContent] = emptyText(filters, folderNames.get(filters.folderId) ?? null);
  }
  for (const button of document.querySelectorAll('.clear-search')) button.hidden = !filters.search;
}

// Asks the server for the list with the chosen filters. On failure the list on
// screen stays, and so do the folder and state it was made with.
async function applyFilters() {
  const filters = chosen();
  const request = ++latest;
  const params = new URLSearchParams();
  if (filters.search) params.set('q', filters.search);
  if (filters.folderId) params.set('folder', filters.folderId);
  if (filters.state) params.set('state', filters.state);
  byId('search-alert').hidden = true;
  searchButton.disabled = true;
  searchButton.textContent = COPY.searching;
  questions.setAttribute('aria-busy', 'true');
  const res = await call(`/api/courses/${courseId}/questions?${params}`);
  const data = res?.ok ? await res.json().catch(() => null) : null;
  if (request !== latest) return;
  searchButton.disabled = false;
  searchButton.textContent = COPY.search;
  questions.removeAttribute('aria-busy');
  if (res?.status === 401) return location.replace('/login.html');
  if (data) return showList(data.questions, filters, data.words);
  folder.value = shown.folderId || '';
  state.value = shown.state ?? '';
  [byId('search-alert-title').textContent, byId('search-alert-text').textContent] = SEARCH_ERROR;
  byId('search-alert').hidden = false;
}

function showCourse({ course }, { questions: all }, { answerCounts }, { voteCounts }, announcements) {
  byId('course-name').textContent = course.name;
  byId('role').textContent = ROLE[course.role];
  for (const link of document.querySelectorAll('.ask-link')) link.href = askUrl(course.id);
  byId('queue-link').href = queueUrl(course.id);
  byId('unanswered-link').href = unansweredUrl(course.id);
  byId('unanswered-link').hidden = course.role === 'student'; // staff only (D-024)
  byId('stats-link').href = statsUrl(course.id);
  byId('stats-link').hidden = course.role !== 'professor'; // the professor only (D-026)

  showAnnouncements(course.id, course.role, announcements);

  page = {
    folderNames: new Map(course.folders.map(({ id, name }) => [id, name])),
    answers: new Map(answerCounts.map((counts) => [counts.questionId, counts])),
    votes: new Map(voteCounts.map((counts) => [counts.questionId, counts])),
  };
  const choices = course.folders.map(({ id, name }) => {
    const option = textElement('option', name);
    option.value = id;
    return option;
  });
  folder.replaceChildren(folder.options[0], ...choices); // "Toate" stays first
  // The first load has no filters, so they start empty, also when the browser
  // restored the old values.
  search.value = '';
  folder.value = '';
  state.value = '';
  showList(all, { search: null, folderId: 0, state: null });
  byId('search-alert').hidden = true;
  byId('ask').hidden = !all.length; // the empty state has its own
  byId('list-head').hidden = !all.length;
  byId('empty').hidden = all.length > 0;
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  applyFilters();
});
folder.addEventListener('change', applyFilters);
state.addEventListener('change', applyFilters);
for (const button of document.querySelectorAll('.clear-search')) {
  button.addEventListener('click', () => {
    search.value = '';
    applyFilters();
    search.focus();
  });
}

const load = () => loadPage(['', '/questions', '/answer-counts', '/vote-counts', '/announcements'].map((path) => `/api/courses/${courseId}${path}`), showCourse);
load();

// Back from a question, the browser may show this page as it was: without the new
// question or answer.
globalThis.addEventListener('pageshow', (event) => {
  if (event.persisted) load();
});
