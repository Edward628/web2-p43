// The texts of DS-p43-stats (D-026). No DOM here, so they are tested in node
// (test/page-scripts.test.js, PATTERN-006). Text never says "staff".
import { formatCount, formatNumber } from './format.js';

export { formatNumber };

const minutes = (n) => formatCount(n, 'minut', 'minute');
const hours = (n) => formatCount(n, 'oră', 'ore');
const days = (n) => formatCount(n, 'zi', 'zile');
const and = (big, small, smallText) => (small ? `${big} și ${smallText(small)}` : big);

// The average answer time, from the server's minutes (null: nothing answered yet).
// Under an hour in minutes, under 2 days in hours and minutes, then in days and hours.
export function durationText(total) {
  if (total === null) return 'Încă nu se poate calcula';
  if (total === 0) return 'sub un minut';
  if (total < 60) return minutes(total);
  if (total < 48 * 60) return and(hours(Math.floor(total / 60)), total % 60, minutes);
  return and(days(Math.floor(total / (24 * 60))), Math.floor((total % (24 * 60)) / 60), hours);
}

// The line under it: what the mean comes from and how many still wait.
export function answeredLine({ answered, waiting }) {
  if (!answered) return waiting ? `Nicio întrebare cu răspuns; ${formatNumber(waiting)} așteaptă.` : 'Nicio întrebare încă.';
  const rest = waiting ? `${formatNumber(waiting)} încă fără răspuns` : 'niciuna fără răspuns';
  return `Media pe ${formatCount(answered, 'întrebare', 'întrebări')} cu răspuns; ${rest}.`;
}

// No question in any folder: the empty state instead of the table.
export const noQuestions = (folders) => folders.every((folder) => folder.questions === 0);
