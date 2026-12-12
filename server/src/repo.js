// SQLite implementation of the repository used by the shared service.
// Every query is a prepared statement with ? placeholders: user input is never pasted into SQL text.

const userRow = (r) => r && {
  id: r.id, name: r.name, email: r.email, passwordHash: r.password_hash, role: r.role, active: r.active === 1, createdAt: r.created_at,
};
const resourceRow = (r) => r && {
  id: r.id, name: r.name, type: r.type, capacity: r.capacity, location: r.location, description: r.description,
  tags: JSON.parse(r.tags), maxDurationMinutes: r.max_duration_minutes, active: r.active === 1,
};
const bookingRow = (r) => r && {
  id: r.id, resourceId: r.resource_id, userId: r.user_id, title: r.title, notes: r.notes, start: r.start_at, end: r.end_at,
  status: r.status, seriesId: r.series_id, createdAt: r.created_at, updatedAt: r.updated_at, cancelledAt: r.cancelled_at,
};

// camelCase field -> column, and how to store the value
const USER_COLS = { name: 'name', email: 'email', passwordHash: 'password_hash', role: 'role', active: 'active' };
const RESOURCE_COLS = {
  name: 'name', type: 'type', capacity: 'capacity', location: 'location', description: 'description',
  tags: 'tags', maxDurationMinutes: 'max_duration_minutes', active: 'active',
};
const BOOKING_COLS = {
  resourceId: 'resource_id', title: 'title', notes: 'notes', start: 'start_at', end: 'end_at', status: 'status',
  updatedAt: 'updated_at', cancelledAt: 'cancelled_at',
};
const toDb = (value) => (typeof value === 'boolean' ? (value ? 1 : 0) : Array.isArray(value) ? JSON.stringify(value) : value);

export function createSqliteRepo(db) {
  const cache = new Map();
  // Prepared statements are compiled once and reused.
  const stmt = (sql) => {
    if (!cache.has(sql)) cache.set(sql, db.prepare(sql));
    return cache.get(sql);
  };

  /** Builds "UPDATE table SET a = ?, b = ? WHERE id = ?" from a whitelist of columns. */
  function update(table, columns, id, patch) {
    const keys = Object.keys(patch).filter((k) => columns[k]);
    if (keys.length === 0) return;
    const sets = keys.map((k) => `${columns[k]} = ?`).join(', ');
    stmt(`UPDATE ${table} SET ${sets} WHERE id = ?`).run(...keys.map((k) => toDb(patch[k])), id);
  }

  const repo = {
    transaction(fn) {
      if (db.inTransaction) return fn();
      // IMMEDIATE takes the write lock at the start, so "check for conflicts, then insert" is atomic
      // even if several server processes share the same database file.
      return db.transaction(fn).immediate();
    },

    userById: (id) => userRow(stmt('SELECT * FROM users WHERE id = ?').get(id)),
    userByEmail: (email) => userRow(stmt('SELECT * FROM users WHERE email = ?').get(email)),
    listUsers: () => stmt('SELECT * FROM users ORDER BY id').all().map(userRow),
    insertUser(u) {
      const info = stmt('INSERT INTO users (name, email, password_hash, role, active, created_at) VALUES (?, ?, ?, ?, ?, ?)')
        .run(u.name, u.email, u.passwordHash, u.role, u.active ? 1 : 0, u.createdAt);
      return repo.userById(Number(info.lastInsertRowid));
    },
    updateUser(id, patch) {
      update('users', USER_COLS, id, patch);
      return repo.userById(id);
    },

    resourceById: (id) => resourceRow(stmt('SELECT * FROM resources WHERE id = ?').get(id)),
    resourceByName: (name) => resourceRow(stmt('SELECT * FROM resources WHERE name = ?').get(name)),
    listResources: () => stmt('SELECT * FROM resources ORDER BY id').all().map(resourceRow),
    insertResource(r) {
      const info = stmt(`INSERT INTO resources (name, type, capacity, location, description, tags, max_duration_minutes, active)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(r.name, r.type, r.capacity, r.location, r.description ?? '', JSON.stringify(r.tags ?? []), r.maxDurationMinutes, r.active ? 1 : 0);
      return repo.resourceById(Number(info.lastInsertRowid));
    },
    updateResource(id, patch) {
      update('resources', RESOURCE_COLS, id, patch);
      return repo.resourceById(id);
    },
    deleteResource: (id) => stmt('DELETE FROM resources WHERE id = ?').run(id),

    bookingById: (id) => bookingRow(stmt('SELECT * FROM bookings WHERE id = ?').get(id)),
    insertBooking(b) {
      const info = stmt(`INSERT INTO bookings (resource_id, user_id, title, notes, start_at, end_at, status, series_id, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(b.resourceId, b.userId, b.title, b.notes, b.start, b.end, b.status, b.seriesId, b.createdAt, b.updatedAt);
      return repo.bookingById(Number(info.lastInsertRowid));
    },
    updateBooking(id, patch) {
      update('bookings', BOOKING_COLS, id, patch);
      return repo.bookingById(id);
    },
    /** Optional filters; from/to keep the bookings that overlap the interval [from, to). */
    queryBookings({ resourceId, userId, status, seriesId, from, to } = {}) {
      const where = [];
      const params = [];
      if (resourceId !== undefined) { where.push('resource_id = ?'); params.push(resourceId); }
      if (userId !== undefined) { where.push('user_id = ?'); params.push(userId); }
      if (status !== undefined) { where.push('status = ?'); params.push(status); }
      if (seriesId !== undefined) { where.push('series_id = ?'); params.push(seriesId); }
      if (to !== undefined) { where.push('start_at < ?'); params.push(to); }
      if (from !== undefined) { where.push('end_at > ?'); params.push(from); }
      const sql = `SELECT * FROM bookings ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY start_at, id`;
      return stmt(sql).all(...params).map(bookingRow);
    },

    insertAudit(e) {
      stmt(`INSERT INTO audit_log (at, actor_id, actor_name, action, target_type, target_id, details)
        VALUES (?, ?, ?, ?, ?, ?, ?)`)
        .run(e.at, e.actorId, e.actorName, e.action, e.targetType, e.targetId, JSON.stringify(e.details ?? {}));
    },
    listAudit: ({ limit, offset }) => stmt('SELECT * FROM audit_log ORDER BY id DESC LIMIT ? OFFSET ?').all(limit, offset).map((r) => ({
      id: r.id, at: r.at, actorId: r.actor_id, actorName: r.actor_name, action: r.action,
      targetType: r.target_type, targetId: r.target_id, details: JSON.parse(r.details),
    })),
    countAudit: () => stmt('SELECT COUNT(*) AS n FROM audit_log').get().n,
  };
  return repo;
}
