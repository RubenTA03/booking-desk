// Store that keeps everything in the browser (localStorage). Used by the online demo, where there is no server.
// It runs the SAME shared service as the server (validation, permissions, conflict detection, audit log),
// with an in-memory repository that is saved to localStorage after every successful transaction.
import { createService, publicUser, ServiceError } from '../../../shared/service.js';
import { SEED_USERS, SEED_RESOURCES, buildSeedBookings } from '../../../shared/seed.js';
import { ApiError } from './errors.js';

const DATA_KEY = 'bookingdesk.demo.v2';
const SESSION_KEY = 'bookingdesk.demo.session';
const PBKDF2_ITERATIONS = 100000;

// ---------- password hashing with the Web Crypto API (PBKDF2-SHA-256 + random salt) ----------
const toB64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const fromB64 = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

async function pbkdf2(password, salt, iterations) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  return crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256);
}

export async function hashPassword(password, iterations = PBKDF2_ITERATIONS) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2$${iterations}$${toB64(salt)}$${toB64(await pbkdf2(password, salt, iterations))}`;
}

export async function verifyPassword(password, stored) {
  const [kind, iterations, salt, hash] = String(stored).split('$');
  if (kind !== 'pbkdf2') return false;
  const actual = new Uint8Array(await pbkdf2(password, fromB64(salt), Number(iterations)));
  const expected = fromB64(hash);
  let diff = actual.length ^ expected.length;
  for (let i = 0; i < Math.min(actual.length, expected.length); i += 1) diff |= actual[i] ^ expected[i];
  return diff === 0;
}

// ---------- in-memory repository with atomic transactions ----------
function createMemoryRepo(initial, persist) {
  let state = initial;
  let depth = 0;
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const byId = (list, id) => list.find((x) => x.id === id);
  const nextId = (kind) => {
    state.seq[kind] += 1;
    return state.seq[kind];
  };
  const out = (x) => (x ? clone(x) : undefined); // callers never get references into the state

  return {
    get state() { return state; },
    transaction(fn) {
      if (depth > 0) return fn();
      const snapshot = clone(state);
      depth += 1;
      try {
        const result = fn();
        persist(state);
        return result;
      } catch (err) {
        state = snapshot; // roll back every change made inside fn
        throw err;
      } finally {
        depth -= 1;
      }
    },
    userById: (id) => out(byId(state.users, id)),
    userByEmail: (email) => out(state.users.find((u) => u.email.toLowerCase() === String(email).toLowerCase())),
    listUsers: () => clone(state.users),
    insertUser(u) {
      const user = { ...u, id: nextId('users') };
      state.users.push(user);
      return out(user);
    },
    updateUser(id, patch) {
      Object.assign(byId(state.users, id), patch);
      return out(byId(state.users, id));
    },
    resourceById: (id) => out(byId(state.resources, id)),
    resourceByName: (name) => out(state.resources.find((r) => r.name.toLowerCase() === String(name).toLowerCase())),
    listResources: () => clone(state.resources),
    insertResource(r) {
      const resource = { description: '', tags: [], active: true, ...r, id: nextId('resources') };
      state.resources.push(resource);
      return out(resource);
    },
    updateResource(id, patch) {
      Object.assign(byId(state.resources, id), patch);
      return out(byId(state.resources, id));
    },
    deleteResource(id) {
      state.resources = state.resources.filter((r) => r.id !== id);
    },
    bookingById: (id) => out(byId(state.bookings, id)),
    insertBooking(b) {
      // Same guarantee as the SQLite trigger: never store two overlapping confirmed bookings.
      if (b.status === 'confirmed' && state.bookings.some((x) => x.resourceId === b.resourceId && x.status === 'confirmed' && x.start < b.end && b.start < x.end)) {
        throw new ServiceError(409, 'BOOKING_CONFLICT', 'This resource is already booked at that time.');
      }
      const booking = { cancelledAt: null, ...b, id: nextId('bookings') };
      state.bookings.push(booking);
      return out(booking);
    },
    updateBooking(id, patch) {
      Object.assign(byId(state.bookings, id), patch);
      return out(byId(state.bookings, id));
    },
    queryBookings({ resourceId, userId, status, seriesId, from, to } = {}) {
      return clone(state.bookings
        .filter((b) => (resourceId === undefined || b.resourceId === resourceId)
          && (userId === undefined || b.userId === userId)
          && (status === undefined || b.status === status)
          && (seriesId === undefined || b.seriesId === seriesId)
          && (to === undefined || b.start < to)
          && (from === undefined || b.end > from))
        .sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : a.id - b.id)));
    },
    insertAudit(e) {
      state.audit.push({ ...e, id: nextId('audit') });
      if (state.audit.length > 500) state.audit.splice(0, state.audit.length - 500);
    },
    listAudit: ({ limit, offset }) => clone(state.audit.slice().reverse().slice(offset, offset + limit)),
    countAudit: () => state.audit.length,
  };
}

async function buildDemoState(now) {
  const stamp = new Date(now).toISOString();
  const users = await Promise.all(SEED_USERS.map(async (u, i) => ({
    id: i + 1, name: u.name, email: u.email, role: u.role, active: u.active, createdAt: stamp,
    passwordHash: await hashPassword(u.password),
  })));
  const resources = SEED_RESOURCES.map((r, i) => ({ ...r, id: i + 1 }));
  const bookings = buildSeedBookings(now).map((b, i) => ({
    id: i + 1, resourceId: b.resourceIndex + 1, userId: b.userIndex + 1, title: b.title, notes: b.notes,
    start: b.start, end: b.end, status: b.status, seriesId: b.series ?? null,
    createdAt: stamp, updatedAt: stamp, cancelledAt: b.status === 'cancelled' ? stamp : null,
  }));
  const audit = [{ id: 1, at: stamp, actorId: null, actorName: 'system', action: 'system.seeded', targetType: null, targetId: null, details: { users: users.length, resources: resources.length, bookings: bookings.length } }];
  return { version: 1, users, resources, bookings, audit, seq: { users: users.length, resources: resources.length, bookings: bookings.length, audit: 1 } };
}

/**
 * Creates the local store. `storage` is window.localStorage in the browser (any object with
 * getItem/setItem/removeItem works, which is how the tests run it in Node).
 */
export async function createLocalStore({ storage, now = () => new Date() }) {
  const saved = storage.getItem(DATA_KEY);
  let initial = null;
  try {
    initial = saved ? JSON.parse(saved) : null;
  } catch {
    initial = null; // damaged or hand-edited data: start again from the sample data instead of crashing
  }
  if (!initial || initial.version !== 1 || !Array.isArray(initial.users) || !Array.isArray(initial.bookings)) {
    initial = await buildDemoState(now());
    storage.setItem(DATA_KEY, JSON.stringify(initial));
  }
  const repo = createMemoryRepo(initial, (state) => storage.setItem(DATA_KEY, JSON.stringify(state)));
  const service = createService({ repo, now });
  const failures = new Map(); // simple login rate limit, like the server: 5 failures -> wait 15 minutes

  const currentUser = () => {
    const id = Number(storage.getItem(SESSION_KEY));
    const user = id ? repo.userById(id) : null;
    return user && user.active ? user : null;
  };
  // Runs a service call and converts its errors into the same ApiError the remote store throws.
  const call = async (fn) => {
    try {
      return await fn();
    } catch (err) {
      if (err instanceof ServiceError) throw new ApiError(err.status, err.code, err.message, err.details);
      throw err;
    }
  };
  const me = () => currentUser();

  return {
    mode: 'local',
    me: async () => publicUser(currentUser()),
    login: (input) => call(async () => {
      const { email, password } = service.validateLogin(input);
      const f = failures.get(email);
      if (f && f.count >= 5 && f.until > Date.now()) {
        throw new ServiceError(429, 'RATE_LIMITED', 'Too many failed attempts.', { retryAfterSeconds: Math.ceil((f.until - Date.now()) / 1000) });
      }
      const user = service.findUserByEmail(email);
      const ok = user ? await verifyPassword(password, user.passwordHash) : false;
      if (!ok || !user.active) {
        const next = { count: (f && f.until > Date.now() ? f.count : 0) + 1, until: Date.now() + 15 * 60 * 1000 };
        failures.set(email, next);
        repo.transaction(() => service.audit(null, 'auth.login_failed', 'user', user?.id ?? null, { email }));
        throw new ServiceError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.');
      }
      failures.delete(email);
      service.recordLogin(user);
      storage.setItem(SESSION_KEY, String(user.id));
      return publicUser(user);
    }),
    register: (input) => call(async () => {
      const values = service.validateRegistration(input);
      const user = service.registerUser({ name: values.name, email: values.email, passwordHash: await hashPassword(values.password) });
      storage.setItem(SESSION_KEY, String(user.id));
      return user;
    }),
    logout: async () => storage.removeItem(SESSION_KEY),
    updateProfile: (input) => call(() => service.updateProfile(me(), input)),
    changePassword: (input) => call(async () => {
      const actor = me();
      const values = service.validatePasswordChange(actor, input);
      if (!(await verifyPassword(values.currentPassword, actor.passwordHash))) {
        throw new ServiceError(400, 'VALIDATION_ERROR', 'The current password is incorrect.', { fields: { currentPassword: 'WRONG_PASSWORD' } });
      }
      service.setPasswordHash(actor, await hashPassword(values.newPassword));
      return { ok: true };
    }),

    listResources: (params) => call(() => service.listResources(me(), params)),
    getResource: (id) => call(() => service.getResource(me(), id)),
    createResource: (input) => call(() => service.createResource(me(), input)),
    updateResource: (id, input) => call(() => service.updateResource(me(), id, input)),
    deleteResource: (id) => call(() => service.deleteResource(me(), id)),
    availability: (params) => call(() => service.availability(me(), params)),

    calendar: (params) => call(() => service.listBookings(me(), params)),
    myBookings: (scope) => call(() => service.myBookings(me(), { scope })),
    getBooking: (id) => call(() => service.getBooking(me(), id)),
    createBooking: (input) => call(() => service.createBooking(me(), input)),
    updateBooking: (id, input) => call(() => service.updateBooking(me(), id, input)),
    cancelBooking: (id, { series = false } = {}) => call(() => service.cancelBooking(me(), id, { series })),

    adminUsers: () => call(() => service.listUsers(me())),
    updateUser: (id, input) => call(() => ({ ...service.updateUser(me(), id, input) })),
    adminBookings: (params) => call(() => service.adminBookings(me(), params)),
    stats: (params) => call(() => service.stats(me(), params)),
    audit: (params) => call(() => service.auditLog(me(), params)),

    /** Demo only: forget every change and load the sample data again. */
    async resetDemo() {
      storage.removeItem(DATA_KEY);
      storage.removeItem(SESSION_KEY);
    },
  };
}
