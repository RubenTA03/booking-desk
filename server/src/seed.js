// Fills an empty database with the demo company: users, resources and bookings around today.
import { SEED_USERS, SEED_RESOURCES, buildSeedBookings } from '../../shared/seed.js';
import { hashPasswordSync, verifyPassword } from './security.js';

/** Emails of seed accounts that still use their public demo password (checked before running in production). */
export async function accountsWithDemoPasswords(db) {
  const find = db.prepare('SELECT password_hash FROM users WHERE email = ? AND active = 1');
  const found = [];
  for (const u of SEED_USERS) {
    const row = find.get(u.email);
    if (row && (await verifyPassword(u.password, row.password_hash))) found.push(u.email);
  }
  return found;
}

export function isEmpty(db) {
  return db.prepare('SELECT COUNT(*) AS n FROM users').get().n === 0;
}

export function clearData(db) {
  db.exec('DELETE FROM sessions; DELETE FROM audit_log; DELETE FROM bookings; DELETE FROM resources; DELETE FROM users;');
}

export function seedDatabase(db, { now = new Date() } = {}) {
  const stamp = now.toISOString();
  const insertUser = db.prepare('INSERT INTO users (name, email, password_hash, role, active, created_at) VALUES (?, ?, ?, ?, ?, ?)');
  const insertResource = db.prepare(`INSERT INTO resources (name, type, capacity, location, description, tags, max_duration_minutes, active)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
  const insertBooking = db.prepare(`INSERT INTO bookings (resource_id, user_id, title, notes, start_at, end_at, status, series_id, created_at, updated_at, cancelled_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const insertAudit = db.prepare(`INSERT INTO audit_log (at, actor_id, actor_name, action, target_type, target_id, details)
    VALUES (?, NULL, 'system', 'system.seeded', NULL, NULL, ?)`);

  // Hash before opening the transaction (scrypt is deliberately slow). Every user gets their own
  // random salt, so two users with the same password still have different hashes.
  const hashes = SEED_USERS.map((u) => hashPasswordSync(u.password));
  const bookings = buildSeedBookings(now);

  db.transaction(() => {
    const userIds = SEED_USERS.map((u, i) => Number(insertUser.run(u.name, u.email, hashes[i], u.role, u.active ? 1 : 0, stamp).lastInsertRowid));
    const resourceIds = SEED_RESOURCES.map((r) => Number(insertResource.run(
      r.name, r.type, r.capacity, r.location, r.description, JSON.stringify(r.tags), r.maxDurationMinutes, r.active ? 1 : 0,
    ).lastInsertRowid));
    for (const b of bookings) {
      insertBooking.run(
        resourceIds[b.resourceIndex], userIds[b.userIndex], b.title, b.notes, b.start, b.end, b.status,
        b.series ?? null, stamp, stamp, b.status === 'cancelled' ? stamp : null,
      );
    }
    insertAudit.run(stamp, JSON.stringify({ users: userIds.length, resources: resourceIds.length, bookings: bookings.length }));
  })();
  return { users: SEED_USERS.length, resources: SEED_RESOURCES.length, bookings: bookings.length };
}
