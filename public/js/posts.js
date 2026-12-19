// Pieces of a post that more than one page shows.
import { ROLE, describeAuthor, formatWhen } from './format.js';

const SVG = 'http://www.w3.org/2000/svg';
const ICONS = {
  hidden: { d: 'M3 3l18 18M10 6.2A9 9 0 0 1 21 12a14 14 0 0 1-2.5 3.3M6.3 7.6A13 13 0 0 0 3 12a9.6 9.6 0 0 0 12.5 5', width: 2 },
  check: { d: 'M4 12.5l5 5L20 6.5', width: 3 },
  file: { d: 'M6 2h8l4 4v16H6z M14 2v4h4', width: 2 },
  clock: { d: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M12 7v5l3 2', width: 2 },
  late: { d: 'M12 2a10 10 0 1 0 0 20a10 10 0 1 0 0-20M12 7v6M12 16.5v.5', width: 2 },
};

// Decorative: the text next to it says the same.
export function icon(name) {
  const svg = document.createElementNS(SVG, 'svg');
  const attributes = { class: 'icon', viewBox: '0 0 24 24', 'aria-hidden': 'true', focusable: 'false' };
  for (const [key, value] of Object.entries(attributes)) svg.setAttribute(key, value);
  const path = document.createElementNS(SVG, 'path');
  const { d, width } = ICONS[name];
  const stroke = { d, fill: 'none', stroke: 'currentColor', 'stroke-width': width, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };
  for (const [key, value] of Object.entries(stroke)) path.setAttribute(key, value);
  svg.append(path);
  return svg;
}

export function textElement(tag, text, className = '') {
  const el = document.createElement(tag);
  el.className = className;
  el.textContent = text;
  return el;
}

// In a list of questions, on one line: Ana Pop · anonim pentru colegi
export function authorFact(question) {
  const { name, level, hidden } = describeAuthor(question);
  const fact = textElement('span', level ? `${name} · ${level.toLowerCase()}` : name);
  if (hidden) fact.prepend(icon('hidden'));
  return fact;
}

// In a list of questions: one of the answers is validated.
export function validatedFact() {
  const fact = textElement('span', 'Răspuns validat', 'ok');
  fact.prepend(icon('check'));
  return fact;
}

function badge(text, iconName, className = '') {
  const el = textElement('span', text, `badge ${className}`);
  if (iconName) el.prepend(icon(iconName));
  return el;
}

// Who and when, above a post. An answer also says when its author is staff, who
// are always named and so have no level to show (D-013), and when it is validated.
export function byline(post) {
  const { name, level, hidden } = describeAuthor(post);
  const isStaff = post.authorRole && post.authorRole !== 'student';
  const line = textElement('p', '', 'byline');
  if (hidden) line.append(icon('hidden'));
  line.append(textElement('b', name));
  if (isStaff) line.append(badge(ROLE[post.authorRole]));
  else if (level) line.append(badge(level, post.anonymity === 'public' ? null : 'hidden'));
  if (post.validated) line.append(badge('Răspuns validat', 'check', 'badge-ok'));
  line.append(textElement('span', formatWhen(post.createdAt)));
  return line;
}
