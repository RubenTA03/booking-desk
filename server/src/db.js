// Opens the SQLite database and applies the schema migrations in order.
// Each migration runs once; the applied ones are recorded in the `migrations` table.
import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';

export const MIGRATIONS = [
  {
    version: 1,
    name: 'initial schema',
    sql: `
      CREATE TABLE users (
        id            INTEGER PRIMARY KEY,
        name          TEXT    NOT NULL,
        email         TEXT    NOT NULL UNIQUE COLLATE NOCASE,
        password_hash TEXT    NOT NULL,
        role          TEXT    NOT NULL CHECK (role IN ('admin', 'member')),
        active        INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
        created_at    TEXT    NOT NULL
      );

      CREATE TABLE resources (
        id                   INTEGER PRIMARY KEY,
        name                 TEXT    NOT NULL UNIQUE COLLATE NOCASE,
        type                 TEXT    NOT NULL CHECK (type IN ('room', 'equipment')),
        capacity             INTEGER NOT NULL CHECK (capacity > 0),
        location             TEXT    NOT NULL,
        description          TEXT    NOT NULL DEFAULT '',
        tags                 TEXT    NOT NULL DEFAULT '[]',  -- JSON array of strings
        max_duration_minutes INTEGER NOT NULL DEFAULT 240,
        active               INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1))
      );

      CREATE TABLE bookings (
        id           INTEGER PRIMARY KEY,
        resource_id  INTEGER NOT NULL REFERENCES resources(id) ON DELETE RESTRICT,
        user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        title        TEXT    NOT NULL,
        notes        TEXT    NOT NULL DEFAULT '',
        start_at     TEXT    NOT NULL,  -- office local time, YYYY-MM-DDTHH:MM
        end_at       TEXT    NOT NULL,
        status       TEXT    NOT NULL CHECK (status IN ('confirmed', 'cancelled')),
        series_id    TEXT,
        created_at   TEXT    NOT NULL,
        updated_at   TEXT    NOT NULL,
        cancelled_at TEXT,
        CHECK (end_at > start_at)
      );
      CREATE INDEX bookings_resource_time ON bookings (resource_id, start_at);
      CREATE INDEX bookings_user ON bookings (user_id, start_at);
      CREATE INDEX bookings_series ON bookings (series_id);

      -- Last line of defence: even if application code had a bug, the database itself refuses
      -- two confirmed bookings of the same resource that overlap in time.
      CREATE TRIGGER bookings_no_overlap_insert
      BEFORE INSERT ON bookings
      WHEN NEW.status = 'confirmed'
      BEGIN
        SELECT RAISE(ABORT, 'BOOKING_OVERLAP')
        WHERE EXISTS (
          SELECT 1 FROM bookings
          WHERE resource_id = NEW.resource_id AND status = 'confirmed'
            AND start_at < NEW.end_at AND NEW.start_at < end_at
        );
      END;

      CREATE TRIGGER bookings_no_overlap_update
      BEFORE UPDATE OF resource_id, start_at, end_at, status ON bookings
      WHEN NEW.status = 'confirmed'
      BEGIN
        SELECT RAISE(ABORT, 'BOOKING_OVERLAP')
        WHERE EXISTS (
          SELECT 1 FROM bookings
          WHERE resource_id = NEW.resource_id AND status = 'confirmed' AND id <> NEW.id
            AND start_at < NEW.end_at AND NEW.start_at < end_at
        );
      END;
    `,
  },
  {
    version: 2,
    name: 'sessions and audit log',
    sql: `
      CREATE TABLE sessions (
        id         INTEGER PRIMARY KEY,
        token_hash TEXT    NOT NULL UNIQUE,  -- SHA-256 of the cookie value; the raw token is never stored
        user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at TEXT    NOT NULL,
        expires_at TEXT    NOT NULL
      );
      CREATE INDEX sessions_user ON sessions (user_id);

      CREATE TABLE audit_log (
        id          INTEGER PRIMARY KEY,
        at          TEXT    NOT NULL,
        actor_id    INTEGER,
        actor_name  TEXT,
        action      TEXT    NOT NULL,
        target_type TEXT,
        target_id   INTEGER,
        details     TEXT    NOT NULL DEFAULT '{}'
      );
      CREATE INDEX audit_at ON audit_log (at);
    `,
  },
];

export function openDatabase(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new Database(file);
  db.pragma('journal_mode = WAL'); // readers do not block the writer
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 5000');
  return db;
}

/** Applies pending migrations. Returns the list of versions applied now. */
export function migrate(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS migrations (
    version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL
  )`);
  const done = new Set(db.prepare('SELECT version FROM migrations').all().map((r) => r.version));
  const record = db.prepare('INSERT INTO migrations (version, name, applied_at) VALUES (?, ?, ?)');
  const applied = [];
  for (const m of MIGRATIONS) {
    if (done.has(m.version)) continue;
    db.transaction(() => {
      db.exec(m.sql);
      record.run(m.version, m.name, new Date().toISOString());
    })();
    applied.push(m.version);
  }
  return applied;
}
