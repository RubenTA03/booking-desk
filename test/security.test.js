// Security checks: headers, cookies, account enumeration, rate limits, IDOR, payload limits and secrets in responses.
import { test, describe, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, ADMIN, MEMBER, MEMBER2, TUESDAY } from './helpers.js';
import http from 'node:http';
import crypto from 'node:crypto';
import { createService, ServiceError } from '../shared/service.js';
import { hashPassword, needsRehash, createLoginLimiter, createRateLimiter, SCRYPT } from '../server/src/security.js';

/** Raw request with a chosen Host header (fetch does not let tests change it). */
function rawRequest(base, { method = 'GET', path, headers = {} }, body) {
  const u = new URL(base);
  return new Promise((resolve, reject) => {
    const req = http.request({ host: u.hostname, port: u.port, method, path, headers }, (res) => {
      let text = '';
      res.on('data', (c) => { text += c; });
      res.on('end', () => resolve({ status: res.statusCode, body: text ? JSON.parse(text) : null }));
    });
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

let t;
before(async () => { t = await startTestServer(); });
after(async () => { await t.close(); });
beforeEach(() => {
  t.db.exec('DELETE FROM bookings');
  t.limiter.clear();
  t.registerLimiter.clear();
});

const slot = (resourceId, from, to) => ({ resourceId, title: 'Planning', start: `${TUESDAY}T${from}`, end: `${TUESDAY}T${to}` });

describe('HTTP hardening', () => {
  test('CSP, framing, nosniff and referrer headers are sent on every response', async () => {
    const res = await t.client().get('/api/health');
    const csp = res.headers.get('content-security-policy');
    assert.match(csp, /default-src 'self'/);
    assert.match(csp, /frame-ancestors 'none'/);
    assert.match(csp, /object-src 'none'/);
    assert.doesNotMatch(csp, /unsafe-eval/);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('referrer-policy'), 'same-origin');
    assert.equal(res.headers.get('cache-control'), 'no-store');
  });

  test('CORS is closed: no Access-Control-Allow-Origin even when another origin asks', async () => {
    const res = await t.client().get('/api/health', { headers: { origin: 'https://evil.example' } });
    assert.equal(res.headers.get('access-control-allow-origin'), null);
    const preflight = await fetch(`${t.base}/api/auth/login`, {
      method: 'OPTIONS',
      headers: { origin: 'https://evil.example', 'access-control-request-method': 'POST' },
    });
    assert.equal(preflight.headers.get('access-control-allow-origin'), null);
  });

  test('bodies larger than 20 kB are refused with 413', async () => {
    const res = await t.client().post('/api/auth/login', { email: 'a@b.co', password: 'x'.repeat(30 * 1024) });
    assert.equal(res.status, 413);
    assert.equal(res.body.error.code, 'PAYLOAD_TOO_LARGE');
  });
});

describe('session cookie', () => {
  test('is HttpOnly, SameSite=Strict, scoped to / and has an expiry; not Secure on plain-http localhost', async () => {
    const res = await t.client().post('/api/auth/login', MEMBER);
    assert.equal(res.status, 200);
    const cookie = res.setCookie;
    assert.match(cookie, /^bd_session=[A-Za-z0-9_-]{40,};/);
    assert.match(cookie, /HttpOnly/i);
    assert.match(cookie, /SameSite=Strict/i);
    assert.match(cookie, /Path=\//);
    assert.match(cookie, /Expires=|Max-Age=/i);
    assert.doesNotMatch(cookie, /Secure/i);
  });

  test('gets the Secure flag when secure cookies are on (production)', async () => {
    const prod = await startTestServer({ config: { secureCookies: true } });
    try {
      const res = await prod.client().post('/api/auth/login', MEMBER);
      assert.equal(res.status, 200);
      assert.match(res.setCookie, /;\s*Secure/i);
      assert.match((await prod.client().get('/api/health')).headers.get('strict-transport-security') ?? '', /max-age=/);
    } finally {
      await prod.close();
    }
  });

  test('only a hash of the session token is stored in the database', async () => {
    const c = await t.login(MEMBER);
    const token = c.cookie.split('=')[1];
    const rows = t.db.prepare('SELECT * FROM sessions').all();
    assert.ok(rows.length > 0);
    assert.ok(!JSON.stringify(rows).includes(token), 'raw token must not be stored');
  });

  test('an old cookie stops working after logout (no reuse of a stolen cookie)', async () => {
    const c = await t.login(MEMBER);
    const stolen = c.cookie;
    await c.post('/api/auth/logout', {});
    const thief = t.client();
    thief.cookie = stolen;
    assert.equal((await thief.get('/api/auth/me')).status, 401);
  });
});

describe('accounts and passwords', () => {
  test('login does not reveal whether an email exists', async () => {
    const unknown = await t.client().post('/api/auth/login', { email: 'nobody@bookingdesk.example', password: 'Wrong1234' });
    const wrong = await t.client().post('/api/auth/login', { email: MEMBER.email, password: 'Wrong1234' });
    assert.equal(unknown.status, 401);
    assert.equal(wrong.status, 401);
    assert.deepEqual(unknown.body, wrong.body);
  });

  test('registration is rate limited per IP', async () => {
    const c = t.client();
    for (let i = 0; i < 10; i += 1) {
      // Invalid bodies still count: every attempt costs the server work.
      await c.post('/api/auth/register', { name: 'X', email: `bad${i}`, password: 'short' });
    }
    const res = await c.post('/api/auth/register', { name: 'Late Person', email: 'late@example.com', password: 'Late12345' });
    assert.equal(res.status, 429);
    assert.equal(res.body.error.code, 'RATE_LIMITED');
    assert.ok(res.body.error.details.retryAfterSeconds > 0);
    assert.ok(Number(res.headers.get('retry-after')) > 0);
  });

  test('passwords and hashes never appear in API responses or in the audit log', async () => {
    const reg = t.client();
    const password = 'Secret98765';
    const created = await reg.post('/api/auth/register', { name: 'Hidden Hash', email: 'hidden@example.com', password });
    assert.equal(created.status, 201);
    await t.client().post('/api/auth/login', { email: 'hidden@example.com', password: 'Wrong98765' });
    await reg.post('/api/auth/me/password', { currentPassword: password, newPassword: 'Other98765' });

    const admin = await t.login(ADMIN);
    const responses = [
      created,
      await reg.get('/api/auth/me'),
      await admin.get('/api/admin/users'),
      await admin.get('/api/admin/audit?limit=100'),
    ];
    for (const res of responses) {
      const text = JSON.stringify(res.body);
      assert.ok(!/scrypt\$/.test(text), 'no hash in responses');
      assert.ok(!/passwordHash|password_hash/i.test(text), 'no hash field in responses');
      assert.ok(!text.includes(password) && !text.includes('Wrong98765') && !text.includes('Other98765'), 'no password in responses');
    }
    const audit = JSON.stringify(t.db.prepare('SELECT * FROM audit_log').all());
    assert.ok(!audit.includes(password) && !audit.includes('Wrong98765') && !audit.includes('Other98765'));
    assert.ok(!audit.includes('scrypt$'));
  });

  test('changing the password invalidates the other sessions and the old password', async () => {
    const reg = t.client();
    await reg.post('/api/auth/register', { name: 'Two Devices', email: 'two@example.com', password: 'First12345' });
    const laptop = await t.login({ email: 'two@example.com', password: 'First12345' });
    const res = await reg.post('/api/auth/me/password', { currentPassword: 'First12345', newPassword: 'Second12345' });
    assert.equal(res.status, 200);
    assert.equal((await laptop.get('/api/auth/me')).status, 401);
    assert.equal((await reg.get('/api/auth/me')).status, 200);
    assert.equal((await t.client().post('/api/auth/login', { email: 'two@example.com', password: 'First12345' })).status, 401);
  });
});

describe('authorisation (IDOR and roles)', () => {
  test('a member cannot read, edit or cancel another member\'s booking by guessing its id', async () => {
    const owner = await t.login(MEMBER);
    const booking = (await owner.post('/api/bookings', slot(t.resources.Atlas, '10:00', '11:00'))).body.items[0];
    const other = await t.login(MEMBER2);
    assert.equal((await other.get(`/api/bookings/${booking.id}`)).status, 404);
    assert.equal((await other.patch(`/api/bookings/${booking.id}`, { title: 'Hijacked' })).status, 404);
    assert.equal((await other.del(`/api/bookings/${booking.id}`)).status, 404);
    const still = (await owner.get(`/api/bookings/${booking.id}`)).body.booking;
    assert.equal(still.title, 'Planning');
    assert.equal(still.status, 'confirmed');
  });

  test('every admin route answers 403 to a member and 401 to an anonymous visitor', async () => {
    const member = await t.login(MEMBER);
    const anon = t.client();
    const routes = [
      ['get', '/api/admin/users'],
      ['patch', '/api/admin/users/1', { role: 'admin' }],
      ['get', '/api/admin/bookings'],
      ['get', '/api/admin/stats'],
      ['get', '/api/admin/audit'],
      ['post', '/api/resources', { name: 'Sneaky', type: 'room', capacity: 2 }],
      ['patch', `/api/resources/${t.resources.Atlas}`, { name: 'Renamed' }],
      ['del', `/api/resources/${t.resources.Atlas}`],
    ];
    for (const [method, url, body] of routes) {
      const asMember = method === 'get' || method === 'del' ? await member[method](url) : await member[method](url, body);
      assert.equal(asMember.status, 403, `${method} ${url} as member`);
      const asAnon = method === 'get' || method === 'del' ? await anon[method](url) : await anon[method](url, body);
      assert.equal(asAnon.status, 401, `${method} ${url} anonymous`);
    }
  });

  test('a member cannot promote themselves through the profile endpoint', async () => {
    const member = await t.login(MEMBER);
    await member.patch('/api/auth/me', { name: 'Maria Lopez', role: 'admin' });
    const me = (await member.get('/api/auth/me')).body.user;
    assert.equal(me.role, 'member');
  });

  test('the last active administrator can never be demoted or deactivated', () => {
    // Through the API this is already impossible (admins cannot change themselves), so the
    // defence-in-depth rule is checked directly on the shared service with a tiny fake repository.
    const users = [
      { id: 1, name: 'Only Admin', email: 'a@x.co', role: 'admin', active: true },
      { id: 2, name: 'Member', email: 'm@x.co', role: 'member', active: true },
    ];
    const repo = {
      transaction: (fn) => fn(),
      userById: (id) => users.find((u) => u.id === id) ?? null,
      listUsers: () => users,
      updateUser: () => { throw new Error('must not be called'); },
      insertAudit: () => {},
    };
    const service = createService({ repo, now: () => new Date(2030, 0, 7, 9) });
    const ghostAdmin = { id: 99, role: 'admin', active: true };
    for (const patch of [{ role: 'member' }, { active: false }]) {
      assert.throws(() => service.updateUser(ghostAdmin, 1, patch), (err) => err instanceof ServiceError && err.code === 'LAST_ADMIN' && err.status === 409);
    }
  });
});

describe('review fixes (regressions)', () => {
  test('logging in again drops the session the browser already had (session renewal)', async () => {
    const c = await t.login(MEMBER);
    const previous = c.cookie;
    assert.equal((await c.post('/api/auth/login', MEMBER)).status, 200);
    assert.notEqual(c.cookie, previous);
    const old = t.client();
    old.cookie = previous;
    assert.equal((await old.get('/api/auth/me')).status, 401);
  });

  test('changing the password also renews the current session token', async () => {
    const reg = t.client();
    await reg.post('/api/auth/register', { name: 'Rotate Me', email: 'rotate@example.com', password: 'First12345' });
    const before = reg.cookie;
    assert.equal((await reg.post('/api/auth/me/password', { currentPassword: 'First12345', newPassword: 'Second12345' })).status, 200);
    assert.notEqual(reg.cookie, before);
    assert.equal((await reg.get('/api/auth/me')).status, 200);
    const stale = t.client();
    stale.cookie = before;
    assert.equal((await stale.get('/api/auth/me')).status, 401);
  });

  test('unknown Host headers are refused when an allow-list is configured (DNS rebinding)', async () => {
    const guarded = await startTestServer({ config: { allowedHosts: ['localhost', '127.0.0.1'] } });
    try {
      const evil = await rawRequest(guarded.base, { path: '/api/health', headers: { host: 'evil.example:3010' } });
      assert.equal(evil.status, 421);
      assert.equal(evil.body.error.code, 'MISDIRECTED_REQUEST');
      const login = await rawRequest(guarded.base, {
        method: 'POST', path: '/api/auth/login',
        headers: { host: 'evil.example', origin: 'http://evil.example', 'content-type': 'application/json' },
      }, JSON.stringify(MEMBER));
      assert.equal(login.status, 421);
      assert.equal((await guarded.client().get('/api/health')).status, 200);
    } finally {
      await guarded.close();
    }
  });

  test('malformed %-encoding in the URL is a 400, not a 500', async () => {
    const c = await t.login(MEMBER);
    const res = await rawRequest(t.base, { path: '/api/bookings/%E0%A4%A', headers: { cookie: c.cookie } });
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, 'BAD_REQUEST');
  });

  test('a member cannot hoard more than 100 upcoming bookings; admins are exempt', async () => {
    const hour = (h) => `${String(h).padStart(2, '0')}:00`;
    const member = await t.login(MEMBER);
    const series = (resource, h) => member.post('/api/bookings', { ...slot(resource, hour(h), hour(h + 1)), repeatWeeks: 12 });
    for (let h = 8; h < 16; h += 1) assert.equal((await series(t.resources.Atlas, h)).status, 201); // 8 x 12 = 96
    const over = await series(t.resources.Atlas, 16);
    assert.equal(over.status, 409);
    assert.equal(over.body.error.code, 'BOOKING_LIMIT');
    assert.equal(over.body.error.details.limit, 100);
    for (const [from, to] of [['16:00', '16:30'], ['16:30', '17:00'], ['17:00', '17:30'], ['17:30', '18:00']]) {
      assert.equal((await member.post('/api/bookings', slot(t.resources.Atlas, from, to))).status, 201);
    }
    assert.equal((await member.post('/api/bookings', slot(t.resources.Atlas, '18:00', '18:30'))).body.error.code, 'BOOKING_LIMIT');
    const admin = await t.login(ADMIN);
    for (let h = 8; h < 17; h += 1) {
      assert.equal((await admin.post('/api/bookings', { ...slot(t.resources.Boreal, hour(h), hour(h + 1)), repeatWeeks: 12 })).status, 201);
    }
  });

  test('passwords use scrypt parameters at the OWASP level, and older hashes are upgraded at login', async () => {
    const stored = await hashPassword('Upgrade12345');
    const [, N, r, p] = stored.split('$').map(Number);
    assert.ok(N * p >= 2 ** 16 * 1 && r >= 8, `scrypt N=${N} r=${r} p=${p} is below the OWASP minimum`);
    assert.equal(needsRehash(stored), false);

    const salt = crypto.randomBytes(16);
    const weakKey = crypto.scryptSync('Upgrade12345', salt, 64, { N: 16384, r: 8, p: 1 });
    const weak = ['scrypt', 16384, 8, 1, salt.toString('base64'), weakKey.toString('base64')].join('$');
    assert.equal(needsRehash(weak), true);
    const reg = t.client();
    await reg.post('/api/auth/register', { name: 'Old Hash', email: 'oldhash@example.com', password: 'Upgrade12345' });
    t.db.prepare('UPDATE users SET password_hash = ? WHERE email = ?').run(weak, 'oldhash@example.com');
    assert.equal((await t.client().post('/api/auth/login', { email: 'oldhash@example.com', password: 'Upgrade12345' })).status, 200);
    const upgraded = t.db.prepare('SELECT password_hash FROM users WHERE email = ?').get('oldhash@example.com').password_hash;
    assert.equal(upgraded.split('$')[3], String(SCRYPT.p));
    assert.equal((await t.client().post('/api/auth/login', { email: 'oldhash@example.com', password: 'Upgrade12345' })).status, 200);
  });

  test('rate limiters forget expired windows instead of growing forever', () => {
    let clock = 0;
    const login = createLoginLimiter({ windowMs: 1000, maxKeys: 50, now: () => clock });
    const signup = createRateLimiter({ windowMs: 1000, maxKeys: 50, now: () => clock });
    for (let i = 0; i < 200; i += 1) {
      login.fail('1.2.3.4', `user${i}@example.com`);
      signup.hit(`10.0.0.${i}`);
      clock += 100; // each window expires after 10 steps
    }
    assert.ok(login.size <= 60, `login limiter kept ${login.size} keys`);
    assert.ok(signup.size <= 60, `signup limiter kept ${signup.size} keys`);
  });
});

describe('fixes from the security review', () => {
  test('the calendar hides the notes of other members, but not from the owner or an admin', async () => {
    const owner = await t.login(MEMBER);
    const other = await t.login(MEMBER2);
    const admin = await t.login(ADMIN);
    const made = await owner.post('/api/bookings', { ...slot(t.resources.Atlas, '10:00', '11:00'), notes: 'Private salary review' });
    assert.equal(made.status, 201);
    const url = `/api/bookings?resourceId=${t.resources.Atlas}&from=${TUESDAY}&to=${TUESDAY}`;
    const seenByOther = (await other.get(url)).body.items[0];
    assert.equal(seenByOther.notes, '');
    assert.equal(seenByOther.mine, false);
    assert.ok(seenByOther.userName, 'the calendar still says who holds the slot');
    assert.equal((await owner.get(url)).body.items[0].notes, 'Private salary review');
    assert.equal((await admin.get(url)).body.items[0].notes, 'Private salary review');
  });

  test('guessing the current password is rate limited, even with requests in parallel', async () => {
    const c = t.client();
    await c.post('/api/auth/register', { name: 'Guess Test', email: 'guess@example.com', password: 'Secret12345' });
    const burst = await Promise.all(Array.from({ length: 12 }, (_, i) => c.post('/api/auth/me/password', { currentPassword: `Guess${i}xx1`, newPassword: 'Another12345' })));
    const statuses = burst.map((r) => r.status);
    assert.equal(statuses.filter((s) => s === 400).length, 5);
    assert.equal(statuses.filter((s) => s === 429).length, 7);
    // Blocked now even with the right password, until the window ends.
    assert.equal((await c.post('/api/auth/me/password', { currentPassword: 'Secret12345', newPassword: 'Another12345' })).status, 429);
  });

  test('a correct password change resets the counter', async () => {
    const c = t.client();
    await c.post('/api/auth/register', { name: 'Reset Test', email: 'reset@example.com', password: 'Secret12345' });
    for (let i = 0; i < 4; i += 1) await c.post('/api/auth/me/password', { currentPassword: 'Wrong12345', newPassword: 'Another12345' });
    assert.equal((await c.post('/api/auth/me/password', { currentPassword: 'Secret12345', newPassword: 'Another12345' })).status, 200);
    for (let i = 0; i < 4; i += 1) assert.equal((await c.post('/api/auth/me/password', { currentPassword: 'Wrong12345', newPassword: 'Third12345' })).status, 400);
  });
});
