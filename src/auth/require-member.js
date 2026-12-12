// The one membership check: app.js puts it in front of every path under
// /api/courses/:courseId, so a new course route cannot forget it. A non-member
// (an admin too) gets the same 404 as for a course that does not exist.
// Sets req.course = { id, name } and req.member = { role }.

const MAX_ID = 2 ** 31 - 1; // Postgres integer

// The id in a URL as a number, or null when it cannot be one.
export function parseId(text) {
  if (!/^[1-9][0-9]{0,9}$/.test(text)) return null;
  const id = Number(text);
  return id <= MAX_ID ? id : null;
}

export function requireMember(pool) {
  return async (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'unauthorized' });
    try {
      const id = parseId(req.params.courseId);
      const { rows } = id === null ? { rows: [] } : await pool.query(
        `SELECT c.id, c.name, m.role
         FROM course_members m JOIN courses c ON c.id = m.course_id
         WHERE m.course_id = $1 AND m.user_id = $2`,
        [id, req.user.id],
      );
      if (!rows.length) return res.status(404).json({ error: 'not_found' });
      req.course = { id: rows[0].id, name: rows[0].name };
      req.member = { role: rows[0].role };
      next();
    } catch (err) {
      next(err);
    }
  };
}
