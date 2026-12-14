// The texts of DS-p43-unanswered (D-024). No DOM here, so they are tested in node
// (test/page-scripts.test.js, PATTERN-006). Text never says "staff".
import { formatCount } from './format.js';

// minutes: left (or past, when overdue), from the server. Under an hour in
// minutes, under 2 days in hours, then in days; never less than 1.
export function dueText(minutes, overdue) {
  const m = Math.abs(minutes);
  let span;
  if (m < 60) span = formatCount(Math.max(1, Math.floor(m)), 'minut', 'minute');
  else if (m < 48 * 60) span = formatCount(Math.floor(m / 60), 'oră', 'ore');
  else span = formatCount(Math.floor(m / (24 * 60)), 'zi', 'zile');
  return overdue ? `peste termen de ${span}` : `mai are ${span}`;
}

// The answers of an unanswered question are students' ones only.
export const answersText = (count) => (count ? `${formatCount(count, 'răspuns', 'răspunsuri')} de la colegi` : 'niciun răspuns');

// The line above the list.
export const summaryText = (count, late) => ({
  count: String(count),
  rest: ' fără răspuns',
  late: late ? `${late} peste termen` : 'niciuna peste termen',
  anyLate: late > 0,
});
