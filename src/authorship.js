// The one place on the server that decides who sees the author of a post
// (D-010, D-013). Every answer that contains posts gets its author fields from
// describeAuthors, and the people in the queue get theirs from describeQueuers;
// no other course code reads names (test/authorship.test.js).

// Level → the course roles that see the author. A level or a role that is not
// here sees nothing.
const SEEN_BY = new Map([
  ['public', ['student', 'assistant', 'professor']],
  ['anonymous_to_classmates', ['assistant', 'professor']],
  ['anonymous_to_professor', []],
]);

export const ANONYMITY_LEVELS = [...SEEN_BY.keys()];

// viewer = { id, role }: the user and their role in the post's course.
// post = { author_id, anonymity }, as in the database.
export function canSeeAuthor(viewer, post) {
  return (SEEN_BY.get(post.anonymity) ?? []).includes(viewer.role);
}

// The author fields of each post, in the same order:
//   mine       true only for the author, who always recognises their own post
//   author     { displayName } if the viewer may see it, else null
//   anonymity  the level, for the author and whoever sees the name; null for
//              the others, who only learn that the post is anonymous
// Only the names that may be shown are read from the database, so a hidden one
// never gets as far as the code that builds the answer.
export async function describeAuthors(pool, viewer, posts) {
  const isMine = (post) => post.author_id === viewer.id;
  const isNamed = (post) => !isMine(post) && canSeeAuthor(viewer, post);

  const ids = [...new Set(posts.filter(isNamed).map((post) => post.author_id))];
  const { rows } = ids.length
    ? await pool.query('SELECT id, display_name FROM users WHERE id = ANY($1)', [ids])
    : { rows: [] };
  const names = new Map(rows.map((row) => [row.id, row.display_name]));

  return posts.map((post) => ({
    mine: isMine(post),
    author: isNamed(post) ? { displayName: names.get(post.author_id) } : null,
    anonymity: isMine(post) || isNamed(post) ? post.anonymity : null,
  }));
}

// The people in the office-hours queue, in the same order as the entries
// ({ user_id }): staff see each one's name, to call them; a student sees no one
// else's, only which entries are theirs (Q-003). Only staff make names be read.
export async function describeQueuers(pool, viewer, entries) {
  const isStaff = ['assistant', 'professor'].includes(viewer.role);
  const ids = isStaff ? [...new Set(entries.map((entry) => entry.user_id))] : [];
  const { rows } = ids.length
    ? await pool.query('SELECT id, display_name FROM users WHERE id = ANY($1)', [ids])
    : { rows: [] };
  const names = new Map(rows.map((row) => [row.id, row.display_name]));
  return entries.map((entry) => ({
    mine: entry.user_id === viewer.id,
    name: isStaff ? { displayName: names.get(entry.user_id) } : null,
  }));
}
