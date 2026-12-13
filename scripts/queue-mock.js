// Fills the parts of the mock DS-p43-queue that depend on the order of the queue
// (between <!-- generated:NAME --> and <!-- /generated:NAME -->) by running
// orderQueue (D-021) on the mock's entries, so the mock cannot contradict the
// rule. test/queue-mock.test.js fails when the mock is out of date.
//
//   node scripts/queue-mock.js     rewrites docs/design/mocks/DS-p43-queue.html
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { RULE, orderQueue } from '../src/queue-rule.js';
import { aheadText, staffWhy, studentWhy, waitingText } from '../public/js/queue-text.js';

const MOCK = new URL('../docs/design/mocks/DS-p43-queue.html', import.meta.url);
const FOLDERS = { 1: 'Teme și laborator', 2: 'Proiect', 3: 'Examen' };
export const PRIORITY_FOLDER = 3;
// The start estimate of the plan (Q-003); Q3 replaces it with real durations.
const MINUTES = { short: 5, long: 15 };

// [id, name, kind, folder, joined at (h:mm), subject]
const PEOPLE = [
  [1, 'Elena Dobre', 'short', 1, '10:02', 'Pot preda tema 3 o zi mai târziu?'],
  [2, 'Vlad Stan', 'long', 3, '10:05', 'Vreau să discutăm subiectele de la examenul din anul trecut'],
  [3, 'Andrei Pop', 'long', 2, '10:09', 'Nu pornește baza de date în Docker și nu știu de ce'],
  [4, 'Ioana Radu', 'short', 1, '10:12', 'Unde găsesc enunțul de la laboratorul 6?'],
  [5, 'Mara Ilie', 'long', 1, '10:15', 'Am o eroare la testele de integrare'],
  [6, 'Radu Matei', 'short', 2, '10:20', 'Trebuie să pun și diagrama în README?'],
];
export const ME = 3; // the student whose page the student states show

const entry = ([id, name, kind, folderId, at, subject], status = 'waiting') => {
  const [h, m] = at.split(':').map(Number);
  // at is Bucharest time, UTC+2 in January (the screenshots run in Europe/Bucharest).
  return { id, name, kind, folderId, subject, at, status, joinedAt: new Date(Date.UTC(2027, 0, 6, h - 2, m)) };
};
export const people = (statuses, ids = [1, 2, 3, 4, 5]) => PEOPLE.filter(([id]) => ids.includes(id)).map((p) => entry(p, statuses[p[0]]));

// Elena has been seen; the others wait.
export const SESSION = people({ 1: 'done' });
// Later: Vlad and Ioana have been seen, and Radu's short question passed the long ones.
export const CAPPED = people({ 1: 'done', 2: 'done', 4: 'done' }, [1, 2, 3, 4, 5, 6]);
// Later still: Andrei is next.
export const FIRST = people({ 1: 'done', 2: 'done', 4: 'done' });
// Many waiting, with long text.
export const LONG = [
  entry([1, 'Vlad Stan', 'long', 3, '9:05', 'Vreau să discutăm subiectele de la examenul din anul trecut']),
  ...Array.from({ length: 10 }, (_, i) => entry([i + 3, `Student ${i + 3}`, 'long', 2, `9:${10 + i}`, 'O întrebare despre proiect'])),
  entry([20, 'Alexandra-Maria Constantinescu-Popovici Wolfeschlegelsteinhausenbergerdorff', 'short', 1, '10:12',
    'De ce primesc „ECONNREFUSED 127.0.0.1:5432 dupa_docker_compose_up_fara_wait_pe_un_calculator_lent” când rulez testele de integrare?']),
];

const order = (entries) => orderQueue(entries, { priorityFolderId: PRIORITY_FOLDER }).map((place) => ({
  ...place, ...entries.find((e) => e.id === place.id),
}));

const minutes = (n) => `${n}${n % 100 >= 20 ? ' de' : ''} minute`;
const RULE_TEXT = { maxPasses: RULE.maxPasses, folderName: FOLDERS[PRIORITY_FOLDER] };
// The page says the same (public/js/queue-text.js); the estimate is the mock's
// own until Q3 learns it from real durations.
const ESTIMATE_NOTE = 'Timpul estimat vine din durata consultațiilor de până acum.';

const row = (e) => `<li><span class="number">${e.position}</span><div><p class="byline"><b>${e.name}</b><span class="badge">${e.kind === 'short' ? 'scurtă' : 'lungă'}</span><span>${FOLDERS[e.folderId]}</span></p><p>${e.subject}</p><p class="muted">${staffWhy(e, RULE_TEXT)}</p><div class="actions"><button class="button-secondary" type="button">${e.kind === 'short' ? 'Schimbă în lungă' : 'Schimbă în scurtă'}</button></div></div></li>`;

const facts = (states, entries) => `<div class="session-facts" data-in="${states}"><p>Sesiune deschisă din 9:00 · fizic, Sala BM 204</p><p class="muted">${waitingText(order(entries).length)}</p></div>`;

function place(states, entries) {
  const line = order(entries);
  const me = line.find((e) => e.id === ME);
  const ahead = line.slice(0, me.position - 1);
  const wait = ahead.reduce((sum, e) => sum + MINUTES[e.kind], 0);
  const status = me.position === 1
    ? '<p><strong>Urmezi tu.</strong> Pregătește-te: profesorul te cheamă când termină consultația de acum.</p>'
    : `<p>${aheadText(ahead.length)} · timp estimat: în jur de ${minutes(wait)}</p>`;
  return `<div data-in="${states}"><div class="queue-place" role="status"><p class="muted">Locul tău în coadă</p><p class="number">${me.position}</p>${status}</div>
          <ul class="why">${[...studentWhy({ ...me, folderName: FOLDERS[me.folderId] }, RULE_TEXT), ESTIMATE_NOTE].map((text) => `<li>${text}</li>`).join('')}</ul></div>`;
}

const DEFAULT_STUDENT = 'open join-missing join-error waiting leave-confirm done no-show reconnecting';
const STAFF = 'staff staff-called staff-no-show staff-error staff-close-confirm';
const PARTS = {
  'student-facts': () => [facts(DEFAULT_STUDENT, SESSION), facts('waiting-capped', CAPPED), facts('waiting-first', FIRST)].join('\n      '),
  'student-place': () => [place('waiting leave-confirm reconnecting', SESSION), place('waiting-capped', CAPPED), place('waiting-first', FIRST)].join('\n        '),
  'staff-count': () => `<p class="muted" data-in="${STAFF}">${waitingText(order(SESSION).length)}</p><p class="muted" data-in="staff-long">${waitingText(order(LONG).length)}</p>`,
  'staff-rows': () => order(SESSION).map(row).join(''),
  'staff-rows-long': () => order(LONG).map(row).join(''),
};

export function renderMock(html) {
  let out = html;
  for (const [name, render] of Object.entries(PARTS)) {
    const start = `<!-- generated:${name} -->`;
    const end = `<!-- /generated:${name} -->`;
    const [before, rest] = out.split(start);
    if (rest === undefined || !rest.includes(end)) throw new Error(`the mock has no ${start} … ${end}`);
    out = `${before}${start}${render()}${end}${rest.slice(rest.indexOf(end) + end.length)}`;
  }
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await writeFile(MOCK, renderMock(await readFile(MOCK, 'utf8')));
  console.log('docs/design/mocks/DS-p43-queue.html updated');
}
