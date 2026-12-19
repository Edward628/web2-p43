// The parts of the page scripts that can run without a browser: dates and the
// markdown tree turned into elements. test/pages.test.js checks the pages.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const at = (text) => new Date(text); // no zone: local time, as the browser shows it

test('formatWhen: minutes for the last hour, then the day and the time', async () => {
  const { formatWhen } = await import('../public/js/format.js');
  const now = at('2026-12-12T15:30:00');
  const cases = {
    '2026-12-12T15:29:40': 'acum',
    '2026-12-12T15:31:00': 'acum', // a server clock slightly ahead
    '2026-12-12T15:29:00': 'acum 1 minut',
    '2026-12-12T15:11:00': 'acum 19 minute',
    '2026-12-12T15:10:00': 'acum 20 de minute',
    '2026-12-12T14:31:00': 'acum 59 de minute',
    '2026-12-12T14:30:00': 'azi, 14:30',
    '2026-12-12T00:05:00': 'azi, 00:05',
    '2026-12-11T18:42:00': 'ieri, 18:42',
    '2026-12-09T11:05:00': '9 dec., 11:05',
    '2026-05-03T09:00:00': '3 mai, 09:00',
    '2025-12-12T15:30:00': '12 dec. 2025, 15:30',
  };
  for (const [date, expected] of Object.entries(cases)) {
    assert.equal(formatWhen(at(date).toISOString(), now), expected, date);
  }
  assert.equal(formatWhen(at('2026-12-31T23:50:00').toISOString(), at('2027-01-01T08:00:00')), 'ieri, 23:50');
  assert.equal(formatWhen(at('2026-12-11T23:50:00').toISOString(), at('2026-12-12T00:10:00')), 'acum 20 de minute');
});

test('formatCount: Romanian counts, with "de" from 20 on', async () => {
  const { formatCount, formatDay } = await import('../public/js/format.js');
  const counts = {
    0: '0 voturi', 1: '1 vot', 2: '2 voturi', 19: '19 voturi', 20: '20 de voturi', 100: '100 de voturi',
    101: '101 voturi', 119: '119 voturi', 120: '120 de voturi', 12480: '12.480 de voturi', 1000001: '1.000.001 voturi',
  };
  for (const [n, expected] of Object.entries(counts)) assert.equal(formatCount(Number(n), 'vot', 'voturi'), expected);
  const day = new Date(2026, 11, 9, 11, 5);
  assert.equal(formatDay(day, new Date(2026, 11, 12)), '9 dec.');
  assert.equal(formatDay(day, new Date(2027, 0, 2)), '9 dec. 2026');
  const want = (n) => formatCount(n, 'persoană vrea să știe', 'persoane vor să știe');
  assert.deepEqual([1, 3, 20].map(want), ['1 persoană vrea să știe', '3 persoane vor să știe', '20 de persoane vor să știe']);
});

test('bodyError: empty and too long texts are stopped before sending, with the same limit as the server', async () => {
  const { bodyError } = await import('../public/js/compose.js');
  assert.equal(bodyError(' \n ', 'Scrie ceva.'), 'Scrie ceva.');
  assert.equal(bodyError('ă'.repeat(10_000), 'Scrie ceva.'), null);
  assert.equal(bodyError('a'.repeat(12_480), 'Scrie ceva.'), 'Textul are 12.480 de caractere. Limita este 10.000.');
});

// Just enough of a document to see what the builder makes.
class FakeElement {
  constructor(tag) { this.tag = tag; this.childNodes = []; }
  append(...nodes) { this.childNodes.push(...nodes); }
}
const show = (node) => {
  if (typeof node === 'string') return node;
  const { tag, childNodes, ...props } = node;
  return [tag, ...(Object.keys(props).length ? [props] : []), ...childNodes.map(show)];
};

async function build(t, tree) {
  globalThis.document = { createElement: (tag) => new FakeElement(tag) };
  t.after(() => { delete globalThis.document; });
  const { buildMarkdown } = await import('../public/js/markdown.js');
  return buildMarkdown(tree).map(show);
}

test('buildMarkdown: every node the server sends becomes its element, text stays text', async (t) => {
  const text = (value) => ({ type: 'text', value });
  const par = (...children) => ({ type: 'paragraph', children });
  assert.deepEqual(await build(t, [
    { type: 'heading', depth: 1, children: [text('T')] },
    { type: 'heading', depth: 6, children: [text('t')] },
    par(text('<b>'), { type: 'emphasis', children: [text('e')] }, { type: 'strong', children: [text('s')] }, { type: 'break' },
      { type: 'inlineCode', value: '<i>' }, { type: 'link', url: 'https://example.test/', children: [text('l')] }),
    { type: 'blockquote', children: [par(text('q'))] },
    { type: 'list', ordered: false, start: null, children: [{ type: 'listItem', children: [par(text('a'))] }] },
    { type: 'list', ordered: true, start: 3, children: [{ type: 'listItem', children: [par(text('b'))] }] },
    { type: 'code', value: '<script>' },
    { type: 'thematicBreak' },
  ]), [
    ['h3', 'T'],
    ['h6', 't'],
    ['p', '<b>', ['em', 'e'], ['strong', 's'], ['br'], ['code', '<i>'], ['a', { href: 'https://example.test/' }, 'l']],
    ['blockquote', ['p', 'q']],
    ['ul', ['li', ['p', 'a']]],
    ['ol', { start: 3 }, ['li', ['p', 'b']]],
    ['pre', { tabIndex: 0 }, ['code', '<script>']],
    ['hr'],
  ]);
});

test('buildMarkdown never makes an element for a type it does not know', async (t) => {
  assert.deepEqual(await build(t, [{ type: 'script', value: 'x' }, { type: 'constructor', children: [] }]), []);
});

test('author and level are shown in Romanian', async () => {
  const { describeAuthor } = await import('../public/js/format.js');
  const post = (mine, displayName, anonymity) => ({ mine, author: displayName && { displayName }, anonymity });
  // name: who; level: the label next to it, null when there is nothing to say
  assert.deepEqual(describeAuthor(post(false, null, null)), { name: 'Anonim', level: null, hidden: true });
  assert.deepEqual(describeAuthor(post(false, 'Ana', 'public')), { name: 'Ana', level: null, hidden: false });
  assert.deepEqual(describeAuthor(post(false, 'Ana', 'anonymous_to_classmates')), { name: 'Ana', level: 'Anonim pentru colegi', hidden: false });
  assert.deepEqual(describeAuthor(post(true, null, 'public')), { name: 'Tu', level: 'Public', hidden: false });
  assert.deepEqual(describeAuthor(post(true, null, 'anonymous_to_professor')), { name: 'Tu', level: 'Anonim și pentru profesor', hidden: false });
});

test('formatTime: the hour without a leading zero, the minutes with one', async () => {
  const { formatTime } = await import('../public/js/format.js');
  assert.equal(formatTime(at('2027-01-06T09:05:00')), '9:05');
  assert.equal(formatTime(at('2027-01-06T10:30:00')), '10:30');
  assert.equal(formatTime(at('2027-01-06T00:00:00')), '0:00');
});

test('the queue explains each place in Romanian, from what orderQueue gives', async () => {
  const text = await import('../public/js/queue-text.js');
  const rule = { maxPasses: 2, folderName: 'Examen' };
  assert.equal(text.waitingText(0), 'Nu așteaptă nimeni.');
  assert.equal(text.waitingText(1), 'Un student așteaptă.');
  assert.equal(text.waitingText(4), '4 studenți așteaptă.');
  assert.equal(text.waitingText(20), '20 de studenți așteaptă.');
  assert.equal(text.aheadText(1), 'Un student e înaintea ta');
  assert.equal(text.aheadText(2), '2 studenți sunt înaintea ta');

  const staff = (place) => text.staffWhy({ at: '10:05', ...place }, rule);
  assert.equal(staff({ priority: 'short', passedBy: 0 }), 'A intrat la 10:05 · întrebare scurtă: trece înaintea celor lungi');
  assert.equal(staff({ priority: 'folder', passedBy: 0 }), 'A intrat la 10:05 · subiect prioritar (Examen): trece înaintea celor lungi');
  assert.equal(staff({ priority: null, passedBy: 0 }), 'A intrat la 10:05 · nicio întrebare nu a trecut înainte');
  assert.equal(staff({ priority: null, passedBy: 1 }), 'A intrat la 10:05 · o întrebare a trecut înainte (cel mult 2)');
  assert.equal(staff({ priority: null, passedBy: 2 }), 'A intrat la 10:05 · 2 întrebări au trecut înainte: nu mai trece nimeni');

  const mine = { at: '10:09', kind: 'long', subject: 'Docker', folderName: 'Proiect' };
  assert.deepEqual(text.studentWhy({ ...mine, priority: null, passedBy: 1 }, rule), [
    'Ai intrat la 10:09, cu o întrebare lungă: „Docker” (Proiect).',
    'O întrebare (scurtă sau din subiectul prioritar) a trecut înaintea ta. Mai poate trece cel mult una.',
  ]);
  assert.equal(text.studentWhy({ ...mine, priority: null, passedBy: 2 }, rule)[1],
    '2 întrebări (scurte sau din subiectul prioritar) au trecut înaintea ta. De acum nu mai trece nimeni înaintea ta.');
  assert.equal(text.studentWhy({ ...mine, priority: null, passedBy: 0 }, rule)[1], 'Nicio întrebare nu a trecut înaintea ta.');
  assert.equal(text.studentWhy({ ...mine, priority: null, passedBy: 1 }, { ...rule, maxPasses: 3 })[1],
    'O întrebare (scurtă sau din subiectul prioritar) a trecut înaintea ta. Mai pot trece cel mult 2.');
  assert.match(text.studentWhy({ ...mine, kind: 'short', priority: 'short', passedBy: 0 }, rule)[1], /^Întrebarea ta e scurtă: trece înaintea celor lungi/);

  assert.equal(text.ruleNote('Examen', 2), 'Cine vine primul intră primul, dar întrebările scurte și cele din subiectul prioritar (Examen) pot trece înaintea celor lungi. Înaintea fiecăruia pot trece cel mult 2 întrebări.');
  assert.equal(text.ruleNote(null, 2), 'Cine vine primul intră primul, dar întrebările scurte pot trece înaintea celor lungi. Înaintea fiecăruia pot trece cel mult 2 întrebări.');
});

test('the estimated wait, and where it comes from', async () => {
  const text = await import('../public/js/queue-text.js');
  assert.equal(text.waitText(1), 'timp estimat: în jur de un minut');
  assert.equal(text.waitText(20), 'timp estimat: în jur de 20 de minute');
  assert.equal(text.waitText(0), 'timp estimat: în jur de un minut'); // someone is ahead: never "0 minute"
  assert.equal(text.estimateNote(3), 'Timpul estimat vine din durata consultațiilor de până acum.');
  assert.equal(text.estimateNote(0, { short: 5, long: 15 }),
    'Nu avem încă durate reale pentru întrebările dinaintea ta, așa că timpul estimat pornește de la 5 minute pentru o întrebare scurtă și 15 minute pentru una lungă.');
});

test('course-text: the line above the results and the empty states (D-025)', async () => {
  const { foundLine, emptyText } = await import('../public/js/course-text.js');
  assert.deepEqual(foundLine(3, { search: 'docker', state: null }), ['3 întrebări', ' pentru „docker”, cele mai potrivite primele']);
  assert.deepEqual(foundLine(1, { search: 'docker', state: 'unanswered' }), ['1 întrebare', ' pentru „docker”']);
  assert.deepEqual(foundLine(20, { search: null, state: 'unanswered' }), ['20 de întrebări', ' fără răspuns de la profesor sau asistenți']);
  assert.deepEqual(foundLine(2, { search: null, state: 'validated' }), ['2 întrebări', ' cu răspuns validat']);
  assert.equal(foundLine(2, { search: null, state: null }), null);
  assert.equal(emptyText({ search: 'xyz', state: 'validated' }, 'Examen')[0], 'Nicio întrebare pentru „xyz”.');
  assert.equal(emptyText({ search: null, state: 'unanswered' }, 'Examen')[0], 'Nicio întrebare fără răspuns de la profesor sau asistenți în Examen.');
  assert.equal(emptyText({ search: null, state: 'validated' }, null)[0], 'Nicio întrebare cu răspuns validat.');
  assert.deepEqual(emptyText({ search: null, state: null }, 'Logistică'), ['Nicio întrebare în Logistică.', 'Alege alt folder sau pune tu prima întrebare.']);
  const texts = JSON.stringify([foundLine(2, { state: 'unanswered' }), emptyText({ state: 'unanswered' }, null)]);
  assert.ok(!/staff/i.test(texts), 'no "staff" in text for students');
});

test('course-text: the latest 3 announcements, then the button for the rest (D-031)', async () => {
  const { SHOWN_ANNOUNCEMENTS, allAnnouncementsLabel } = await import('../public/js/course-text.js');
  assert.equal(SHOWN_ANNOUNCEMENTS, 3);
  assert.equal(allAnnouncementsLabel(5, false), 'Vezi toate anunțurile (5)');
  assert.equal(allAnnouncementsLabel(5, true), 'Arată doar ultimele 3');
});

test('course-text: the line when only some of the words matched (D-025)', async () => {
  const { foundLine } = await import('../public/js/course-text.js');
  assert.deepEqual(foundLine(2, { search: 'cum pornesc baza de date', state: null }, 'some'), ['Niciun rezultat cu toate cuvintele;', ' acestea conțin o parte din ele.']);
  assert.deepEqual(foundLine(2, { search: 'docker', state: null }, 'all'), ['2 întrebări', ' pentru „docker”, cele mai potrivite primele']);
});

test('unanswered-text: the time left or past the SLA, the answers and the summary (D-024)', async () => {
  const { dueText, answersText, summaryText } = await import('../public/js/unanswered-text.js');
  const cases = [
    [40, 'mai are 40 de minute'], [1, 'mai are 1 minut'], [0.2, 'mai are 1 minut'], [59, 'mai are 59 de minute'],
    [60, 'mai are 1 oră'], [20 * 60 + 30, 'mai are 20 de ore'], [47 * 60 + 59, 'mai are 47 de ore'],
    [-1, 'peste termen de 1 minut'], [-90, 'peste termen de 1 oră'], [-18 * 60, 'peste termen de 18 ore'],
    [-47 * 60, 'peste termen de 47 de ore'], [-48 * 60, 'peste termen de 2 zile'], [-3 * 24 * 60 - 5, 'peste termen de 3 zile'],
    [-11 * 24 * 60, 'peste termen de 11 zile'],
  ];
  for (const [minutes, text] of cases) assert.equal(dueText(minutes, minutes <= 0), text, String(minutes));
  assert.equal(dueText(0, true), 'peste termen de 1 minut');
  assert.deepEqual([0, 1, 14, 20].map(answersText), ['niciun răspuns', '1 răspuns de la colegi', '14 răspunsuri de la colegi', '20 de răspunsuri de la colegi']);
  assert.deepEqual(summaryText(4, 2), { count: '4', rest: ' fără răspuns', late: '2 peste termen', anyLate: true });
  assert.deepEqual(summaryText(1, 0), { count: '1', rest: ' fără răspuns', late: 'niciuna peste termen', anyLate: false });
  const all = JSON.stringify([cases.map(([m]) => dueText(m, m <= 0)), summaryText(4, 2)]);
  assert.ok(!/staff/i.test(all));
});

test('stats-text: the average answer time, the line under it, and when the folders are empty (D-026)', async () => {
  const { durationText, answeredLine, noQuestions, formatNumber } = await import('../public/js/stats-text.js');
  const cases = [
    [null, 'Încă nu se poate calcula'], [0, 'sub un minut'], [1, '1 minut'], [40, '40 de minute'], [59, '59 de minute'],
    [60, '1 oră'], [61, '1 oră și 1 minut'], [18 * 60 + 40, '18 ore și 40 de minute'], [47 * 60 + 59, '47 de ore și 59 de minute'],
    [48 * 60, '2 zile'], [3 * 24 * 60 + 5 * 60 + 59, '3 zile și 5 ore'], [25 * 24 * 60 + 60, '25 de zile și 1 oră'],
  ];
  for (const [minutes, text] of cases) assert.equal(durationText(minutes), text, String(minutes));
  assert.equal(answeredLine({ answered: 23, waiting: 4 }), 'Media pe 23 de întrebări cu răspuns; 4 încă fără răspuns.');
  assert.equal(answeredLine({ answered: 1, waiting: 0 }), 'Media pe 1 întrebare cu răspuns; niciuna fără răspuns.');
  assert.equal(answeredLine({ answered: 1204, waiting: 37 }), 'Media pe 1.204 întrebări cu răspuns; 37 încă fără răspuns.');
  assert.equal(answeredLine({ answered: 0, waiting: 3 }), 'Nicio întrebare cu răspuns; 3 așteaptă.');
  assert.equal(answeredLine({ answered: 0, waiting: 1 }), 'Nicio întrebare cu răspuns; 1 așteaptă.');
  assert.equal(answeredLine({ answered: 0, waiting: 0 }), 'Nicio întrebare încă.');
  assert.equal(noQuestions([]), true);
  assert.equal(noQuestions([{ questions: 0 }, { questions: 0 }]), true);
  assert.equal(noQuestions([{ questions: 0 }, { questions: 2 }]), false);
  assert.deepEqual([0, 9, 1240, 25003, 12480].map(formatNumber), ['0', '9', '1.240', '25.003', '12.480']);
  const all = JSON.stringify([cases.map(([m]) => durationText(m)), answeredLine({ answered: 2, waiting: 2 })]);
  assert.ok(!/staff/i.test(all));
});

test('settings-text: someone who is staff in every course of theirs gets no email (D-028)', async () => {
  const { onlyStaff } = await import('../public/js/settings-text.js');
  assert.equal(onlyStaff([]), false, 'no course yet: the settings are shown');
  assert.equal(onlyStaff([{ role: 'student' }]), false);
  assert.equal(onlyStaff([{ role: 'professor' }, { role: 'student' }]), false);
  assert.equal(onlyStaff([{ role: 'professor' }]), true);
  assert.equal(onlyStaff([{ role: 'assistant' }, { role: 'professor' }]), true);
});

test('format: file sizes in KB below 1 MB, else in MB with a comma (D-029)', async () => {
  const { formatSize } = await import('../public/js/format.js');
  assert.equal(formatSize(200), '1 KB');
  assert.equal(formatSize(340 * 1024), '340 KB');
  assert.equal(formatSize(2 * 1024 * 1024), '2 MB');
  assert.equal(formatSize(4.1 * 1024 * 1024), '4,1 MB');
});

test('ask-text: the attachments field, its errors and the alerts after sending (DS-p43-ask, D-029)', async () => {
  const text = await import('../public/js/ask-text.js');
  assert.equal(text.MAX_FILES, 3);
  assert.equal(text.chosenText(0), 'Niciun fișier ales');
  assert.equal(text.chosenText(1), '1 fișier ales');
  assert.equal(text.chosenText(3), '3 fișiere alese');
  const file = (name, type, size = 1000) => ({ name, type, size });
  for (const ok of [file('a.png', 'image/png'), file('b.JPG', ''), file('c.jpeg', 'image/jpeg'), file('d.gif', 'image/gif'), file('e.webp', 'image/webp'), file('tema3-enunt.pdf', 'application/pdf')]) {
    assert.equal(text.fileError(ok), null, ok.name);
  }
  assert.equal(text.fileError(file('notite.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')), 'Se pot atașa doar imagini (PNG, JPEG, GIF, WebP) sau PDF.');
  assert.equal(text.fileError(file('desen.svg', 'image/svg+xml')), 'Se pot atașa doar imagini (PNG, JPEG, GIF, WebP) sau PDF.');
  assert.equal(text.fileError(file('poza-tabla.jpg', 'image/jpeg', 4.1 * 1024 * 1024)), 'Are 4,1 MB; limita e 2 MB. Fă o captură de ecran sau micșorează poza.');
  assert.equal(text.fileError(file('ok.png', 'image/png', 2 * 1024 * 1024)), null);
  assert.equal(text.isPdf(file('x.PDF', '')), true);
  assert.equal(text.isPdf(file('x.png', 'image/png')), false);
  assert.equal(text.TOO_MANY, 'Poți atașa cel mult 3 fișiere. Scoate unul ca să adaugi altul.');
  assert.equal(text.uploadingText(2, 2), 'Se trimite atașamentul 2 din 2…');
  assert.deepEqual(text.failedAlert('tema3-enunt.pdf', true), [
    'Întrebarea a fost trimisă, dar „tema3-enunt.pdf” nu s-a încărcat.',
    'Verifică conexiunea și încearcă din nou, sau adaugă-l mai târziu, din „Modifică”.',
  ]);
  assert.deepEqual(text.rejectedAlert('notite.pdf', true), [
    'Fișierul „notite.pdf” nu a fost atașat: serverul nu l-a acceptat.',
    'Întrebarea a fost trimisă. Scoate-l ca să continui, sau atașează alt fișier mai târziu, din „Modifică”.',
  ]);
  assert.equal(text.failedAlert('a.png', false)[0], 'Modificările au fost salvate, dar „a.png” nu s-a încărcat.');
  assert.deepEqual(text.refusedAlert(['tema3-enunt.pdf'], true), [
    '„tema3-enunt.pdf” nu a fost atașat: numele autorului e scris în fișier într-un loc pe care nu îl putem șterge.',
    'Întrebarea a fost trimisă. Șterge autorul din proprietățile documentului și exportă-l din nou, sau atașează o captură de ecran.',
  ]);
  assert.deepEqual(text.refusedAlert(['a.pdf', 'b.pdf'], false), [
    '„a.pdf” și „b.pdf” nu au fost atașate: numele autorului e scris în fișiere într-un loc pe care nu îl putem șterge.',
    'Modificările au fost salvate. Șterge autorul din proprietățile documentelor și exportă-le din nou, sau atașează capturi de ecran.',
  ]);
});

test('question page: an attachment row says its type, size and that it downloads (DS-p43-question, D-029)', async () => {
  const { attachmentFacts } = await import('../public/js/format.js');
  assert.equal(attachmentFacts({ mime: 'application/pdf', size: 820 * 1024 }), 'PDF · 820 KB · se descarcă');
});

// Quoting (D-032): the quote is built in the page from the tree it shows, and
// the server's parser must give back the same tree, inside a blockquote.
const URL_OF_ANSWER = 'https://web2-p43.onrender.com/question.html?course=1&question=2#answer-3';
const ATTRIBUTION = (label) => ({
  type: 'paragraph',
  children: [{ type: 'text', value: '— ' }, { type: 'link', url: URL_OF_ANSWER, children: [{ type: 'text', value: label }] }],
});
// Adjacent text nodes are one text on the page; the parser may split them differently.
function joinTexts(nodes) {
  const out = [];
  for (const node of nodes) {
    const copy = node.children ? { ...node, children: joinTexts(node.children) } : node;
    const last = out.at(-1);
    if (copy.type === 'text' && last?.type === 'text') out[out.length - 1] = { type: 'text', value: last.value + copy.value };
    else out.push(copy);
  }
  return out;
}

const QUOTED_SOURCES = [
  'Un singur rând.',
  'Primul paragraf.\n\nAl doilea, cu *accent*, **îngroșat** și `cod`.',
  'Un rând\nși încă unul în același paragraf.\\\nApoi o linie nouă.',
  'Rulează:\n\n```\ndocker compose up -d --wait\n```\n\nApoi testele.',
  'Cod cu ``` înăuntru:\n\n````\n```\nnu se închide aici\n```\n````',
  'Inline cu backtick: `` a`b `` și `` `x` ``.',
  '- unu\n- doi\n  - doi.unu\n\n3. trei\n4. patru',
  '- listă\n\n* altă listă, lipită',
  '1. a\n\n1) altă listă numerotată',
  '# Titlu\n\n### Mai mic',
  '> deja un citat\n>\n> > în citat',
  '***\n\nDupă linie.',
  'Link: [docs](https://example.test/a_(b)?x=1&y=2#z) și <https://example.test/auto>.',
  'Imagine: ![schema](https://example.test/s.png) și [relativ](/nu-e-link).',
  'Caractere: * _ [x] <b>nu</b> # & &amp; \\ ` 5 > 3 ~ | ! +',
  'C# și 2*3*4 și snake_case_name și a\\*b',
  'Rând\n1. nu e listă\n- nici asta\n+ nici asta\n# nici titlu\n> nici citat\n= nici\n--- nici\n~~~ nici cod\n    nici cod indentat',
  'Text cu spații la final  \nși continuare',
  '<div>\nHTML în bloc\n</div>',
  '[ref]: https://example.test/ref\n\nO [referință][ref].',
  'Email: <mailto:ana@example.test>',
  // Text lines that would start a block if they were not escaped.
  'Rând\n\\- nu e listă\n\\+ nici\n\\* nici\n2026\\. an\n3\\) nici\n\\=\n\\---',
  // A URL that only an escaped destination keeps whole.
  '[link](<https://example.test/a)b&amp;copy;\\\\c>)',
];

test('quoting: an answer becomes a quote that renders back as the same post, then a link to it (D-032)', async () => {
  const { renderMarkdown } = await import('../src/markdown.js');
  const { quoteAnswer } = await import('../public/js/question-text.js');
  for (const source of QUOTED_SOURCES) {
    const body = renderMarkdown(source);
    const quote = quoteAnswer({ body }, { title: 'Cum pornim *baza* [de date]?', url: URL_OF_ANSWER });
    assert.deepEqual(joinTexts(renderMarkdown(quote)), joinTexts([
      { type: 'blockquote', children: [...body, ATTRIBUTION('Răspuns la „Cum pornim *baza* [de date]?”')] },
    ]), `${source}\n---\n${quote}`);
  }
});

test('quoting: a comment, plain text with its line breaks, becomes a quote linked to its answer (D-032)', async () => {
  const { renderMarkdown } = await import('../src/markdown.js');
  const { quoteComment } = await import('../public/js/question-text.js');
  const body = 'Acum merge, *mulțumesc*!\n  1. rândul doi\n\n# al doilea paragraf\\';
  const quote = quoteComment({ body }, { title: 'Docker', url: URL_OF_ANSWER });
  assert.deepEqual(joinTexts(renderMarkdown(quote)), [{
    type: 'blockquote',
    children: [
      { type: 'paragraph', children: [{ type: 'text', value: 'Acum merge, *mulțumesc*!' }, { type: 'break' }, { type: 'text', value: '1. rândul doi' }] },
      { type: 'paragraph', children: [{ type: 'text', value: '# al doilea paragraf\\' }] },
      ATTRIBUTION('Comentariu la „Docker”'),
    ],
  }]);
});

test('quoting: the quote never has the author, at any level, whoever quotes (D-032)', async () => {
  const { renderMarkdown } = await import('../src/markdown.js');
  const { quoteAnswer, quoteComment } = await import('../public/js/question-text.js');
  const name = 'Popescu Ana';
  // What the page has for a post: the author fields as describeAuthors gives them.
  const seen = [
    { mine: false, author: { displayName: name }, anonymity: 'public' },
    { mine: false, author: { displayName: name }, anonymity: 'anonymous_to_classmates' },
    { mine: false, author: null, anonymity: null },
    { mine: true, author: null, anonymity: 'anonymous_to_professor' },
    { mine: false, author: { displayName: name }, anonymity: null, authorRole: 'professor' },
  ];
  for (const fields of seen) {
    const answer = quoteAnswer({ ...fields, id: 3, body: renderMarkdown('Text.') }, { title: 'T', url: URL_OF_ANSWER });
    const comment = quoteComment({ ...fields, id: 4, body: 'Text.' }, { title: 'T', url: URL_OF_ANSWER });
    for (const quote of [answer, comment]) {
      assert.ok(!quote.includes('Popescu') && !quote.includes('Ana'), quote);
      assert.ok(!/anonim|public|profesor/i.test(quote), quote);
    }
  }
});

test('quoting: the note says the quote has no name, also to whoever sees it, and what to do when copying fails', async () => {
  const { quoteNote } = await import('../public/js/question-text.js');
  assert.deepEqual(quoteNote({ author: null }, true), [
    'Citatul a fost copiat.',
    'Lipește-l într-o altă întrebare, într-un răspuns sau într-un anunț. Nu conține numele autorului: nu-l adăuga tu.',
  ]);
  assert.deepEqual(quoteNote({ author: { displayName: 'Mihai Ionescu' } }, true), [
    'Citatul a fost copiat.',
    'Lipește-l într-o altă întrebare, într-un răspuns sau într-un anunț. Nu conține numele autorului, nici când tu îl vezi: nu-l adăuga tu.',
  ]);
  assert.deepEqual(quoteNote({ author: null }, false), [
    'Nu am putut copia automat.',
    'Selectează textul de mai jos și copiază-l. Nu conține numele autorului: nu-l adăuga tu.',
  ]);
});
