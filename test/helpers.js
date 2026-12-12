// Test helpers: a fresh app on a temporary SQLite file, a fixed clock, and a tiny HTTP client with a cookie jar.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDatabase, migrate } from '../server/src/db.js';
import { seedDatabase } from '../server/src/seed.js';
import { createApp } from '../server/src/app.js';
import { createLoginLimiter, createRateLimiter } from '../server/src/security.js';

// Monday 7 January 2030, 09:00 office time. Every rule ("no past bookings", opening hours...) is checked against it.
export const NOW = new Date(2030, 0, 7, 9, 0);
export const TUESDAY = '2030-01-08';
export const SATURDAY = '2030-01-12';

export const ADMIN = { email: 'admin@bookingdesk.example', password: 'Admin1234' };
export const MEMBER = { email: 'maria@bookingdesk.example', password: 'Member1234' };
export const MEMBER2 = { email: 'tom@bookingdesk.example', password: 'Member1234' };
export const INACTIVE = { email: 'sam@bookingdesk.example', password: 'Member1234' };

export async function startTestServer({ config = {} } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'booking-desk-test-'));
  const db = openDatabase(path.join(dir, 'test.db'));
  migrate(db);
  seedDatabase(db, { now: NOW });
  db.exec('DELETE FROM bookings; DELETE FROM audit_log;'); // tests create their own bookings
  const limiter = createLoginLimiter();
  const registerLimiter = createRateLimiter({ max: 10, windowMs: 60 * 60 * 1000 });
  const { app } = createApp({ db, now: () => NOW, limiter, registerLimiter, config: { serveClient: false, ...config }, log: { error() {} } });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  const resources = Object.fromEntries(db.prepare('SELECT id, name FROM resources').all().map((r) => [r.name, r.id]));

  return {
    base,
    db,
    limiter,
    registerLimiter,
    resources,
    client: () => createClient(base),
    async login(account) {
      const c = createClient(base);
      const res = await c.post('/api/auth/login', account);
      if (res.status !== 200) throw new Error(`login failed for ${account.email}: ${res.status}`);
      return c;
    },
    async close() {
      await new Promise((resolve) => server.close(resolve));
      db.close();
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

export function createClient(base) {
  let cookie = '';
  async function request(method, url, body, { headers = {}, raw } = {}) {
    const init = { method, headers: { ...headers } };
    if (cookie) init.headers.cookie = cookie;
    if (raw !== undefined) init.body = raw;
    else if (body !== undefined) {
      init.headers['content-type'] = 'application/json';
      init.body = JSON.stringify(body);
    }
    const res = await fetch(base + url, init);
    const setCookie = res.headers.get('set-cookie');
    if (setCookie) {
      const pair = setCookie.split(';')[0];
      cookie = pair.endsWith('=') ? '' : pair;
    }
    const text = await res.text();
    return { status: res.status, headers: res.headers, body: text ? JSON.parse(text) : null, setCookie };
  }
  return {
    get: (url, opts) => request('GET', url, undefined, opts),
    post: (url, body, opts) => request('POST', url, body, opts),
    patch: (url, body, opts) => request('PATCH', url, body, opts),
    del: (url, opts) => request('DELETE', url, undefined, opts),
    get cookie() { return cookie; },
    set cookie(value) { cookie = value; },
  };
}
