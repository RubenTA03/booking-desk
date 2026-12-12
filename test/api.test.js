// API tests: real HTTP requests against the Express app with a temporary SQLite database.
import { test, describe, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, ADMIN, MEMBER, MEMBER2, INACTIVE, TUESDAY, SATURDAY } from './helpers.js';

let t;
before(async () => { t = await startTestServer(); });
after(async () => { await t.close(); });
beforeEach(() => {
  t.db.exec('DELETE FROM bookings');
  t.limiter.clear();
  t.registerLimiter.clear();
});

const slot = (resourceId, from, to, extra = {}) => ({ resourceId, title: 'Planning', start: `${TUESDAY}T${from}`, end: `${TUESDAY}T${to}`, ...extra });

describe('health and errors', () => {
  test('health check answers ok', async () => {
    const res = await t.client().get('/api/health');
    assert.equal(res.status, 200);
    assert.equal(res.body.ok, true);
  });

  test('unknown API route returns the JSON error format', async () => {
    const res = await t.client().get('/api/nope');
    assert.equal(res.status, 404);
    assert.deepEqual(Object.keys(res.body.error).sort(), ['code', 'message']);
    assert.equal(res.body.error.code, 'NOT_FOUND');
  });

  test('malformed JSON is rejected with 400 INVALID_JSON', async () => {
    const res = await t.client().post('/api/auth/login', undefined, { headers: { 'content-type': 'application/json' }, raw: '{"email":' });
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, 'INVALID_JSON');
  });

  test('non-JSON bodies are rejected (CSRF defence)', async () => {
    const res = await t.client().post('/api/auth/login', undefined, { headers: { 'content-type': 'text/plain' }, raw: 'email=a' });
    assert.equal(res.status, 415);
    assert.equal(res.body.error.code, 'UNSUPPORTED_MEDIA_TYPE');
  });

  test('requests from another origin are blocked', async () => {
    const member = await t.login(MEMBER);
    const res = await member.post('/api/bookings', slot(t.resources.Atlas, '10:00', '11:00'), { headers: { origin: 'https://evil.example' } });
    assert.equal(res.status, 403);
    assert.equal(res.body.error.code, 'CSRF_REJECTED');
  });

  test('security headers are present', async () => {
    const res = await t.client().get('/api/health');
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('x-frame-options'), 'DENY');
    assert.equal(res.headers.get('x-powered-by'), null);
  });
});

describe('authentication', () => {
  test('register validates every field', async () => {
    const res = await t.client().post('/api/auth/register', { name: 'A', email: 'not-an-email', password: 'short' });
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, 'VALIDATION_ERROR');
    assert.deepEqual(res.body.error.details.fields, { name: 'TOO_SHORT', email: 'INVALID_EMAIL', password: 'PASSWORD_TOO_SHORT' });
  });

  test('register requires letters and numbers in the password', async () => {
    const res = await t.client().post('/api/auth/register', { name: 'Ana', email: 'ana@example.com', password: 'onlyletters' });
    assert.equal(res.body.error.details.fields.password, 'PASSWORD_TOO_WEAK');
  });

  test('register creates a member, starts a session and stores a salted scrypt hash', async () => {
    const c = t.client();
    const res = await c.post('/api/auth/register', { name: 'New Person', email: 'New.Person@Example.com', password: 'Secret123' });
    assert.equal(res.status, 201);
    assert.equal(res.body.user.role, 'member');
    assert.equal(res.body.user.email, 'new.person@example.com');
    assert.equal(res.body.user.passwordHash, undefined);
    assert.match(res.setCookie, /HttpOnly/i);
    assert.match(res.setCookie, /SameSite=Strict/i);
    const me = await c.get('/api/auth/me');
    assert.equal(me.status, 200);
    assert.equal(me.body.user.name, 'New Person');
    const row = t.db.prepare('SELECT password_hash FROM users WHERE email = ?').get('new.person@example.com');
    assert.match(row.password_hash, /^scrypt\$16384\$8\$5\$/);
    assert.ok(!row.password_hash.includes('Secret123'));
  });

  test('register refuses an email that already exists (case-insensitive)', async () => {
    const res = await t.client().post('/api/auth/register', { name: 'Copy', email: 'MARIA@bookingdesk.example', password: 'Secret123' });
    assert.equal(res.status, 400);
    assert.equal(res.body.error.details.fields.email, 'EMAIL_TAKEN');
  });

  test('login with a wrong password fails with a generic message', async () => {
    const res = await t.client().post('/api/auth/login', { email: MEMBER.email, password: 'Wrong1234' });
    assert.equal(res.status, 401);
    assert.equal(res.body.error.code, 'INVALID_CREDENTIALS');
    const unknown = await t.client().post('/api/auth/login', { email: 'ghost@example.com', password: 'Wrong1234' });
    assert.equal(unknown.body.error.message, res.body.error.message);
  });

  test('deactivated accounts cannot log in', async () => {
    const res = await t.client().post('/api/auth/login', INACTIVE);
    assert.equal(res.status, 401);
  });

  test('login is rate limited after 5 failed attempts', async () => {
    const c = t.client();
    for (let i = 0; i < 5; i += 1) {
      const r = await c.post('/api/auth/login', { email: MEMBER2.email, password: 'Wrong1234' });
      assert.equal(r.status, 401);
    }
    const blocked = await c.post('/api/auth/login', MEMBER2); // even the right password is blocked now
    assert.equal(blocked.status, 429);
    assert.equal(blocked.body.error.code, 'RATE_LIMITED');
    assert.ok(Number(blocked.headers.get('retry-after')) > 0);
  });

  test('logout destroys the session on the server', async () => {
    const c = await t.login(MEMBER);
    const stolen = c.cookie;
    assert.equal((await c.post('/api/auth/logout', {})).status, 200);
    const again = t.client();
    again.cookie = stolen; // reusing the old cookie must not work
    assert.equal((await again.get('/api/auth/me')).status, 401);
  });

  test('a forged cookie is ignored', async () => {
    const c = t.client();
    c.cookie = 'bd_session=forged-token';
    assert.equal((await c.get('/api/auth/me')).status, 401);
  });

  test('profile name can be changed and is validated', async () => {
    const c = await t.login(MEMBER2);
    assert.equal((await c.patch('/api/auth/me', { name: '' })).status, 400);
    const ok = await c.patch('/api/auth/me', { name: 'Tom B.' });
    assert.equal(ok.body.user.name, 'Tom B.');
    await c.patch('/api/auth/me', { name: 'Tom Becker' });
  });

  test('password change checks the current password and logs out other sessions', async () => {
    const reg = t.client();
    await reg.post('/api/auth/register', { name: 'Pat', email: 'pat@example.com', password: 'First1234' });
    const other = await t.login({ email: 'pat@example.com', password: 'First1234' });
    const wrong = await reg.post('/api/auth/me/password', { currentPassword: 'Nope1234', newPassword: 'Second1234' });
    assert.equal(wrong.body.error.details.fields.currentPassword, 'WRONG_PASSWORD');
    const ok = await reg.post('/api/auth/me/password', { currentPassword: 'First1234', newPassword: 'Second1234' });
    assert.equal(ok.status, 200);
    assert.equal((await reg.get('/api/auth/me')).status, 200, 'current session stays');
    assert.equal((await other.get('/api/auth/me')).status, 401, 'other sessions are closed');
    assert.equal((await t.client().post('/api/auth/login', { email: 'pat@example.com', password: 'First1234' })).status, 401);
    assert.equal((await t.client().post('/api/auth/login', { email: 'pat@example.com', password: 'Second1234' })).status, 200);
  });
});

describe('permissions', () => {
  test('anonymous users get 401 on protected routes', async () => {
    const c = t.client();
    for (const url of ['/api/resources', '/api/bookings/mine', '/api/admin/users']) {
      assert.equal((await c.get(url)).status, 401, url);
    }
  });

  test('members cannot use admin routes', async () => {
    const m = await t.login(MEMBER);
    for (const url of ['/api/admin/users', '/api/admin/bookings', '/api/admin/stats', '/api/admin/audit']) {
      const r = await m.get(url);
      assert.equal(r.status, 403, url);
      assert.equal(r.body.error.code, 'FORBIDDEN');
    }
    assert.equal((await m.post('/api/resources', { name: 'Hack', type: 'room', capacity: 2, location: 'x1', maxDurationMinutes: 60 })).status, 403);
    assert.equal((await m.get('/api/resources?includeInactive=true')).status, 403);
  });

  test('members cannot see or cancel other people\'s bookings', async () => {
    const a = await t.login(MEMBER);
    const b = await t.login(MEMBER2);
    const created = await a.post('/api/bookings', slot(t.resources.Atlas, '10:00', '11:00'));
    const id = created.body.items[0].id;
    assert.equal((await b.get(`/api/bookings/${id}`)).status, 404);
    assert.equal((await b.del(`/api/bookings/${id}`)).status, 404);
    assert.equal((await b.patch(`/api/bookings/${id}`, { title: 'Mine now' })).status, 404);
  });

  test('admins can cancel any booking and it is written to the audit log', async () => {
    const m = await t.login(MEMBER);
    const admin = await t.login(ADMIN);
    const id = (await m.post('/api/bookings', slot(t.resources.Atlas, '10:00', '11:00'))).body.items[0].id;
    assert.equal((await admin.del(`/api/bookings/${id}`)).status, 200);
    const audit = await admin.get('/api/admin/audit?limit=5');
    assert.equal(audit.body.items[0].action, 'booking.cancelled');
  });

  test('admins manage resources; names are unique; resources with bookings cannot be deleted', async () => {
    const admin = await t.login(ADMIN);
    const bad = await admin.post('/api/resources', { name: '', type: 'car', capacity: 0, location: '', maxDurationMinutes: 50 });
    assert.equal(bad.status, 400);
    assert.deepEqual(Object.keys(bad.body.error.details.fields).sort(), ['capacity', 'location', 'maxDurationMinutes', 'name', 'type']);
    const created = await admin.post('/api/resources', {
      name: 'Hub', type: 'room', capacity: 5, location: 'Floor 5', tags: ['Whiteboard', 'whiteboard'], maxDurationMinutes: 120,
    });
    assert.equal(created.status, 201);
    assert.deepEqual(created.body.resource.tags, ['whiteboard']);
    const dup = await admin.post('/api/resources', { name: 'hub', type: 'room', capacity: 5, location: 'Floor 5', maxDurationMinutes: 120 });
    assert.equal(dup.body.error.details.fields.name, 'NAME_TAKEN');
    const id = created.body.resource.id;
    const m = await t.login(MEMBER);
    await m.post('/api/bookings', slot(id, '10:00', '11:00'));
    const del = await admin.del(`/api/resources/${id}`);
    assert.equal(del.status, 409);
    assert.equal(del.body.error.code, 'RESOURCE_IN_USE');
    const off = await admin.patch(`/api/resources/${id}`, { active: false });
    assert.equal(off.body.resource.active, false);
    // inactive resources disappear for members and cannot be booked
    assert.equal((await m.get(`/api/resources/${id}`)).status, 404);
    const book = await m.post('/api/bookings', slot(id, '12:00', '13:00'));
    assert.equal(book.body.error.details.fields.resourceId, 'RESOURCE_INACTIVE');
  });

  test('admins cannot change their own role, and deactivating a user cancels their future bookings and sessions', async () => {
    const admin = await t.login(ADMIN);
    const users = (await admin.get('/api/admin/users')).body.items;
    const me = users.find((u) => u.email === ADMIN.email);
    assert.equal((await admin.patch(`/api/admin/users/${me.id}`, { role: 'member' })).status, 403);

    const reg = t.client();
    const victim = (await reg.post('/api/auth/register', { name: 'Leaving Soon', email: 'leaving@example.com', password: 'Leave1234' })).body.user;
    await reg.post('/api/bookings', slot(t.resources.Cedar, '09:00', '10:00'));
    const res = await admin.patch(`/api/admin/users/${victim.id}`, { active: false });
    assert.equal(res.status, 200);
    assert.equal(res.body.user.cancelledBookings, 1);
    assert.equal((await reg.get('/api/auth/me')).status, 401);
    assert.equal((await t.client().post('/api/auth/login', { email: 'leaving@example.com', password: 'Leave1234' })).status, 401);
    const invalid = await admin.patch(`/api/admin/users/${victim.id}`, { role: 'superuser' });
    assert.equal(invalid.body.error.details.fields.role, 'INVALID_OPTION');
  });
});

describe('booking rules and conflict detection', () => {
  test('overlapping bookings for the same resource are refused with 409', async () => {
    const m = await t.login(MEMBER);
    const first = await m.post('/api/bookings', slot(t.resources.Atlas, '10:00', '11:00'));
    assert.equal(first.status, 201);
    for (const [from, to] of [['10:30', '11:30'], ['09:30', '10:15'], ['10:00', '11:00'], ['09:00', '12:00'], ['10:15', '10:45']]) {
      const r = await m.post('/api/bookings', slot(t.resources.Atlas, from, to));
      assert.equal(r.status, 409, `${from}-${to}`);
      assert.equal(r.body.error.code, 'BOOKING_CONFLICT');
      assert.equal(r.body.error.details.conflicts[0].start, `${TUESDAY}T10:00`);
    }
  });

  test('back-to-back bookings and other resources are fine', async () => {
    const m = await t.login(MEMBER);
    assert.equal((await m.post('/api/bookings', slot(t.resources.Atlas, '10:00', '11:00'))).status, 201);
    assert.equal((await m.post('/api/bookings', slot(t.resources.Atlas, '11:00', '12:00'))).status, 201);
    assert.equal((await m.post('/api/bookings', slot(t.resources.Atlas, '09:00', '10:00'))).status, 201);
    assert.equal((await m.post('/api/bookings', slot(t.resources.Boreal, '10:00', '11:00'))).status, 201);
  });

  test('a cancelled booking frees the slot', async () => {
    const m = await t.login(MEMBER);
    const id = (await m.post('/api/bookings', slot(t.resources.Atlas, '10:00', '11:00'))).body.items[0].id;
    await m.del(`/api/bookings/${id}`);
    assert.equal((await m.post('/api/bookings', slot(t.resources.Atlas, '10:00', '11:00'))).status, 201);
  });

  test('editing a booking into a busy slot is refused, editing it in place is allowed', async () => {
    const m = await t.login(MEMBER);
    await m.post('/api/bookings', slot(t.resources.Atlas, '10:00', '11:00'));
    const id = (await m.post('/api/bookings', slot(t.resources.Atlas, '12:00', '13:00'))).body.items[0].id;
    const clash = await m.patch(`/api/bookings/${id}`, { start: `${TUESDAY}T10:30`, end: `${TUESDAY}T12:30` });
    assert.equal(clash.status, 409);
    const grow = await m.patch(`/api/bookings/${id}`, { start: `${TUESDAY}T11:00`, end: `${TUESDAY}T13:00`, title: 'Longer planning' });
    assert.equal(grow.status, 200);
    assert.equal(grow.body.booking.title, 'Longer planning');
  });

  test('simultaneous requests for the same slot: exactly one wins', async () => {
    const clients = await Promise.all([t.login(MEMBER), t.login(MEMBER2), t.login(ADMIN)]);
    const results = await Promise.all(Array.from({ length: 12 }, (_, i) => clients[i % 3].post('/api/bookings', slot(t.resources.Fjord, '14:00', '15:00'))));
    const statuses = results.map((r) => r.status).sort();
    assert.equal(statuses.filter((s) => s === 201).length, 1);
    assert.equal(statuses.filter((s) => s === 409).length, 11);
  });

  test('the database trigger blocks overlaps even if the application check is bypassed', () => {
    const insert = t.db.prepare(`INSERT INTO bookings (resource_id, user_id, title, start_at, end_at, status, created_at, updated_at)
      VALUES (?, 1, 'x', ?, ?, 'confirmed', 'now', 'now')`);
    insert.run(t.resources.Delta, `${TUESDAY}T10:00`, `${TUESDAY}T11:00`);
    assert.throws(() => insert.run(t.resources.Delta, `${TUESDAY}T10:30`, `${TUESDAY}T11:30`), /BOOKING_OVERLAP/);
  });

  test('business rules: past, weekend, opening hours, alignment, max duration, same day', async () => {
    const m = await t.login(MEMBER);
    const cases = [
      [{ start: '2030-01-07T08:00', end: '2030-01-07T08:30' }, 'start', 'IN_PAST'],
      [{ start: `${SATURDAY}T10:00`, end: `${SATURDAY}T11:00` }, 'start', 'CLOSED_DAY'],
      [{ start: `${TUESDAY}T07:00`, end: `${TUESDAY}T08:30` }, 'start', 'OUTSIDE_HOURS'],
      [{ start: `${TUESDAY}T19:00`, end: `${TUESDAY}T20:30` }, 'end', 'OUTSIDE_HOURS'],
      [{ start: `${TUESDAY}T10:10`, end: `${TUESDAY}T11:00` }, 'start', 'NOT_ALIGNED'],
      [{ start: `${TUESDAY}T09:00`, end: `${TUESDAY}T14:00` }, 'end', 'TOO_LONG'], // Atlas allows 4 h
      [{ start: `${TUESDAY}T11:00`, end: `${TUESDAY}T10:00` }, 'end', 'END_BEFORE_START'],
      [{ start: `${TUESDAY}T11:00`, end: '2030-01-09T10:00' }, 'end', 'SAME_DAY_ONLY'],
      [{ start: '2030-02-30T10:00', end: '2030-02-30T11:00' }, 'start', 'INVALID_TIME'],
      [{ start: '2030-06-04T10:00', end: '2030-06-04T11:00' }, 'start', 'TOO_FAR'],
    ];
    for (const [times, field, code] of cases) {
      const r = await m.post('/api/bookings', { resourceId: t.resources.Atlas, title: 'Rules', ...times });
      assert.equal(r.status, 400, `${times.start} ${code}`);
      assert.equal(r.body.error.details.fields[field], code, `${times.start}-${times.end}`);
    }
  });

  test('title is required and unknown resources are rejected', async () => {
    const m = await t.login(MEMBER);
    const r = await m.post('/api/bookings', { resourceId: 99999, start: `${TUESDAY}T10:00`, end: `${TUESDAY}T11:00` });
    assert.equal(r.status, 400);
    assert.equal(r.body.error.details.fields.title, 'REQUIRED');
    const r2 = await m.post('/api/bookings', slot(99999, '10:00', '11:00'));
    assert.equal(r2.body.error.details.fields.resourceId, 'NOT_FOUND');
    const r3 = await m.post('/api/bookings', ['not', 'an', 'object']);
    assert.equal(r3.status, 400);
  });

  test('weekly series are all-or-nothing and can be cancelled together', async () => {
    const m = await t.login(MEMBER);
    const other = await t.login(MEMBER2);
    // Someone already has the slot in the third week.
    await other.post('/api/bookings', { resourceId: t.resources.Cedar, title: 'Taken', start: '2030-01-22T09:00', end: '2030-01-22T10:00' });
    const fail = await m.post('/api/bookings', slot(t.resources.Cedar, '09:00', '10:00', { repeatWeeks: 4 }));
    assert.equal(fail.status, 409);
    assert.equal(fail.body.error.details.conflicts.length, 1);
    assert.equal(fail.body.error.details.conflicts[0].start, '2030-01-22T09:00');
    const mine = await m.get('/api/bookings/mine');
    assert.equal(mine.body.items.length, 0, 'nothing was booked');

    const ok = await m.post('/api/bookings', slot(t.resources.Cedar, '11:00', '12:00', { repeatWeeks: 4 }));
    assert.equal(ok.status, 201);
    assert.equal(ok.body.items.length, 4);
    assert.deepEqual(ok.body.items.map((b) => b.start.slice(0, 10)), ['2030-01-08', '2030-01-15', '2030-01-22', '2030-01-29']);
    assert.ok(ok.body.items.every((b) => b.seriesId === ok.body.items[0].seriesId));
    const cancel = await m.del(`/api/bookings/${ok.body.items[1].id}?series=true`);
    assert.equal(cancel.body.cancelled.length, 3, 'from the chosen occurrence onwards');
    const left = (await m.get('/api/bookings/mine')).body.items;
    assert.equal(left.length, 1);
  });

  test('calendar, my bookings and availability search', async () => {
    const m = await t.login(MEMBER);
    await m.post('/api/bookings', slot(t.resources.Boreal, '10:00', '11:00'));
    const cal = await m.get(`/api/bookings?resourceId=${t.resources.Boreal}&from=${TUESDAY}&to=${TUESDAY}`);
    assert.equal(cal.body.items.length, 1);
    assert.equal(cal.body.items[0].mine, true);
    assert.equal(cal.body.items[0].userName, 'María López');
    assert.equal((await m.get(`/api/bookings?resourceId=${t.resources.Boreal}&from=2030-01-01&to=2030-06-01`)).status, 400, 'range too long');

    const free = await m.get(`/api/availability?start=${TUESDAY}T10:00&end=${TUESDAY}T11:00&type=room&minCapacity=6`);
    assert.equal(free.status, 200);
    const boreal = free.body.items.find((r) => r.name === 'Boreal');
    assert.equal(boreal.available, false);
    assert.equal(boreal.reason, 'BOOKED');
    assert.ok(free.body.items.every((r) => r.capacity >= 6 && r.type === 'room'));
    assert.ok(!free.body.items.some((r) => r.name === 'Garnet'), 'inactive rooms are hidden');
    const tagged = await m.get(`/api/availability?start=${TUESDAY}T10:00&end=${TUESDAY}T11:00&tag=projector`);
    assert.ok(tagged.body.items.length > 0 && tagged.body.items.every((r) => r.tags.includes('projector')));
    const bad = await m.get('/api/availability?start=yesterday&end=2030-01-08T11:00');
    assert.equal(bad.body.error.details.fields.start, 'INVALID_TIME');
  });

  test('admin stats count bookings per resource and busy hours', async () => {
    const m = await t.login(MEMBER);
    await m.post('/api/bookings', slot(t.resources.Atlas, '10:00', '12:00'));
    await m.post('/api/bookings', slot(t.resources.Boreal, '10:30', '11:00'));
    const admin = await t.login(ADMIN);
    const s = await admin.get('/api/admin/stats?from=2030-01-01&to=2030-01-31');
    assert.equal(s.status, 200);
    assert.equal(s.body.totals.bookings, 2);
    assert.equal(s.body.totals.hours, 2.5);
    assert.equal(s.body.perResource[0].name, 'Atlas');
    assert.equal(s.body.byHour.find((h) => h.hour === 10).count, 2);
    assert.equal(s.body.byHour.find((h) => h.hour === 11).count, 1);
  });
});
