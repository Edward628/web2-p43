// Fills the parts of the mock DS-p43-queue that depend on the order of the queue
// (between <!-- generated:NAME --> and <!-- /generated:NAME -->) by running
// orderQueue (D-021) on the mock's entries, so the mock cannot contradict the
// rule. test/queue-mock.test.js fails when the mock is out of date.
//
//   node scripts/queue-mock.js     rewrites docs/design/mocks/DS-p43-queue.html
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { RULE, orderQueue } from '../src/queue-rule.js';

const MOCK = new URL('../docs/design/mocks/DS-p43-queue.html', import.meta.url);
const FOLDERS = { 1: 'Teme și laborator', 2: 'Proiect', 3: 'Examen' };
const PRIORITY_FOLDER = 3;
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
const ME = 3; // the student whose page the student states show

const entry = ([id, name, kind, folderId, at, subject], status = 'waiting') => {
  const [h, m] = at.split(':').map(Number);
  return { id, name, kind, folderId, subject, at, status, joinedAt: new Date(Date.UTC(2027, 0, 6, h, m)) };
};
const people = (statuses, ids = [1, 2, 3, 4, 5]) => PEOPLE.filter(([id]) => ids.includes(id)).map((p) => entry(p, statuses[p[0]]));

// Elena has been seen; the others wait.
const SESSION = people({ 1: 'done' });
// Later: Vlad and Ioana have been seen, and Radu's short question passed the long ones.
const CAPPED = people({ 1: 'done', 2: 'done', 4: 'done' }, [1, 2, 3, 4, 5, 6]);
// Later still: Andrei is next.
const FIRST = people({ 1: 'done', 2: 'done', 4: 'done' });
// Many waiting, with long text.
const LONG = [
  entry([1, 'Vlad Stan', 'long', 3, '9:05', 'Vreau să discutăm subiectele de la examenul din anul trecut']),
  ...Array.from({ length: 10 }, (_, i) => entry([i + 3, `Student ${i + 3}`, 'long', 2, `9:${10 + i}`, 'O întrebare despre proiect'])),
  entry([20, 'Alexandra-Maria Constantinescu-Popovici Wolfeschlegelsteinhausenbergerdorff', 'short', 1, '10:12',
    'De ce primesc „ECONNREFUSED 127.0.0.1:5432 dupa_docker_compose_up_fara_wait_pe_un_calculator_lent” când rulez testele de integrare?']),
];

const order = (entries) => orderQueue(entries, { priorityFolderId: PRIORITY_FOLDER }).map((place) => ({
  ...place, ...entries.find((e) => e.id === place.id),
}));

// Romanian counts: un student, 2 studenți, 20 de studenți (o întrebare: article 'o').
const count = (n, one, many, article = 'un') => (n === 1 ? `${article} ${one}` : `${n}${n % 100 >= 20 || n % 100 === 0 ? ' de' : ''} ${many}`);
const minutes = (n) => `${n}${n % 100 >= 20 ? ' de' : ''} minute`;
const capital = (text) => text[0].toUpperCase() + text.slice(1);

// Why a waiting student is where they are, for staff.
function staffWhy({ at, priority, passedBy }) {
  if (priority === 'short') return `A intrat la ${at} · întrebare scurtă: trece înaintea celor lungi`;
  if (priority === 'folder') return `A intrat la ${at} · subiect prioritar (${FOLDERS[PRIORITY_FOLDER]}): trece înaintea celor lungi`;
  if (passedBy === 0) return `A intrat la ${at} · nicio întrebare nu a trecut înainte`;
  if (passedBy < RULE.maxPasses) return `A intrat la ${at} · ${count(passedBy, 'întrebare a', 'întrebări au', 'o')} trecut înainte (cel mult ${RULE.maxPasses})`;
  return `A intrat la ${at} · ${passedBy} întrebări au trecut înainte: nu mai trece nimeni`;
}

// The same, for the student.
function studentWhy({ at, kind, folderId, subject, priority, passedBy }) {
  const lines = [`Ai intrat la ${at}, cu o întrebare ${kind === 'short' ? 'scurtă' : 'lungă'}: „${subject}” (${FOLDERS[folderId]}).`];
  if (priority) {
    lines.push(`${priority === 'short' ? 'Întrebarea ta e scurtă' : 'Întrebarea ta e din subiectul prioritar'}: trece înaintea celor lungi, dar nu și înaintea altor întrebări scurte sau din subiectul prioritar.`);
  } else if (passedBy === 0) {
    lines.push('Nicio întrebare nu a trecut înaintea ta.');
  } else {
    const left = RULE.maxPasses - passedBy;
    lines.push(`${passedBy === 1 ? 'O întrebare (scurtă sau din subiectul prioritar) a' : `${passedBy} întrebări (scurte sau din subiectul prioritar) au`} trecut înaintea ta. ${
      left === 0 ? 'De acum nu mai trece nimeni înaintea ta.' : `Mai ${left === 1 ? 'poate trece cel mult una' : `pot trece cel mult ${left}`}.`}`);
  }
  lines.push('Timpul estimat vine din durata consultațiilor de până acum.');
  return lines;
}

const row = (e) => `<li><span class="number">${e.position}</span><div><p class="byline"><b>${e.name}</b><span class="badge">${e.kind === 'short' ? 'scurtă' : 'lungă'}</span><span>${FOLDERS[e.folderId]}</span></p><p>${e.subject}</p><p class="muted">${staffWhy(e)}</p><div class="actions"><button class="button-secondary" type="button">${e.kind === 'short' ? 'Schimbă în lungă' : 'Schimbă în scurtă'}</button></div></div></li>`;

const waitingText = (n) => `${capital(count(n, 'student așteaptă', 'studenți așteaptă'))}.`;
const facts = (states, entries) => `<div class="session-facts" data-in="${states}"><p>Sesiune deschisă din 9:00 · fizic, Sala BM 204</p><p class="muted">${waitingText(order(entries).length)}</p></div>`;

function place(states, entries) {
  const line = order(entries);
  const me = line.find((e) => e.id === ME);
  const ahead = line.slice(0, me.position - 1);
  const wait = ahead.reduce((sum, e) => sum + MINUTES[e.kind], 0);
  const status = me.position === 1
    ? '<p><strong>Urmezi tu.</strong> Pregătește-te: profesorul te cheamă când termină consultația de acum.</p>'
    : `<p>${capital(count(ahead.length, 'student e', 'studenți sunt'))} înaintea ta · timp estimat: în jur de ${minutes(wait)}</p>`;
  return `<div data-in="${states}"><div class="queue-place" role="status"><p class="muted">Locul tău în coadă</p><p class="number">${me.position}</p>${status}</div>
          <ul class="why">${studentWhy(me).map((text) => `<li>${text}</li>`).join('')}</ul></div>`;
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
