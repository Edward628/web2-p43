// What the queue page says about each place (D-021), from what orderQueue
// gives: { priority: 'short' | 'folder' | null, passedBy }. No DOM here: the
// mock DS-p43-queue is generated from the same texts (scripts/queue-mock.js),
// and test/page-scripts.test.js checks them.
import { formatCount } from './format.js';

const capital = (text) => text[0].toUpperCase() + text.slice(1);
// un student, 2 studenți, 20 de studenți
const count = (n, one, many, article = 'un') => (n === 1 ? `${article} ${one}` : formatCount(n, one, many));

export const waitingText = (n) => (n ? `${capital(count(n, 'student așteaptă', 'studenți așteaptă'))}.` : 'Nu așteaptă nimeni.');
export const aheadText = (n) => capital(count(n, 'student e', 'studenți sunt')) + ' înaintea ta';

// For staff, on each waiting student. at: when they joined, as 10:05.
export function staffWhy({ at, priority, passedBy }, { folderName, maxPasses }) {
  const joined = `A intrat la ${at} · `;
  if (priority === 'short') return `${joined}întrebare scurtă: trece înaintea celor lungi`;
  if (priority === 'folder') return `${joined}subiect prioritar (${folderName}): trece înaintea celor lungi`;
  if (passedBy === 0) return `${joined}nicio întrebare nu a trecut înainte`;
  if (passedBy < maxPasses) return `${joined}${count(passedBy, 'întrebare a', 'întrebări au', 'o')} trecut înainte (cel mult ${maxPasses})`;
  return `${joined}${passedBy} întrebări au trecut înainte: nu mai trece nimeni`;
}

// For the student, on their own place: one line per fact.
export function studentWhy({ at, kind, subject, folderName, priority, passedBy }, { maxPasses }) {
  const lines = [`Ai intrat la ${at}, cu o întrebare ${kind === 'short' ? 'scurtă' : 'lungă'}: „${subject}” (${folderName}).`];
  if (priority) {
    lines.push(`${priority === 'short' ? 'Întrebarea ta e scurtă' : 'Întrebarea ta e din subiectul prioritar'}: trece înaintea celor lungi, dar nu și înaintea altor întrebări scurte sau din subiectul prioritar.`);
  } else if (passedBy === 0) {
    lines.push('Nicio întrebare nu a trecut înaintea ta.');
  } else {
    const left = maxPasses - passedBy;
    const passed = passedBy === 1
      ? 'O întrebare (scurtă sau din subiectul prioritar) a'
      : `${passedBy} întrebări (scurte sau din subiectul prioritar) au`;
    const more = left <= 0 ? 'De acum nu mai trece nimeni înaintea ta.' : `Mai ${left === 1 ? 'poate trece cel mult una' : `pot trece cel mult ${left}`}.`;
    lines.push(`${passed} trecut înaintea ta. ${more}`);
  }
  return lines;
}

// Under the form for joining. folderName: the priority subject, or null.
export function ruleNote(folderName, maxPasses) {
  const passing = folderName ? `întrebările scurte și cele din subiectul prioritar (${folderName})` : 'întrebările scurte';
  return `Cine vine primul intră primul, dar ${passing} pot trece înaintea celor lungi. Înaintea fiecăruia pot trece cel mult ${maxPasses} întrebări.`;
}

// "timp estimat: în jur de 20 de minute". Only shown with someone ahead, so never 0.
export const waitText = (minutes) => `timp estimat: în jur de ${count(Math.max(minutes, 1), 'minut', 'minute')}`;

// basedOn: how many real durations the estimate comes from (0: the start values).
export function estimateNote(basedOn, start) {
  if (basedOn) return 'Timpul estimat vine din durata consultațiilor de până acum.';
  return `Nu avem încă durate reale pentru întrebările dinaintea ta, așa că timpul estimat pornește de la ${formatCount(start.short, 'minut', 'minute')} pentru o întrebare scurtă și ${formatCount(start.long, 'minut', 'minute')} pentru una lungă.`;
}
