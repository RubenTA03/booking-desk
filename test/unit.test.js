// Unit tests: booking rules, statistics, translations and the browser-only demo store.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateSlot, overlaps, expandWeekly, computeStats, addDays, startOfWeek, startOfWorkWeek } from '../shared/rules.js';
import { SEED_USERS, SEED_RESOURCES, buildSeedBookings } from '../shared/seed.js';
import { translate } from '../client/src/i18n/translate.js';
import { seedText, SEED_TEXT_ES, TAGS_TEXT_ES } from '../client/src/i18n/seedText.js';
import { SPACES, HERO_PHOTO, AUTH_PHOTO, DEVICE_PHOTOS, devicePhotoFor, creditedPhotos, spaceFor } from '../client/src/data/spaces.js';
import en from '../client/src/i18n/en.js';
import es from '../client/src/i18n/es.js';
import { createLocalStore, hashPassword, verifyPassword } from '../client/src/api/localStore.js';

const NOW = new Date(2030, 0, 7, 9, 0); // Monday 7 January 2030, 09:00
const root = path.dirname(fileURLToPath(import.meta.url));

describe('booking rules', () => {
  const check = (start, end, opts) => validateSlot({ start, end }, opts, NOW);

  test('a normal slot inside office hours is valid', () => {
    assert.deepEqual(check('2030-01-08T10:00', '2030-01-08T11:30'), {});
  });

  test('each broken rule gives its own code', () => {
    assert.equal(check('nope', '2030-01-08T11:00').start, 'INVALID_TIME');
    assert.equal(check('2030-01-08T11:00', '2030-01-08T10:00').end, 'END_BEFORE_START');
    assert.equal(check('2030-01-08T19:00', '2030-01-09T09:00').end, 'SAME_DAY_ONLY');
    assert.equal(check('2030-01-08T10:10', '2030-01-08T11:00').start, 'NOT_ALIGNED');
    assert.equal(check('2030-01-12T10:00', '2030-01-12T11:00').start, 'CLOSED_DAY');
    assert.equal(check('2030-01-08T07:00', '2030-01-08T09:00').start, 'OUTSIDE_HOURS');
    assert.equal(check('2030-01-08T19:00', '2030-01-08T20:15').end, 'OUTSIDE_HOURS');
    assert.equal(check('2030-01-08T08:00', '2030-01-08T13:00').end, 'TOO_LONG');
    assert.deepEqual(check('2030-01-08T08:00', '2030-01-08T13:00', { maxDurationMinutes: 480 }), {});
    assert.equal(check('2030-01-07T08:00', '2030-01-07T08:30').start, 'IN_PAST');
    assert.equal(check('2030-06-04T10:00', '2030-06-04T11:00').start, 'TOO_FAR');
  });

  test('overlap treats touching slots as free', () => {
    const a = { start: '2030-01-08T10:00', end: '2030-01-08T11:00' };
    assert.equal(overlaps(a, { start: '2030-01-08T10:30', end: '2030-01-08T11:30' }), true);
    assert.equal(overlaps(a, { start: '2030-01-08T09:00', end: '2030-01-08T12:00' }), true);
    assert.equal(overlaps(a, { start: '2030-01-08T11:00', end: '2030-01-08T12:00' }), false);
    assert.equal(overlaps(a, { start: '2030-01-08T09:00', end: '2030-01-08T10:00' }), false);
  });

  test('weekly series and date helpers', () => {
    const list = expandWeekly('2030-01-29T10:00', '2030-01-29T11:00', 3);
    assert.deepEqual(list.map((s) => s.start), ['2030-01-29T10:00', '2030-02-05T10:00', '2030-02-12T10:00']);
    assert.equal(addDays('2030-12-31', 1), '2031-01-01');
    assert.equal(startOfWeek('2030-01-10'), '2030-01-07');
    assert.equal(startOfWorkWeek('2030-01-10'), '2030-01-07');
    assert.equal(startOfWorkWeek('2030-01-12'), '2030-01-14'); // Saturday -> next Monday
    assert.equal(startOfWorkWeek('2030-01-13'), '2030-01-14'); // Sunday -> next Monday
  });

  test('statistics count only confirmed bookings', () => {
    const resources = [{ id: 1, name: 'Atlas', type: 'room' }, { id: 2, name: 'Beam', type: 'equipment' }];
    const bookings = [
      { resourceId: 1, userId: 1, start: '2030-01-08T10:00', end: '2030-01-08T11:30', status: 'confirmed' },
      { resourceId: 1, userId: 2, start: '2030-01-09T10:30', end: '2030-01-09T11:00', status: 'confirmed' },
      { resourceId: 2, userId: 2, start: '2030-01-08T10:00', end: '2030-01-08T12:00', status: 'cancelled' },
    ];
    const s = computeStats(bookings, resources);
    assert.deepEqual(s.totals, { bookings: 2, cancelled: 1, hours: 2, activeUsers: 2 });
    assert.equal(s.perResource[0].name, 'Atlas');
    assert.equal(s.perResource[0].hours, 2);
    assert.equal(s.byHour.find((h) => h.hour === 10).count, 2);
    assert.equal(s.byHour.find((h) => h.hour === 11).count, 1);
    assert.equal(s.byWeekday.find((d) => d.day === 2).count, 1);
  });
});

describe('showcase catalogue (front page)', () => {
  const rooms = SEED_RESOURCES.filter((r) => r.type === 'room' && r.active);
  const both = (text) => typeof text?.es === 'string' && text.es.length > 0 && typeof text?.en === 'string' && text.en.length > 0;

  test('every bookable room has a showcase entry, and no entry is left without a room', () => {
    assert.deepEqual(SPACES.map((s) => s.name).sort(), rooms.map((r) => r.name).sort());
    assert.equal(spaceFor(' atlas ').name, 'Atlas');
    assert.equal(spaceFor('Garnet'), undefined); // closed for renovation: not advertised
  });

  test('capacity matches the booking data, and every text exists in both languages', () => {
    for (const space of SPACES) {
      assert.equal(space.capacity, rooms.find((r) => r.name === space.name).capacity, space.name);
      assert.ok(both(space.tagline) && both(space.description), space.name);
      assert.ok(space.area > 0 && space.pricePerHour > 0 && space.photos.length >= 2, space.name);
      for (const f of space.features) assert.ok(en.landing.features[f] && es.landing.features[f], `${space.name}: ${f}`);
    }
  });

  test('every picture has a description, and those on disk have author, licence, source and both sizes', () => {
    const all = [HERO_PHOTO, AUTH_PHOTO, ...SPACES.flatMap((s) => s.photos), ...Object.values(DEVICE_PHOTOS)];
    const dir = path.join(root, '..', 'client', 'public', 'spaces');
    for (const p of all) {
      assert.ok(both(p.alt), JSON.stringify(p));
      if (!p.file) continue;
      assert.match(p.file, /^[a-z0-9-]+$/);
      for (const field of ['author', 'license', 'licenseUrl', 'source']) assert.ok(p[field], `${p.file}: ${field}`);
      assert.match(p.source, /^https:\/\//);
      assert.match(p.licenseUrl, /^https:\/\//);
      for (const width of [800, 1600]) assert.ok(fs.existsSync(path.join(dir, `${p.file}-${width}.jpg`)), `${p.file}-${width}.jpg`);
    }
    const files = all.filter((p) => p.file && !Object.values(DEVICE_PHOTOS).includes(p)).map((p) => p.file); // device photos may be shared (one laptop photo for both laptops)
    assert.equal(new Set(files).size, files.length, 'a picture is used twice');
  });
});

describe('device photos', () => {
  const both = (text) => typeof text?.es === 'string' && text.es.length > 0 && typeof text?.en === 'string' && text.en.length > 0;
  test('keyed by an existing equipment resource and credited, with attribution for CC BY', () => {
    const names = SEED_RESOURCES.filter((r) => r.type === 'equipment').map((r) => r.name);
    for (const [name, p] of Object.entries(DEVICE_PHOTOS)) {
      assert.ok(names.includes(name), `${name} is not an equipment resource`);
      assert.equal(devicePhotoFor(` ${name} `), p);
      assert.match(p.file, /^device-[a-z0-9-]+$/);
      assert.ok(p.author && p.licenseUrl && p.source, name);
      assert.ok(both(p.alt), name);
      if (/^CC BY/.test(p.license)) assert.equal(p.modified, true, 'CC BY photo resized: must say so');
      assert.ok(creditedPhotos().some((c) => c.file === p.file && c.where.split(', ').includes(name)), 'listed in the credits');
    }
    assert.equal(devicePhotoFor('Garnet'), undefined);
  });
  test('CREDITS.md lists every device photo with its author and licence', () => {
    const credits = fs.readFileSync(path.join(root, '..', 'CREDITS.md'), 'utf8');
    for (const p of Object.values(DEVICE_PHOTOS)) {
      for (const w of [800, 1600]) assert.ok(credits.includes(`${p.file}-${w}.jpg`), p.file);
      assert.ok(credits.includes(p.author) && credits.includes(p.license) && credits.includes(p.licenseUrl), p.file);
    }
  });
});

describe('translations', () => {
  const keys = (obj, prefix = '') => Object.entries(obj).flatMap(([k, val]) =>
    (val && typeof val === 'object' ? keys(val, `${prefix}${k}.`) : [`${prefix}${k}`]));
  const has = (dict, key) => typeof key.split('.').reduce((n, p) => (n && typeof n === 'object' ? n[p] : undefined), dict) === 'string';

  test('English and Spanish have exactly the same keys', () => {
    assert.deepEqual(keys(es).sort(), keys(en).sort());
  });

  test('every t(\'...\') key used in the client exists in both languages', () => {
    const files = [];
    const walk = (dir) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (/\.(jsx?|tsx?)$/.test(entry.name) && !full.includes(`${path.sep}i18n${path.sep}`)) files.push(full);
      }
    };
    walk(path.join(root, '..', 'client', 'src'));
    const used = new Set();
    for (const file of files) {
      for (const m of fs.readFileSync(file, 'utf8').matchAll(/\bt\(\s*'([a-zA-Z0-9_.]+)'/g)) used.add(m[1]);
    }
    assert.ok(used.size > 50, `expected many keys, found ${used.size}`);
    const missing = [...used].filter((k) => !has(en, k) || !has(es, k));
    assert.deepEqual(missing, []);
  });

  test('every server error code has a translation', () => {
    const codes = ['VALIDATION_ERROR', 'UNAUTHENTICATED', 'FORBIDDEN', 'NOT_FOUND', 'BOOKING_CONFLICT', 'RATE_LIMITED',
      'RESOURCE_IN_USE', 'CSRF_REJECTED', 'INVALID_CREDENTIALS', 'LAST_ADMIN', 'PAYLOAD_TOO_LARGE',
      'BOOKING_LIMIT', 'BAD_REQUEST', 'MISDIRECTED_REQUEST'];
    for (const code of codes) {
      assert.ok(has(en, `errors.codes.${code}`) && has(es, `errors.codes.${code}`), code);
    }
  });
});

describe('demo store (runs in the browser, tested here with a fake localStorage)', () => {
  const fakeStorage = () => {
    const data = new Map();
    return {
      getItem: (k) => (data.has(k) ? data.get(k) : null),
      setItem: (k, v) => data.set(k, String(v)),
      removeItem: (k) => data.delete(k),
      dump: () => JSON.stringify([...data.entries()]),
    };
  };
  const demoAccount = (role) => SEED_USERS.find((u) => u.role === role && u.active);
  const items = (result) => (Array.isArray(result) ? result : result.items);

  test('password hashes are salted PBKDF2 and verify correctly', async () => {
    const a = await hashPassword('Secret123', 1000);
    const b = await hashPassword('Secret123', 1000);
    assert.notEqual(a, b);
    assert.match(a, /^pbkdf2\$1000\$/);
    assert.equal(await verifyPassword('Secret123', a), true);
    assert.equal(await verifyPassword('Secret124', a), false);
  });

  test('no plain-text password is ever written to storage', async () => {
    const storage = fakeStorage();
    const store = await createLocalStore({ storage, now: () => NOW });
    await store.register({ name: 'Local Person', email: 'local@example.com', password: 'Plain12345' });
    await store.changePassword({ currentPassword: 'Plain12345', newPassword: 'Plain67890' });
    const saved = storage.dump();
    for (const u of SEED_USERS) assert.ok(!saved.includes(`"${u.password}"`), 'seed password stored in clear');
    assert.ok(!saved.includes('Plain12345') && !saved.includes('Plain67890'));
    assert.match(saved, /pbkdf2\$/);
  });

  test('demo login works, wrong passwords get the generic error, and the session survives a reload', async () => {
    const storage = fakeStorage();
    const store = await createLocalStore({ storage, now: () => NOW });
    const member = demoAccount('member');
    await assert.rejects(store.login({ email: member.email, password: 'Wrong1234' }), { code: 'INVALID_CREDENTIALS' });
    await assert.rejects(store.login({ email: 'nobody@example.com', password: 'Wrong1234' }), { code: 'INVALID_CREDENTIALS' });
    const user = await store.login({ email: member.email, password: member.password });
    assert.equal(user.role, 'member');
    assert.equal(user.passwordHash, undefined);
    const reloaded = await createLocalStore({ storage, now: () => NOW });
    assert.equal((await reloaded.me()).email, member.email);
    await reloaded.logout();
    assert.equal(await reloaded.me(), null);
  });

  test('the same conflict and permission rules apply as on the server', async () => {
    const storage = fakeStorage();
    const store = await createLocalStore({ storage, now: () => NOW });
    const member = demoAccount('member');
    await store.login({ email: member.email, password: member.password });
    const resources = items(await store.listResources());
    const room = resources.find((r) => r.type === 'room' && r.active !== false);
    const free = items(await store.availability({ start: '2030-03-05T10:00', end: '2030-03-05T11:00', type: 'room' }));
    const target = free.find((r) => r.available !== false) ?? room;
    const slotInput = { resourceId: target.id ?? target.resource?.id, title: 'Unit test', start: '2030-03-05T10:00', end: '2030-03-05T11:00' };
    await store.createBooking(slotInput);
    await assert.rejects(store.createBooking({ ...slotInput, start: '2030-03-05T10:30', end: '2030-03-05T11:30' }), { code: 'BOOKING_CONFLICT' });
    await assert.rejects(store.adminUsers(), { code: 'FORBIDDEN' });
    await store.logout();
    await assert.rejects(store.createBooking(slotInput), { code: 'UNAUTHENTICATED' });
  });

  test('login is rate limited after 5 failures', async () => {
    const store = await createLocalStore({ storage: fakeStorage(), now: () => NOW });
    const member = demoAccount('member');
    for (let i = 0; i < 5; i += 1) {
      await assert.rejects(store.login({ email: member.email, password: 'Wrong1234' }), { code: 'INVALID_CREDENTIALS' });
    }
    await assert.rejects(store.login({ email: member.email, password: member.password }), { code: 'RATE_LIMITED' });
  });
});

describe('audit log labels, plurals and demo text', () => {
  const srcDir = path.join(root, '..');
  const sources = ['shared/service.js', 'server/src/routes/auth.js', 'server/src/seed.js', 'client/src/api/localStore.js']
    .map((f) => fs.readFileSync(path.join(srcDir, f), 'utf8')).join('\n');
  const actions = new Set([
    ...[...sources.matchAll(/audit\(\s*[^,]+,\s*'([a-z_]+\.[a-z_]+)'/g)].map((m) => m[1]),
    ...[...sources.matchAll(/'(system\.seeded)'/g)].map((m) => m[1]),
  ]);

  test('every audit action the code can write is found', () => {
    assert.ok(actions.size >= 12, `found ${[...actions].join(', ')}`);
    assert.ok(actions.has('auth.login') && actions.has('auth.login_failed') && actions.has('system.seeded'));
  });

  test('no audit action renders a raw translation key, in either language', () => {
    for (const lang of ['en', 'es']) {
      for (const action of actions) {
        const text = translate(lang, `admin.actions.${action}`);
        assert.ok(text && !text.startsWith('admin.actions.') && !text.includes('.'), `${lang}: ${action} -> ${text}`);
      }
    }
    assert.notEqual(translate('es', 'admin.actions.auth.login'), translate('en', 'admin.actions.auth.login'));
  });

  test('plurals: 1 person / 5 people, 1 persona / 5 personas', () => {
    assert.equal(translate('en', 'common.people', { n: 1 }), '1 person');
    assert.equal(translate('en', 'common.people', { n: 5 }), '5 people');
    assert.equal(translate('es', 'common.people', { n: 1 }), '1 persona');
    assert.equal(translate('es', 'common.people', { n: 5 }), '5 personas');
    assert.equal(translate('es', 'admin.chartBookings', { n: 1 }), '1 reserva');
    assert.equal(translate('en', 'admin.chartBookings', { n: 0 }), '0 bookings');
    assert.match(translate('es', 'admin.userDeactivated', { n: 1 }), /1 reserva cancelada/);
  });

  test('every demo resource and booking text has a Spanish version', () => {
    const missing = [];
    for (const r of SEED_RESOURCES) {
      for (const text of [r.location, r.description]) if (seedText('es', text) === text) missing.push(text);
      if (r.type === 'equipment' && seedText('es', r.name) === r.name) missing.push(r.name);
      for (const tag of r.tags) if (!Object.hasOwn(TAGS_TEXT_ES, tag)) missing.push(`tag:${tag}`);
    }
    const bookingTexts = new Set(buildSeedBookings(NOW).flatMap((b) => [b.title, b.notes].filter(Boolean)));
    for (const text of bookingTexts) if (!Object.hasOwn(SEED_TEXT_ES, text)) missing.push(text);
    assert.deepEqual(missing, []);
    assert.equal(seedText('en', 'Client call'), 'Client call');
    assert.equal(seedText('es', 'Something typed by a person'), 'Something typed by a person');
  });
});
