// Screenshots of the pages (DESIGN.md → Procedure, step 5): every screen that is
// built, light and dark, at 360px and 1440px.
//
//   npm run screenshot                     default states → docs/design/screens/
//   npm run screenshot -- --all-states DIR every state → DIR (not committed)
//
// The app is started in this process (needs DATABASE_URL and SESSION_SECRET,
// read from .env); the API answers are stubbed in the browser, so every state
// (401, 429, server unreachable, loading, long text) can be reproduced.
// First time: npx playwright install chromium (and its system libraries).
import { mkdir } from 'node:fs/promises';
import { once } from 'node:events';
import { chromium } from 'playwright';
import { loadConfig } from '../src/config.js';
import { createApp } from '../src/app.js';
import { renderMarkdown } from '../src/markdown.js';
import { orderQueue } from '../src/queue-rule.js';
import { waitFor } from '../src/eta.js';
import { CAPPED, FIRST, HISTORY, LONG, ME, PRIORITY_FOLDER, SESSION } from './queue-mock.js';

const SCREENS_DIR = 'docs/design/screens';
const WIDTHS = [360, 1440];
const HEIGHT = 800;
const THEMES = ['light', 'dark'];
const LONG_EMAIL = 'alexandra-maria.constantinescu-popovici.student.anul3@ulbsibiu.ro';
const LONG_NAME = 'Alexandra-Maria Constantinescu-Popovici Wolfeschlegelsteinhausenbergerdorff';

const json = (status, body) => ({ status, contentType: 'application/json', body: JSON.stringify(body) });
const me = (displayName, role) => json(200, { user: { id: 1, email: 'a@example.test', displayName, role } });
const courses = (...list) => json(200, { courses: list.map(([name, role], i) => ({ id: i + 1, name, role })) });
const PILOT = ['Ingineria sistemelor de programare', 'student'];
const LONG_COURSE = 'Metode și instrumente pentru proiectarea, verificarea și întreținerea sistemelor informatice de dimensiuni mari';
const never = () => new Promise(() => {});
const settings = (notifyAnswers = true, digest = 'off') => json(200, { notifyAnswers, digest });
const serverError = () => json(500, { error: 'server_error' });
const notFound = () => json(404, { error: 'not_found' });

// The pages show "acum 10 minute": the clock stands still, so that a new run
// gives the same pictures.
const NOW = '2026-12-12T15:30:00+02:00';
const FOLDERS = ['Teme și laborator', 'Proiect', 'Examen', 'Logistică', 'Altele'].map((name, i) => ({ id: i + 1, name }));
const course = (role = 'student', name = PILOT[0]) => json(200, { course: { id: 1, name, role, folders: FOLDERS } });

// The author fields of a post, as src/authorship.js sends them.
const ANONYMOUS = { mine: false, author: null, anonymity: null };
const by = (displayName, anonymity = 'public') => ({ mine: false, author: { displayName }, anonymity });
const own = (anonymity) => ({ mine: true, author: null, anonymity });
const CLASSMATES = 'anonymous_to_classmates';

const LONG_TITLE = 'De ce primesc „ECONNREFUSED 127.0.0.1:5432 dupa_docker_compose_up_fara_wait_pe_un_calculator_lent” când rulez testele?';
// DS-p43-course: the announcements of the mock (D-031), newest first.
const announcement = (id, author, authorRole, createdAt, body) => ({ id, createdAt, authorRole, ...author, body: renderMarkdown(body) });
const ANNOUNCEMENTS = [
  announcement(5, by('Dan Marinescu'), 'professor', '2026-12-12T13:30:00+02:00', '**Laboratorul 6 se mută joi, 18 decembrie, în sala E-204.** Veniți cu Docker instalat.'),
  announcement(4, by('Dan Marinescu'), 'professor', '2026-12-11T18:10:00+02:00', 'Termenul pentru tema 3 este duminică, 21 decembrie, ora 23:59. Predarea se face pe Classroom.'),
  announcement(3, by('Elena Pop'), 'assistant', '2026-12-10T09:30:00+02:00', 'Consultațiile de miercuri încep la `10:00`, nu la 9:00.'),
  announcement(2, by('Dan Marinescu'), 'professor', '2026-12-08T12:00:00+02:00', 'Bine ați venit pe platformă! Puneți aici întrebările despre curs și laborator.'),
  announcement(1, by('Elena Pop'), 'assistant', '2026-12-07T16:45:00+02:00', 'Enunțul proiectului e în folderul *Proiect*.'),
];
const LONG_ANNOUNCEMENT = announcement(6, by('Dan Marinescu'), 'professor', '2026-12-12T15:25:00+02:00', `**Examenul din sesiune: structura, ce intră și cum se notează, pe scurt, cu toate detaliile pe care le-ați cerut la ultimul curs**

- Subiectele 1–3 din capitolele 1–7, fără capitolul 4.2
- Proiectul contează 40%; prezentarea e obligatorie

Tot regulamentul: https://example.test/ingineria-sistemelor-de-programare/examen/regulament-complet-2026-2027-varianta-finala.pdf`);
const announcements = (list) => () => json(200, { announcements: list });
// As the professor, who wrote the first two.
const STAFF_ANNOUNCEMENTS = ANNOUNCEMENTS.map((a, i) => (i < 2 ? { ...a, ...own('public') } : a));
const PROFESSOR = { course: () => course('professor'), questions: () => questions(by('Ioana Radu', CLASSMATES), by('Mihai Ionescu'), ANONYMOUS) };
const ANNOUNCED = 'Laboratorul de vineri se ține online, pe Meet; linkul e în Classroom.';
async function writeAnnouncement(page, send = false) {
  await page.click('#write-announcement');
  await page.fill('#announcement-text', ANNOUNCED);
  if (send) await page.click('#announcement-form [type=submit]');
}

const QUESTIONS = [
  { id: 1, title: 'Cum pornim baza de date în Docker la laboratorul 5?', folderId: 1, createdAt: '2026-12-12T15:20:00+02:00' },
  { id: 2, title: 'Se poate prezenta proiectul și în altă săptămână?', folderId: 2, createdAt: '2026-12-11T18:42:00+02:00' },
  { id: 3, title: 'Ce capitole intră la examen?', folderId: 3, createdAt: '2026-12-09T11:05:00+02:00' },
];
const questions = (...authors) => json(200, { questions: QUESTIONS.map((q, i) => ({ ...q, ...authors[i] })) });
const studentList = () => questions(ANONYMOUS, by('Mihai Ionescu'), ANONYMOUS);
// The course list with filters (D-025), from GET …/questions?…
const noQuestions = () => json(200, { questions: [] });
const searchList = () => json(200, { questions: [
  { ...QUESTIONS[0], ...ANONYMOUS, foundInAnswer: false },
  { id: 4, title: 'Docker nu pornește pe Windows după actualizare', folderId: 1, createdAt: '2026-12-11T09:30:00+02:00', ...by('Andrei Mureșan'), foundInAnswer: false },
  { id: 5, title: 'Testele de integrare pică la mine, dar la colegi merg', folderId: 1, createdAt: '2026-12-08T09:12:00+02:00', ...ANONYMOUS, foundInAnswer: true },
] });
const someWordsList = () => json(200, { words: 'some', questions: [
  { id: 6, title: 'Nu pornește baza de date în Docker la laboratorul 5', folderId: 1, createdAt: '2026-12-11T09:30:00+02:00', ...by('Andrei Mureșan'), foundInAnswer: false },
  { id: 7, title: 'Cum predăm tema 3?', folderId: 1, createdAt: '2026-12-09T11:05:00+02:00', ...ANONYMOUS, foundInAnswer: false },
] });
const unansweredList = () => json(200, { questions: [
  { ...QUESTIONS[2], ...ANONYMOUS },
  { id: 4, title: 'Docker nu pornește pe Windows după actualizare', folderId: 1, createdAt: '2026-12-11T09:30:00+02:00', ...by('Andrei Mureșan') },
] });
const LONG_SEARCH = 'ECONNREFUSED 127.0.0.1:5432 dupa_docker_compose_up_fara_wait_pe_un_calculator_lent la testele de integrare';
async function searchFor(page, text) {
  await page.fill('#q', text);
  await page.click('#search');
}
const longList = () => json(200, { questions: [
  { ...QUESTIONS[0], id: 9, title: LONG_TITLE, ...by(LONG_NAME, CLASSMATES) },
  ...Array.from({ length: 4 }, () => QUESTIONS.map((q) => ({ ...q, ...own(CLASSMATES) }))).flat(),
] });

const BODY = 'Am rulat `docker compose up -d`, dar testele nu se conectează:\n\n```\nconnect ECONNREFUSED 127.0.0.1:5432\n```\n\nTrebuie să mai aștept ceva?';
const LONG_BODY = `# Pe calculatorul lent

Am urmat pașii din laborator și am încercat pe două calculatoare. Pe cel lent, testele pornesc **înainte** ca baza de date să fie gata.

\`\`\`
Error: connect ECONNREFUSED 127.0.0.1:5432 at TCPConnectWrap.afterConnect [as oncomplete] (node:net:1637:16) while running test/integration/database-connection.test.js
npm error code 1
\`\`\`

> Porniți containerele înainte de teste.

- Docker Desktop, ultima versiune
- <https://example.test/o-adresa-foarte-lunga-fara-spatii/care-trebuie-sa-treaca-pe-randul-urmator/fara-sa-iasa-din-ecran>

<b>HTML-ul rămâne text</b>`;
const question = (author, { title = QUESTIONS[0].title, body = BODY, following = false, attachments = [] } = {}) => json(200, {
  question: { ...QUESTIONS[0], title, ...author, body: renderMarkdown(body) }, following, attachments,
});

// Attachments (D-029): two images and a PDF, as in the mock; the images are the
// mock's drawings (the real server sends only PNG, JPEG, GIF, WebP and PDF).
const KB = 1024;
const ATTACHMENTS = [
  { number: 1, name: 'atasament-1.png', mime: 'image/png', size: 340 * KB },
  { number: 2, name: 'atasament-2.png', mime: 'image/png', size: 210 * KB },
  { number: 3, name: 'atasament-3.pdf', mime: 'application/pdf', size: 820 * KB },
];
const PICTURES = [
  '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="200" viewBox="0 0 640 200"><rect width="640" height="200" fill="#1e1e1e"/><text x="16" y="18" font-family="sans-serif" font-size="12" fill="#aaa">Terminal</text><text x="16" y="40" font-family="monospace" font-size="14" fill="#9fe39f">$ docker compose up -d</text><text x="16" y="62" font-family="monospace" font-size="14" fill="#9fe39f">[+] Running 1/1  Container db  Started</text><text x="16" y="84" font-family="monospace" font-size="14" fill="#9fe39f">$ npm test</text><text x="16" y="106" font-family="monospace" font-size="14" fill="#9fe39f">Error: connect ECONNREFUSED 127.0.0.1:5432</text></svg>',
  '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="200" viewBox="0 0 640 200"><rect width="640" height="200" fill="#1e1e1e"/><text x="16" y="18" font-family="sans-serif" font-size="12" fill="#aaa">docker ps</text><text x="16" y="40" font-family="monospace" font-size="14" fill="#9fe39f">CONTAINER ID   IMAGE         STATUS</text><text x="16" y="62" font-family="monospace" font-size="14" fill="#9fe39f">3f2a9c1d   postgres:17   Up 4 seconds (health: starting)</text></svg>',
];
const picture = (url) => ({ status: 200, contentType: 'image/svg+xml', body: PICTURES[Number(url.split('/').pop()) - 1] ?? PICTURES[0] });
// Files chosen on the ask page: only their names, types and sizes matter.
const chosen = (name, mimeType, size) => ({ name, mimeType, buffer: Buffer.alloc(Math.round(size)) });
const SCREENSHOT = chosen('captura-docker.png', 'image/png', 340 * KB);
const SHEET = chosen('tema3-enunt.pdf', 'application/pdf', 820 * KB);
async function chooseFiles(page, files, { send = false } = {}) {
  await page.setInputFiles('#files', files);
  if (send) await submitQuestion(page);
}
// Answers to the uploads of one screenshot, in turn: the first goes, then `then`.
const uploads = (then) => () => {
  let count = 0;
  return async () => (count++ === 0 ? json(201, { attachment: ATTACHMENTS[0] }) : then());
};

const ANSWERS = [
  { id: 1, createdAt: '2026-12-12T15:22:00+02:00', authorRole: 'student', validated: false, ...by('Mihai Ionescu') },
  { id: 2, createdAt: '2026-12-12T15:24:00+02:00', authorRole: 'student', validated: false, ...ANONYMOUS },
  { id: 3, createdAt: '2026-12-12T15:25:00+02:00', authorRole: 'professor', validated: true, ...by('Dan Marinescu') },
];
const ANSWER_BODIES = [
  'La mine a mers după ce am așteptat câteva secunde și am rulat testele din nou.',
  'Verifică și dacă portul e liber:\n\n```\nlsof -i :5432\n```',
  'Exemplu de răspuns: pornește cu `docker compose up -d --wait`. Opțiunea `--wait` așteaptă până când baza de date acceptă conexiuni.',
];
// changes: for each answer, the fields that differ from the ones above
const answers = (...changes) => json(200, { answers: ANSWERS.map((a, i) => {
  const { body = ANSWER_BODIES[i], ...fields } = changes[i] ?? {};
  return { ...a, ...fields, body: renderMarkdown(body) };
}) });
const noAnswers = () => json(200, { answers: [] });
const answerCounts = () => json(200, { answerCounts: [
  { questionId: 1, count: 3, validated: true }, { questionId: 2, count: 1, validated: false }, { questionId: 9, count: 20, validated: true },
] });

const voteCounts = (count = 3, mine = false) => json(200, { voteCounts: [
  ...(count ? [{ questionId: 1, count, mine }] : []), { questionId: 2, count: 1, mine: false }, { questionId: 9, count: 27, mine: false },
] });
const COMMENT = { id: 1, answerId: 3, createdAt: '2026-12-12T15:28:00+02:00', body: 'Acum merge, mulțumesc!', ...ANONYMOUS };
const comments = (...more) => json(200, { comments: [COMMENT, ...more.map((c, i) => ({ ...COMMENT, id: i + 2, ...c }))] });
const noComments = () => json(200, { comments: [] });

const duplicates = (mergedInto, ...list) => json(200, { mergedInto, duplicates: list });
const DUPLICATE = {
  id: 4, title: 'Nu pornește baza de date din Docker la lab 5', folderId: 1, createdAt: '2026-12-12T15:25:00+02:00', ...ANONYMOUS,
  body: renderMarkdown('Containerul pornește, dar aplicația spune că nu găsește baza de date.'),
  answers: [
    { id: 11, createdAt: '2026-12-12T15:27:00+02:00', authorRole: 'professor', validated: false, ...by('Dan Marinescu'), body: renderMarkdown('Verifică numele bazei de date din `.env`.') },
    { id: 12, createdAt: '2026-12-12T15:28:00+02:00', authorRole: 'student', validated: false, ...ANONYMOUS, body: renderMarkdown('La mine lipsea fișierul cu totul.') },
  ],
  comments: [],
};
const NO_ANSWERS = { ...DUPLICATE, id: 5, title: LONG_TITLE, createdAt: '2026-12-12T15:29:00+02:00', body: renderMarkdown('Se întâmplă doar prima dată.'), answers: [] };
const EARLIER = () => duplicates({ id: 8, title: 'Docker: cum pornesc baza de date?' });
// A professor on a question that has earlier ones.
const MERGE = {
  course: () => course('professor'),
  question: () => json(200, { question: { ...QUESTIONS[0], id: 7, ...by('Ioana Radu', CLASSMATES), body: renderMarkdown(BODY) }, following: false, attachments: [] }),
  votes: () => json(200, { voteCounts: [{ questionId: 7, count: 3, mine: false }] }),
  questions: () => json(200, { questions: [
    { ...QUESTIONS[0], id: 7, ...ANONYMOUS }, { ...QUESTIONS[1], id: 3, ...ANONYMOUS }, { ...QUESTIONS[2], id: 2, ...ANONYMOUS },
    { ...QUESTIONS[2], id: 1, title: 'Docker: cum pornesc baza de date?', ...ANONYMOUS },
  ] }),
  similar: () => json(200, { questions: [{ id: 1, title: 'Docker: cum pornesc baza de date?', answerCount: 0, validated: false }] }),
};
async function openMerge(page, { choose = null, send = false } = {}) {
  await page.click('#merge');
  await page.waitForSelector('#into');
  if (choose) await page.selectOption('#into', choose);
  if (send) await page.click('.inline-form [type=submit]');
}

async function writeComment(page, { level = CLASSMATES, send = true } = {}) {
  await page.click('#staff-answers .actions button');
  if (level) {
    await page.fill('.inline-form textarea', 'La mine încă nu pornește.');
    await page.selectOption('.inline-form select', level);
  }
  if (send) await page.click('.inline-form [type=submit]');
}

const source = (text) => json(200, { source: text });
const MINE = {
  question: () => question(own(CLASSMATES)),
  answers: () => answers({}, own('anonymous_to_professor')),
  comments: () => comments({ ...own(CLASSMATES), answerId: 1, body: 'La mine încă nu pornește.' }),
};

// Opens the edit form of my answer (or comment); text: what to write and save.
async function editOwn(page, where, text) {
  await page.click(`${where} button:has-text("Modifică")`);
  await page.waitForSelector('.inline-form');
  if (text === undefined) return;
  await page.fill('.inline-form textarea', text);
  await page.click('.inline-form [type=submit]');
}

async function submitAnswer(page) {
  await page.fill('#answer', ANSWER_BODIES[0]);
  await page.check(`#anonymity [value=${CLASSMATES}]`);
  await page.click('#submit');
}

const SIMILAR = [
  { id: 4, title: 'Docker: cum pornesc baza de date?', answerCount: 3, validated: true },
  { id: 5, title: 'Nu pornește baza de date la laborator', answerCount: 0, validated: false },
];
async function writeTitle(page) {
  await page.fill('#title', QUESTIONS[0].title);
  await page.waitForSelector('#similar:visible');
}

async function submitQuestion(page, { body = BODY, level = CLASSMATES } = {}) {
  await page.fill('#title', QUESTIONS[0].title);
  await page.selectOption('#folder', '1');
  await page.fill('#body', body);
  if (level) await page.check(`[value=${level}]`);
  await page.click('#submit');
}

async function submitLogin(page, email = 'ana.popescu@ulbsibiu.ro') {
  await page.fill('#email', email);
  await page.fill('#password', 'parola-exemplu');
  await page.click('#submit');
}

async function submitJoin(page, { name = 'Ana Popescu', password = 'parola-exemplu' } = {}) {
  await page.fill('#name', name);
  await page.fill('#email', 'ana.popescu@example.test');
  await page.fill('#password', password);
  await page.click('#submit');
}

// The queue (DS-p43-queue): the people of the mock, in the order orderQueue gives.
const minutesAgo = (n) => new Date(new Date(NOW).getTime() - n * 60_000).toISOString();
const MEETING = 'https://meet.example.test/abc-defg-hij';
const queueSession = (mode = 'in_person') => ({
  id: 1, mode, place: mode === 'online' ? null : 'Sala BM 204', openedAt: '2026-12-12T09:00:00+02:00',
  priorityFolderId: PRIORITY_FOLDER, maxPasses: 2, noShowMinutes: 5,
});
const withStatus = (entries, id, status) => entries.map((e) => (e.id === id ? { ...e, status } : e));
function placesIn(entries) {
  const order = orderQueue(entries, { priorityFolderId: PRIORITY_FOLDER });
  return { order, of: (id) => order.find((p) => p.id === id) ?? { position: null, passedBy: null, priority: null } };
}
const entryFields = (e) => ({
  id: e.id, subject: e.subject, kind: e.kind, folderId: e.folderId, status: e.status, joinedAt: e.joinedAt.toISOString(), calledAt: e.calledAt ?? null,
});
// calledMinutesAgo: Elena, the first seen, is called and not finished yet.
function staffQueue(entries, { calledMinutesAgo } = {}) {
  const all = calledMinutesAgo === undefined ? entries : withStatus(entries, 1, 'called').map((e) => (e.id === 1 ? { ...e, calledAt: minutesAgo(calledMinutesAgo) } : e));
  const { order, of } = placesIn(all);
  const shown = [...all.filter((e) => e.status === 'called'), ...order.map((p) => all.find((e) => e.id === p.id))];
  const list = shown.map((e) => ({ ...entryFields(e), name: { displayName: e.name }, ...of(e.id) }));
  return () => json(200, { session: queueSession(), waiting: order.length, entries: list });
}
// status: the student's own entry (Andrei's), or null when they have none.
function studentQueue(entries, { status = 'waiting', mode = 'in_person', history = HISTORY } = {}) {
  const all = status ? withStatus(entries, ME, status) : entries.filter((e) => e.id !== ME);
  const { order, of } = placesIn(all);
  const own = all.find((e) => e.id === ME);
  const { position, passedBy, priority } = own ? of(ME) : {};
  const mine = own && {
    ...entryFields({ ...own, calledAt: status === 'called' ? minutesAgo(1) : null }),
    position, ahead: position ? position - 1 : null, passedBy, priority,
    link: status === 'called' && mode === 'online' ? MEETING : null,
  };
  const ahead = position ? order.slice(0, position - 1).map((p) => all.find((e) => e.id === p.id).kind) : null;
  const estimate = ahead && { ...waitFor(ahead, history), startMinutes: { short: 5, long: 15 } };
  return () => json(200, { session: queueSession(mode), waiting: order.length, mine: mine ?? null, ...(own ? { estimate } : {}) });
}
const noSession = () => json(200, { session: null });
const staffCourse = () => course('professor');

// DS-p43-stats (D-026): the numbers of the mock; folders as [name, questions], most first.
const stats = ({ folders, ...rest }) => () => json(200, { ...rest, folders: folders.map(([name, questions], i) => ({ id: i + 1, name, questions })) });
const STATS = {
  answerTime: { averageMinutes: 18 * 60 + 40, answered: 23, waiting: 4 },
  folders: [['Teme și laborator', 12], ['Examen', 7], ['Logistică', 5], ['Proiect', 3], ['Altele', 0]],
  participation: { students: 31, queueStudents: 9, questions: 27, studentAnswers: 34, comments: 41, votes: 58 },
};
// DS-p43-unanswered (D-024): dueInMinutes and overdue as the server sends them,
// consistent with NOW and the 48 hours.
const late = (minutes) => ({ overdue: true, dueInMinutes: -minutes });
const left = (minutes) => ({ overdue: false, dueInMinutes: minutes });
const UNANSWERED = [
  { id: 3, title: 'Ce capitole intră la examen?', folderId: 3, createdAt: '2026-12-07T15:25:00+02:00', ...ANONYMOUS, ...late(3 * 24 * 60 + 5) },
  { id: 2, title: 'Laboratorul 3: trebuie predat și raportul?', folderId: 1, createdAt: '2026-12-09T21:25:00+02:00', ...by('Ioana Radu', CLASSMATES), ...late(18 * 60 + 5) },
  { id: 4, title: 'Docker nu pornește pe Windows după actualizare', folderId: 1, createdAt: '2026-12-11T12:00:00+02:00', ...by('Andrei Mureșan'), ...left(20 * 60 + 30) },
  { id: 6, title: 'Laboratorul de joi se mută în altă sală?', folderId: 4, createdAt: '2026-12-12T10:30:00+02:00', ...by('Mihai Ionescu'), ...left(43 * 60) },
];
const unanswered = (list) => () => json(200, { slaHours: 48, questions: list });

async function joinQueue(page, { send = true } = {}) {
  if (send) {
    await page.fill('#subject', 'Nu pornește baza de date în Docker și nu știu de ce');
    await page.selectOption('#folder', { label: 'Proiect' });
    await page.check('[name=kind][value=long]');
  }
  await page.click('#join-submit');
}

// Each state: the API stubs, then what to do on the page before the screenshot.
const SCREENS = {
  'DS-p43-login': {
    path: '/login.html',
    states: {
      default: {},
      focus: { act: (page) => page.keyboard.press('Tab') },
      'empty-field': {
        act: async (page) => {
          await page.fill('#email', 'ana.popescu@ulbsibiu.ro');
          await page.click('#submit');
        },
      },
      loading: { login: never, act: (page) => submitLogin(page) },
      'error-401': { login: () => json(401, { error: 'invalid_credentials' }), act: (page) => submitLogin(page) },
      'rate-limited-429': { login: () => json(429, { error: 'too_many_attempts' }), act: (page) => submitLogin(page) },
      'server-unreachable': { login: 'abort', act: (page) => submitLogin(page) },
      'long-text': { login: () => json(401, { error: 'invalid_credentials' }), act: (page) => submitLogin(page, LONG_EMAIL) },
    },
  },
  'DS-p43-join': {
    path: `/join.html#${'x'.repeat(43)}`, // looks like a token; the answers are stubbed
    states: {
      default: {},
      sending: { register: never, act: (page) => submitJoin(page) },
      'bad-link': { register: () => json(404, { error: 'invalid_invite' }), act: (page) => submitJoin(page) },
      'email-taken': { register: () => json(409, { error: 'email_taken' }), act: (page) => submitJoin(page) },
      'short-password': { act: (page) => submitJoin(page, { password: 'scurta' }) },
      unreachable: { register: 'abort', act: (page) => submitJoin(page) },
      'long-text': { register: 'abort', act: (page) => submitJoin(page, { name: LONG_NAME }) },
    },
  },
  'DS-p43-home': {
    path: '/',
    states: {
      default: { me: () => me('Ana Popescu', 'user') },
      'long-name': {
        me: () => me(LONG_NAME, 'user'),
        courses: () => courses([PILOT[0], 'professor'], [LONG_COURSE, 'student'], ['Curs de test', 'assistant']),
      },
      empty: { me: () => me('Ana Popescu', 'user'), courses: () => courses() },
      admin: { me: () => me('Admin de test', 'admin'), courses: () => courses() },
      loading: { me: never },
      'load-error': { me: serverError },
      'logout-error': {
        me: () => me('Ana Popescu', 'user'),
        logout: 'abort',
        act: (page) => page.click('#logout'),
      },
    },
  },
  // DS-p43-settings (D-028): the email settings, as the server gives them.
  'DS-p43-settings': {
    path: '/settings.html',
    states: {
      default: {},
      saved: { saveSettings: () => ({ status: 204 }), act: (page) => page.click('[type=submit]') },
      saving: { saveSettings: never, act: (page) => page.click('[type=submit]') },
      'save-error': { saveSettings: 'abort', act: (page) => page.click('[type=submit]') },
      'digest-weekly': { settings: () => settings(false, 'weekly') },
      staff: { courses: () => courses([PILOT[0], 'professor']) },
      loading: { settings: never },
      'load-error': { settings: serverError },
    },
  },
  'DS-p43-course': {
    path: '/course.html?course=1',
    states: {
      default: { questions: studentList },
      professor: { course: () => course('professor'), questions: () => questions(by('Ioana Radu', CLASSMATES), by('Mihai Ionescu'), ANONYMOUS) },
      search: { questions: studentList, list: searchList, act: (page) => searchFor(page, 'docker') },
      'search-some': { questions: studentList, list: someWordsList, act: (page) => searchFor(page, 'cum pornesc baza de date') },
      'search-none': { questions: studentList, list: noQuestions, act: (page) => searchFor(page, 'proiectul de echipa') },
      unanswered: { questions: studentList, list: unansweredList, act: (page) => page.selectOption('#state', 'unanswered') },
      filtered: { questions: studentList, list: noQuestions, act: (page) => page.selectOption('#folder', { label: 'Logistică' }) },
      searching: { questions: studentList, list: never, act: (page) => searchFor(page, 'docker') },
      'search-error': { questions: studentList, list: 'abort', act: (page) => searchFor(page, 'docker') },
      'search-long': { questions: studentList, list: noQuestions, act: (page) => searchFor(page, LONG_SEARCH) },
      empty: { questions: () => json(200, { questions: [] }) },
      long: { course: () => course('student', LONG_COURSE), questions: longList },
      loading: { questions: never },
      'load-error': { questions: serverError },
      'not-found': { course: notFound, questions: notFound },
      'ann-one': { questions: studentList, announcements: announcements(ANNOUNCEMENTS.slice(0, 1)) },
      'ann-many': { questions: studentList, announcements: announcements(ANNOUNCEMENTS) },
      'ann-all': { questions: studentList, announcements: announcements(ANNOUNCEMENTS), act: (page) => page.click('#all-announcements') },
      'ann-long': { questions: studentList, announcements: announcements([LONG_ANNOUNCEMENT, ...ANNOUNCEMENTS.slice(0, 2)]) },
      'ann-staff': { ...PROFESSOR, announcements: announcements(STAFF_ANNOUNCEMENTS) },
      'ann-staff-empty': { ...PROFESSOR, announcements: announcements([]) },
      'ann-write': { ...PROFESSOR, announcements: announcements(STAFF_ANNOUNCEMENTS), act: (page) => writeAnnouncement(page) },
      'ann-error': { ...PROFESSOR, announcements: announcements(STAFF_ANNOUNCEMENTS), postAnnouncement: 'abort', act: (page) => writeAnnouncement(page, true) },
      'ann-edit': {
        ...PROFESSOR,
        announcements: announcements(STAFF_ANNOUNCEMENTS),
        announcementSource: () => json(200, { source: 'Termenul pentru tema 3 este duminică, 21 decembrie, ora 23:59. Predarea se face pe Classroom.' }),
        act: (page) => page.click('#announcement-4 button:has-text("Modifică")'),
      },
      'ann-delete': { ...PROFESSOR, announcements: announcements(STAFF_ANNOUNCEMENTS), act: (page) => page.click('#announcement-5 button:has-text("Șterge")') },
    },
  },
  'DS-p43-ask': {
    path: '/ask.html?course=1',
    states: {
      default: {},
      staff: { course: () => course('professor') },
      missing: { act: (page) => page.click('#submit') },
      similar: { similar: () => json(200, { questions: SIMILAR }), act: writeTitle },
      'similar-long': {
        similar: () => json(200, { questions: [{ id: 6, title: LONG_TITLE, answerCount: 20, validated: true }, ...SIMILAR] }),
        act: writeTitle,
      },
      sending: { questions: never, act: (page) => submitQuestion(page) },
      unreachable: { questions: 'abort', act: (page) => submitQuestion(page) },
      long: { course: () => course('student', LONG_COURSE), act: (page) => submitQuestion(page, { body: 'abcd '.repeat(2496) }) },
      edit: { query: '&question=1', question: () => question(own(CLASSMATES)), source: () => source(BODY) },
      files: { act: (page) => chooseFiles(page, [SCREENSHOT, SHEET]) },
      'file-errors': {
        act: (page) => chooseFiles(page, [
          SCREENSHOT, chosen('poza-tabla.jpg', 'image/jpeg', 4.1 * KB * KB),
          chosen('notite.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 56 * KB),
        ]),
      },
      'too-many': {
        act: (page) => chooseFiles(page, [
          SCREENSHOT, SHEET, chosen('captura-3.png', 'image/png', 230 * KB), chosen('captura-4.png', 'image/png', 180 * KB),
        ]),
      },
      'file-errors-sent': {
        act: async (page) => {
          await chooseFiles(page, [chosen('notite.docx', 'application/msword', 56 * KB)]);
          await submitQuestion(page);
        },
      },
      uploading: {
        questions: () => json(201, { question: { id: 1 } }), upload: uploads(never),
        act: (page) => chooseFiles(page, [SCREENSHOT, SHEET], { send: true }),
      },
      'upload-failed': {
        questions: () => json(201, { question: { id: 1 } }), upload: uploads(() => 'abort'),
        act: (page) => chooseFiles(page, [SCREENSHOT, SHEET], { send: true }),
      },
      'upload-rejected': {
        questions: () => json(201, { question: { id: 1 } }), upload: uploads(() => json(415, { error: 'unsupported_type' })),
        act: (page) => chooseFiles(page, [SCREENSHOT, SHEET], { send: true }),
      },
      'pdf-refused': {
        questions: () => json(201, { question: { id: 1 } }), upload: uploads(() => json(422, { error: 'pdf_author' })),
        act: (page) => chooseFiles(page, [SCREENSHOT, SHEET], { send: true }),
      },
      'edit-files': {
        query: '&question=1', question: () => question(own(CLASSMATES), { attachments: ATTACHMENTS.slice(0, 1).concat({ ...ATTACHMENTS[2], number: 2, name: 'atasament-2.pdf' }) }),
        source: () => source(BODY),
      },
      'edit-error': {
        query: '&question=1', question: () => question(own(CLASSMATES)), source: () => source(BODY), save: 'abort',
        act: (page) => page.click('#submit'),
      },
      'edit-staff': { query: '&question=1', course: () => course('professor'), question: () => question(own('public')), source: () => source(BODY) },
      'edit-not-found': { query: '&question=1', question: notFound, source: notFound },
      loading: { course: never },
      'load-error': { course: serverError },
      'not-found': { course: notFound },
    },
  },
  'DS-p43-unanswered': {
    path: '/unanswered.html?course=1',
    states: {
      default: { course: staffCourse, unanswered: unanswered(UNANSWERED) },
      one: { course: staffCourse, unanswered: unanswered([UNANSWERED[3]]) },
      'none-late': { course: staffCourse, unanswered: unanswered(UNANSWERED.slice(2)) },
      empty: { course: staffCourse, unanswered: unanswered([]) },
      long: {
        course: () => course('professor', LONG_COURSE),
        unanswered: unanswered([
          { id: 9, title: LONG_TITLE, folderId: 1, createdAt: '2026-11-29T15:30:00+02:00', ...by(LONG_NAME, CLASSMATES), ...late(11 * 24 * 60) },
          ...UNANSWERED, ...UNANSWERED.map((q) => ({ ...q, id: q.id + 100 })),
        ]),
      },
      loading: { course: staffCourse, unanswered: never },
      'load-error': { course: staffCourse, unanswered: serverError },
      forbidden: { unanswered: () => json(403, { error: 'forbidden' }) },
      'not-found': { course: notFound, unanswered: notFound },
    },
  },
  'DS-p43-stats': {
    path: '/stats.html?course=1',
    states: {
      default: { course: staffCourse, stats: stats(STATS) },
      'no-answers': {
        course: staffCourse,
        stats: stats({
          answerTime: { averageMinutes: null, answered: 0, waiting: 3 },
          folders: [['Teme și laborator', 2], ['Examen', 1], ['Altele', 0], ['Logistică', 0], ['Proiect', 0]],
          participation: { students: 4, queueStudents: 0, questions: 3, studentAnswers: 0, comments: 0, votes: 1 },
        }),
      },
      empty: {
        course: staffCourse,
        stats: stats({
          answerTime: { averageMinutes: null, answered: 0, waiting: 0 },
          folders: FOLDERS.map(({ name }) => [name, 0]),
          participation: { students: 0, queueStudents: 0, questions: 0, studentAnswers: 0, comments: 0, votes: 0 },
        }),
      },
      long: {
        course: () => course('professor', LONG_COURSE),
        stats: stats({
          answerTime: { averageMinutes: 3 * 24 * 60 + 5 * 60 + 10, answered: 1204, waiting: 37 },
          folders: [
            ['Teme și laborator: Docker, Postgres, migrații, testele de integrare și tot ce ține de mediul local de dezvoltare', 1019],
            ['Examen', 96], ['Logistică', 64], ['Proiect', 41], ['Prezentări', 12], ['Bug-uri de la laborator', 7], ['Tehnologii', 2], ['Altele', 0],
          ],
          participation: { students: 1240, queueStudents: 312, questions: 1241, studentAnswers: 3877, comments: 12480, votes: 25003 },
        }),
      },
      loading: { course: staffCourse, stats: never },
      'load-error': { course: staffCourse, stats: serverError },
      forbidden: { course: () => course('assistant'), stats: () => json(403, { error: 'forbidden' }) },
      'not-found': { course: notFound, stats: notFound },
    },
  },
  'DS-p43-queue': {
    path: '/queue.html?course=1',
    states: {
      default: { queue: studentQueue(SESSION) },
      closed: { queue: noSession },
      open: { queue: studentQueue(SESSION, { status: null }) },
      'join-missing': { queue: studentQueue(SESSION, { status: null }), act: (page) => joinQueue(page, { send: false }) },
      'join-error': { queue: studentQueue(SESSION, { status: null }), join: 'abort', act: (page) => joinQueue(page) },
      'waiting-no-history': { queue: studentQueue(SESSION, { history: { short: { minutes: 5, basedOn: 0 }, long: { minutes: 15, basedOn: 0 } } }) },
      'waiting-capped': { queue: studentQueue(CAPPED) },
      'waiting-first': { queue: studentQueue(FIRST) },
      'leave-confirm': { queue: studentQueue(SESSION), act: (page) => page.click('#leave') },
      called: { queue: studentQueue(SESSION, { status: 'called' }) },
      'called-online': { queue: studentQueue(SESSION, { status: 'called', mode: 'online' }) },
      done: { queue: studentQueue(SESSION, { status: 'done' }) },
      'no-show': { queue: studentQueue(SESSION, { status: 'no_show' }) },
      reconnecting: { queue: studentQueue(SESSION), events: 'abort' },
      'staff-closed': { course: staffCourse, queue: noSession },
      'staff-closed-online': { course: staffCourse, queue: noSession, act: (page) => page.check('[name=mode][value=online]') },
      'staff-open-missing': { course: staffCourse, queue: noSession, act: (page) => page.click('#open-submit') },
      staff: { course: staffCourse, queue: staffQueue(SESSION) },
      'staff-called': { course: staffCourse, queue: staffQueue(SESSION, { calledMinutesAgo: 2 }) },
      'staff-no-show': { course: staffCourse, queue: staffQueue(SESSION, { calledMinutesAgo: 6 }) },
      'staff-empty': { course: staffCourse, queue: staffQueue(withStatus(SESSION, 2, 'done').map((e) => ({ ...e, status: 'done' }))) },
      'staff-error': { course: staffCourse, queue: staffQueue(SESSION), next: 'abort', act: (page) => page.click('#call-next') },
      'staff-close-confirm': { course: staffCourse, queue: staffQueue(SESSION), act: (page) => page.click('#close') },
      'staff-long': { course: staffCourse, queue: staffQueue(LONG) },
      loading: { queue: never },
      'load-error': { queue: serverError },
      'not-found': { course: notFound, queue: notFound },
    },
  },
  'DS-p43-question': {
    path: '/question.html?course=1&question=1',
    states: {
      default: { question: () => question(ANONYMOUS) },
      mine: MINE,
      edit: { ...MINE, source: () => source(ANSWER_BODIES[1]), act: (page) => editOwn(page, '#answer-2') },
      'edit-missing': { ...MINE, source: () => source(ANSWER_BODIES[1]), act: (page) => editOwn(page, '#answer-2', '') },
      'edit-error': { ...MINE, source: () => source(ANSWER_BODIES[1]), save: 'abort', act: (page) => editOwn(page, '#answer-2', ANSWER_BODIES[1]) },
      'edit-not-opened': { ...MINE, source: 'abort', act: (page) => page.click('#answer-2 button:has-text("Modifică")') },
      'edit-comment': { ...MINE, act: (page) => editOwn(page, '#comment-2') },
      'mine-public': { question: () => question(own('public')) },
      professor: { course: () => course('professor'), question: () => question(by('Ioana Radu', CLASSMATES)), answers: () => answers({}, {}, own('public')) },
      'not-validated': {
        course: () => course('professor'),
        question: () => question(ANONYMOUS),
        validation: 'abort',
        act: (page) => page.click('#student-answers button:has-text("Marchează")'),
      },
      voted: { question: () => question(ANONYMOUS), votes: () => voteCounts(4, true) },
      'not-voted': { question: () => question(ANONYMOUS), vote: 'abort', act: (page) => page.click('#vote') },
      following: { question: () => question(ANONYMOUS, { following: true }) },
      attachments: { question: () => question(ANONYMOUS, { attachments: ATTACHMENTS }) },
      'attachments-mine': { question: () => question(own(CLASSMATES), { attachments: ATTACHMENTS }) },
      'follow-error': { question: () => question(ANONYMOUS), follow: 'abort', act: (page) => page.click('#follow') },
      // Quoting (D-032): the quote never has the name, also when the viewer sees it.
      'quote-copied': { question: () => question(ANONYMOUS), act: (page) => page.click('#answer-2 button:has-text("Citează")') },
      'quote-professor': {
        course: () => course('professor'), question: () => question(by('Ioana Radu', CLASSMATES)),
        act: (page) => page.click('#answer-1 button:has-text("Citează")'),
      },
      'quote-comment': { question: () => question(ANONYMOUS), act: (page) => page.click('#comment-1 button:has-text("Citează")') },
      'quote-failed': { question: () => question(ANONYMOUS), clipboard: 'deny', act: (page) => page.click('#answer-2 button:has-text("Citează")') },
      'mine-one-vote': { question: () => question(own('public')), votes: () => voteCounts(1) },
      comment: { question: () => question(ANONYMOUS), act: (page) => writeComment(page, { level: null, send: false }) },
      'comment-missing': { question: () => question(ANONYMOUS), act: (page) => writeComment(page, { level: null }) },
      'comment-sending': { question: () => question(ANONYMOUS), sendComment: never, act: (page) => writeComment(page) },
      'comment-error': { question: () => question(ANONYMOUS), sendComment: 'abort', act: (page) => writeComment(page) },
      'comment-staff': { course: () => course('professor'), question: () => question(ANONYMOUS), act: (page) => writeComment(page, { level: null, send: false }) },
      merge: { ...MERGE, act: (page) => openMerge(page) },
      'merge-missing': { ...MERGE, act: (page) => openMerge(page, { send: true }) },
      'merge-error': { ...MERGE, merge: 'abort', act: (page) => openMerge(page, { choose: '1', send: true }) },
      'merge-none': { ...MERGE, questions: () => json(200, { questions: [] }), similar: undefined, act: (page) => page.click('#merge') },
      merged: { question: () => question(ANONYMOUS), votes: () => voteCounts(5), duplicates: () => duplicates(null, DUPLICATE, NO_ANSWERS) },
      'merged-professor': {
        course: () => course('professor'), question: () => question(by('Ioana Radu', CLASSMATES)), votes: () => voteCounts(5),
        duplicates: () => duplicates(null, { ...DUPLICATE, ...by('Vlad Stan', CLASSMATES) }, NO_ANSWERS),
      },
      duplicate: { question: () => question(ANONYMOUS), votes: () => voteCounts(3, true), duplicates: EARLIER },
      'duplicate-empty': { question: () => question(ANONYMOUS), answers: noAnswers, comments: noComments, votes: () => voteCounts(0), duplicates: EARLIER },
      'duplicate-professor': { course: () => course('professor'), question: () => question(by('Ioana Radu', CLASSMATES)), duplicates: EARLIER },
      'separate-error': {
        course: () => course('professor'), question: () => question(by('Ioana Radu', CLASSMATES)), duplicates: EARLIER, merge: 'abort',
        act: (page) => page.click('#separate'),
      },
      empty: { question: () => question(ANONYMOUS), answers: noAnswers, comments: noComments, votes: () => voteCounts(0) },
      'empty-staff': { course: () => course('assistant'), question: () => question(ANONYMOUS), answers: noAnswers },
      missing: { question: () => question(ANONYMOUS), answers: noAnswers, act: (page) => page.click('#submit') },
      sending: { question: () => question(ANONYMOUS), send: never, act: submitAnswer },
      error: { question: () => question(ANONYMOUS), send: 'abort', act: submitAnswer },
      long: {
        course: () => course('student', LONG_COURSE),
        question: () => question(by(LONG_NAME), { title: LONG_TITLE, body: LONG_BODY }),
        answers: () => answers({ ...by(LONG_NAME), body: LONG_BODY }, { validated: true }, { ...by(LONG_NAME), body: LONG_BODY }),
        comments: () => comments({ ...by(LONG_NAME, CLASSMATES), body: `Rândul 1\nRândul 2 ${'foarte_lung_'.repeat(12)}` }, own('public')),
      },
      loading: { question: never },
      'load-error': { question: serverError },
      'not-found': { question: notFound },
    },
  },
};

async function stub(page, path, answer, method) {
  if (!answer) return;
  await page.route(`**${path}`, async (route) => {
    if (method && route.request().method() !== method) return route.fallback();
    const result = answer === 'abort' ? 'abort' : await answer(new URL(route.request().url()).pathname);
    if (result === 'abort') return route.abort('connectionrefused');
    return route.fulfill(result);
  });
}

async function shoot(browser, baseUrl, id, screen, state, theme, width, file) {
  const page = await browser.newPage({
    viewport: { width, height: HEIGHT }, colorScheme: theme, reducedMotion: 'reduce', timezoneId: 'Europe/Bucharest',
    permissions: ['clipboard-read', 'clipboard-write'],
  });
  await page.clock.setFixedTime(NOW);
  const s = screen.states[state];
  // A browser that does not let the page copy.
  if (s.clipboard === 'deny') await page.addInitScript({ content: "navigator.clipboard.writeText = () => Promise.reject(new Error('denied'));" });
  await stub(page, '/api/auth/login', s.login);
  await stub(page, '/api/me', s.me);
  await stub(page, '/api/me/notifications', s.settings ?? (() => settings()), 'GET');
  await stub(page, '/api/me/notifications', s.saveSettings, 'PUT');
  await stub(page, '/api/auth/logout', s.logout);
  await stub(page, '/api/register', s.register);
  await stub(page, '/api/courses', s.courses ?? (() => courses(PILOT)));
  await stub(page, '/api/courses/1', s.course ?? (() => course()));
  await stub(page, '/api/courses/1/questions', s.questions);
  if (s.list) {
    await page.route((url) => url.pathname === '/api/courses/1/questions' && url.search !== '', async (route) => (
      s.list === 'abort' ? route.abort('connectionrefused') : route.fulfill(await s.list())
    ));
  }
  await stub(page, '/api/courses/1/questions/similar', s.similar ?? (() => json(200, { questions: [] })));
  await stub(page, '/api/courses/1/answer-counts', answerCounts);
  await stub(page, '/api/courses/1/announcements', s.announcements ?? announcements([]));
  await stub(page, '/api/courses/1/announcements', s.postAnnouncement, 'POST');
  await stub(page, '/api/courses/1/announcements/*/source', s.announcementSource);
  await stub(page, '/api/courses/1/queue', s.queue);
  await stub(page, '/api/courses/1/unanswered', s.unanswered);
  await stub(page, '/api/courses/1/stats', s.stats);
  await stub(page, '/api/courses/1/queue/events', s.events ?? never); // open, and quiet
  await stub(page, '/api/courses/1/sessions/*/entries', s.join);
  await stub(page, '/api/courses/1/sessions/*/next', s.next);
  await stub(page, '/api/courses/1/vote-counts', s.votes ?? (() => voteCounts()));
  await stub(page, '/api/courses/1/questions/1', s.question);
  await stub(page, '/api/courses/1/questions/1', s.save, 'PUT');
  await stub(page, '/api/courses/1/questions/1/source', s.source);
  await stub(page, '/api/courses/1/questions/1/answers/*', s.save, 'PUT');
  await stub(page, '/api/courses/1/questions/1/answers/*/source', s.source);
  await stub(page, '/api/courses/1/questions/1/vote', s.vote);
  await stub(page, '/api/courses/1/questions/1/follow', s.follow);
  await stub(page, '/api/courses/1/questions/1/attachments', s.upload?.(), 'POST');
  await stub(page, '/api/courses/1/questions/1/attachments/*', s.picture ?? picture, 'GET');
  await stub(page, '/api/courses/1/questions/1/duplicates', s.duplicates ?? (() => duplicates(null)));
  await stub(page, '/api/courses/1/questions/*/merge', s.merge);
  await stub(page, '/api/courses/1/questions/1/comments', s.comments ?? (() => comments()));
  await stub(page, '/api/courses/1/questions/1/answers/*/comments', s.sendComment);
  await stub(page, '/api/courses/1/questions/1/answers', s.answers ?? (() => answers()));
  await stub(page, '/api/courses/1/questions/1/answers', s.send, 'POST');
  await stub(page, '/api/courses/1/questions/1/answers/*/validation', s.validation);
  await page.goto(baseUrl + screen.path + (s.query ?? ''));
  if (s.act) await s.act(page);
  await page.waitForTimeout(150); // let the stubbed answer render
  await page.screenshot({ path: file, fullPage: true });
  await page.close();
  console.log(`${file}`);
}

async function main() {
  const i = process.argv.indexOf('--all-states');
  const allStatesDir = i >= 0 ? process.argv[i + 1] : null;
  if (i >= 0 && !allStatesDir) throw new Error('usage: npm run screenshot -- --all-states <dir>');

  const { app, close } = createApp(loadConfig(process.env));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();
  try {
    const outDir = allStatesDir ?? SCREENS_DIR;
    await mkdir(outDir, { recursive: true });
    for (const [id, screen] of Object.entries(SCREENS)) {
      const states = allStatesDir ? Object.keys(screen.states) : ['default'];
      for (const state of states) {
        for (const theme of THEMES) {
          for (const width of WIDTHS) {
            // Default state: <DS-id>.<theme>.png at 1440px, <DS-id>.<theme>.360.png at 360px.
            const file = allStatesDir
              ? `${outDir}/${id}.${state}.${theme}.${width}.png`
              : `${outDir}/${id}.${theme}${width === 360 ? '.360' : ''}.png`;
            await shoot(browser, baseUrl, id, screen, state, theme, width, file);
          }
        }
      }
    }
  } finally {
    await browser.close();
    server.closeAllConnections();
    server.close();
    await close();
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
