// Loads the signed-in user from the database on every request, so a deleted
// user or a changed role takes effect at once. The role always comes from the
// users table (D-006), never from the request.

export function loadUser(pool) {
  return async (req, res, next) => {
    const userId = req.session?.userId;
    if (!userId) return next();
    try {
      const { rows } = await pool.query(
        'SELECT id, email, display_name, role FROM users WHERE id = $1',
        [userId],
      );
      if (rows.length) req.user = toPublicUser(rows[0]);
      next();
    } catch (err) {
      next(err);
    }
  };
}

export function toPublicUser(row) {
  return { id: row.id, email: row.email, displayName: row.display_name, role: row.role };
}

export function requireUser(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'unauthorized' });
  next();
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'unauthorized' });
    if (!roles.includes(req.user.role)) return res.status(403).json({ error: 'forbidden' });
    next();
  };
}
