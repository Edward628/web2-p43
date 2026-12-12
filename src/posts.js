// What the routes for questions, answers and comments share.
import { ANONYMITY_LEVELS } from './authorship.js';

const MAX_BODY = 10_000;
const MAX_TITLE = 150;

// The viewer, for describeAuthors. After requireMember only.
export const viewerOf = (req) => ({ id: req.user.id, role: req.member.role });

// The post's anonymity level, or an error code. A student always chooses one;
// staff posts are always public, and an anonymous one is refused rather than
// published under the name (D-013).
export function readAnonymity(role, anonymity) {
  if (role === 'student') {
    return ANONYMITY_LEVELS.includes(anonymity) ? { anonymity } : { error: 'bad_request' };
  }
  return anonymity === undefined || anonymity === 'public' ? { anonymity: 'public' } : { error: 'staff_not_anonymous' };
}

// The level for an edit, or an error code. null: keep the one in the database;
// the query does that, so an edit never shows a name that its author has hidden
// in the meantime. Staff may keep the level of a post they wrote as students.
export function readEditedAnonymity(role, anonymity, current) {
  return anonymity === undefined || anonymity === current ? { anonymity: null } : readAnonymity(role, anonymity);
}

// A question's title on one line, or null when it is missing or malformed.
export function cleanTitle(title) {
  if (typeof title !== 'string') return null;
  const clean = title.replace(/\s+/g, ' ').trim();
  return clean && clean.length <= MAX_TITLE && !clean.includes('\0') ? clean : null;
}

// The text of a post. Postgres text cannot hold a NUL character.
export function isBody(source, max = MAX_BODY) {
  return typeof source === 'string' && source.trim() !== '' && source.length <= max && !source.includes('\0');
}
