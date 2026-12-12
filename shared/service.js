// The application logic ("service layer"), shared by the server and the browser demo.
//
// It never touches SQL or localStorage directly: it talks to a *repository* object that knows how to
// read and write records. The server passes a SQLite repository, the demo passes a localStorage one.
// Every method receives the `actor` (the logged-in user, or null) and checks permissions itself,
// so the rules cannot be skipped by calling the API directly.
//
// Repository contract (all synchronous):
//   transaction(fn)                       run fn atomically (all writes or none)
//   userById(id) userByEmail(email) listUsers() insertUser(u) updateUser(id, patch)
//   resourceById(id) resourceByName(name) listResources() insertResource(r) updateResource(id, patch) deleteResource(id)
//   bookingById(id) insertBooking(b) updateBooking(id, patch) queryBookings(filter)
//   insertAudit(entry) listAudit({ limit, offset }) countAudit()

import { OFFICE, validateSlot, overlaps, expandWeekly, toLocal, datePart, addDays, isValidDate, computeStats } from './rules.js';
import * as v from './validate.js';

export class ServiceError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.name = 'ServiceError';
    this.status = status;
    this.code = code;
    if (details !== undefined) this.details = details;
  }
}

const fail = {
  validation: (fields, message = 'Some fields are not valid.') => new ServiceError(400, 'VALIDATION_ERROR', message, { fields }),
  auth: () => new ServiceError(401, 'UNAUTHENTICATED', 'You need to log in.'),
  forbidden: (message = 'You do not have permission to do this.') => new ServiceError(403, 'FORBIDDEN', message),
  notFound: (what = 'Item') => new ServiceError(404, 'NOT_FOUND', `${what} not found.`),
};

/** The user object that is safe to send to a browser (never includes the password hash). */
export function publicUser(u) {
  if (!u) return null;
  return { id: u.id, name: u.name, email: u.email, role: u.role, active: u.active, createdAt: u.createdAt };
}

export function createService({ repo, now = () => new Date() }) {
  const nowLocal = () => toLocal(now());
  const today = () => datePart(nowLocal());

  // ---------- helpers ----------
  function requireUser(actor) {
    if (!actor || !actor.active) throw fail.auth();
    return actor;
  }
  function requireAdmin(actor) {
    requireUser(actor);
    if (actor.role !== 'admin') throw fail.forbidden('Only administrators can do this.');
    return actor;
  }
  function audit(actor, action, targetType, targetId, details = {}) {
    repo.insertAudit({
      at: new Date(now()).toISOString(),
      actorId: actor ? actor.id : null,
      actorName: actor ? actor.name : null,
      action,
      targetType,
      targetId: targetId ?? null,
      details,
    });
  }
  function idParam(value, what) {
    const r = v.integer(value, { min: 1, required: true });
    if (r.error) throw fail.notFound(what);
    return r.value;
  }
  function body(input) {
    if (!v.isPlainObject(input)) throw fail.validation({ body: 'INVALID_TYPE' }, 'The request body must be a JSON object.');
    return input;
  }
  function decorate(bookings) {
    const users = new Map(repo.listUsers().map((u) => [u.id, u]));
    const resources = new Map(repo.listResources().map((r) => [r.id, r]));
    return bookings.map((b) => ({
      ...b,
      userName: users.get(b.userId)?.name ?? '?',
      resourceName: resources.get(b.resourceId)?.name ?? '?',
      resourceType: resources.get(b.resourceId)?.type ?? '?',
    }));
  }
  function dateRange(query, { defaultFrom, defaultTo, maxDays }) {
    const from = query.from ?? defaultFrom;
    const to = query.to ?? defaultTo;
    const fields = {};
    if (!isValidDate(from)) fields.from = 'INVALID_DATE';
    if (!isValidDate(to)) fields.to = 'INVALID_DATE';
    if (!fields.from && !fields.to) {
      if (to < from) fields.to = 'END_BEFORE_START';
      else if (addDays(from, maxDays) < to) fields.to = 'RANGE_TOO_LONG';
    }
    if (Object.keys(fields).length) throw fail.validation(fields);
    // "to" is inclusive for the user, so the query runs until the start of the next day.
    return { from, to, fromLocal: `${from}T00:00`, toLocal: `${addDays(to, 1)}T00:00` };
  }
  function findConflicts(resourceId, slot, excludeIds = []) {
    return repo
      .queryBookings({ resourceId, status: 'confirmed', from: slot.start, to: slot.end })
      .filter((b) => !excludeIds.includes(b.id) && overlaps(b, slot));
  }

  // ---------- users & profile ----------
  function validateRegistration(input) {
    body(input);
    const r = v.collect({
      name: () => v.text(input.name, { required: true, min: 2, max: 60 }),
      email: () => v.email(input.email),
      password: () => v.password(input.password),
    });
    if (!r.ok) throw fail.validation(r.errors);
    if (repo.userByEmail(r.values.email)) throw fail.validation({ email: 'EMAIL_TAKEN' }, 'This email is already registered.');
    return r.values;
  }

  /** Creates a member account. The caller hashes the password first (scrypt on the server, PBKDF2 in the demo). */
  function registerUser({ name, email, passwordHash }) {
    return repo.transaction(() => {
      if (repo.userByEmail(email)) throw fail.validation({ email: 'EMAIL_TAKEN' }, 'This email is already registered.');
      const user = repo.insertUser({ name, email, passwordHash, role: 'member', active: true, createdAt: new Date(now()).toISOString() });
      audit(user, 'auth.register', 'user', user.id, { email });
      return publicUser(user);
    });
  }

  function validateLogin(input) {
    body(input);
    const r = v.collect({
      email: () => v.email(input.email),
      password: () => v.text(input.password, { required: true, max: 128, trim: false }),
    });
    if (!r.ok) throw fail.validation(r.errors);
    return r.values;
  }

  function updateProfile(actor, input) {
    requireUser(actor);
    body(input);
    const r = v.collect({ name: () => v.text(input.name, { required: true, min: 2, max: 60 }) });
    if (!r.ok) throw fail.validation(r.errors);
    return repo.transaction(() => {
      const user = repo.updateUser(actor.id, { name: r.values.name });
      audit(actor, 'profile.updated', 'user', actor.id, { name: r.values.name });
      return publicUser(user);
    });
  }

  function validatePasswordChange(actor, input) {
    requireUser(actor);
    body(input);
    const r = v.collect({
      currentPassword: () => v.text(input.currentPassword, { required: true, max: 128, trim: false }),
      newPassword: () => v.password(input.newPassword),
    });
    if (!r.ok) throw fail.validation(r.errors);
    if (r.values.currentPassword === r.values.newPassword) throw fail.validation({ newPassword: 'SAME_PASSWORD' });
    return r.values;
  }

  /** Stores a new hash. With { silent: true } (hash upgrade at login, same password) nothing is audited. */
  function setPasswordHash(actor, passwordHash, { silent = false } = {}) {
    requireUser(actor);
    repo.transaction(() => {
      repo.updateUser(actor.id, { passwordHash });
      if (!silent) audit(actor, 'auth.password_changed', 'user', actor.id);
    });
  }

  function recordLogin(user) {
    repo.transaction(() => audit(user, 'auth.login', 'user', user.id));
  }

  // ---------- resources ----------
  function resourceInput(input, { partial }) {
    body(input);
    const req = !partial;
    const has = (k) => !partial || input[k] !== undefined;
    const checks = {};
    if (has('name')) checks.name = () => v.text(input.name, { required: true, min: 2, max: 60 });
    if (has('type')) checks.type = () => v.oneOf(input.type, ['room', 'equipment'], { required: true });
    if (has('capacity')) checks.capacity = () => v.integer(input.capacity, { min: 1, max: 500, required: req && input.type !== 'equipment' });
    if (has('location')) checks.location = () => v.text(input.location, { required: true, min: 2, max: 80 });
    if (has('description')) checks.description = () => v.text(input.description, { max: 300 });
    if (has('tags')) checks.tags = () => v.tags(input.tags);
    if (has('maxDurationMinutes')) {
      checks.maxDurationMinutes = () => {
        const r = v.integer(input.maxDurationMinutes, { min: 15, max: (OFFICE.closeHour - OFFICE.openHour) * 60, required: req });
        if (!r.error && r.value % OFFICE.slotMinutes !== 0) return { error: 'NOT_ALIGNED' };
        return r;
      };
    }
    if (has('active')) checks.active = () => v.bool(input.active); // optional: new resources start active
    const r = v.collect(checks);
    if (!r.ok) throw fail.validation(r.errors);
    return r.values;
  }

  function listResources(actor, query = {}) {
    requireUser(actor);
    const includeInactive = query.includeInactive === 'true' || query.includeInactive === true;
    if (includeInactive && actor.role !== 'admin') throw fail.forbidden();
    const type = v.oneOf(query.type, ['room', 'equipment']);
    if (type.error) throw fail.validation({ type: type.error });
    const q = typeof query.q === 'string' ? query.q.trim().toLowerCase().slice(0, 60) : '';
    return repo
      .listResources()
      .filter((r) => includeInactive || r.active)
      .filter((r) => !type.value || r.type === type.value)
      .filter((r) => !q || [r.name, r.location, r.description, ...r.tags].join(' ').toLowerCase().includes(q))
      .sort((a, b) => a.type.localeCompare(b.type) || a.name.localeCompare(b.name));
  }

  function getResource(actor, id) {
    requireUser(actor);
    const r = repo.resourceById(idParam(id, 'Resource'));
    if (!r || (!r.active && actor.role !== 'admin')) throw fail.notFound('Resource');
    return r;
  }

  function createResource(actor, input) {
    requireAdmin(actor);
    const values = resourceInput(input, { partial: false });
    if (values.type === 'equipment') values.capacity = values.capacity ?? 1;
    return repo.transaction(() => {
      if (repo.resourceByName(values.name)) throw fail.validation({ name: 'NAME_TAKEN' });
      const created = repo.insertResource({ description: '', tags: [], active: true, ...values });
      audit(actor, 'resource.created', 'resource', created.id, { name: created.name });
      return created;
    });
  }

  function updateResource(actor, id, input) {
    requireAdmin(actor);
    const rid = idParam(id, 'Resource');
    const values = resourceInput(input, { partial: true });
    return repo.transaction(() => {
      const current = repo.resourceById(rid);
      if (!current) throw fail.notFound('Resource');
      if (values.name) {
        const same = repo.resourceByName(values.name);
        if (same && same.id !== rid) throw fail.validation({ name: 'NAME_TAKEN' });
      }
      const updated = repo.updateResource(rid, values);
      audit(actor, 'resource.updated', 'resource', rid, { name: updated.name, changes: Object.keys(values) });
      return updated;
    });
  }

  function deleteResource(actor, id) {
    requireAdmin(actor);
    const rid = idParam(id, 'Resource');
    return repo.transaction(() => {
      const current = repo.resourceById(rid);
      if (!current) throw fail.notFound('Resource');
      if (repo.queryBookings({ resourceId: rid }).length > 0) {
        throw new ServiceError(409, 'RESOURCE_IN_USE', 'This resource has bookings. Deactivate it instead of deleting it.');
      }
      repo.deleteResource(rid);
      audit(actor, 'resource.deleted', 'resource', rid, { name: current.name });
      return { deleted: true };
    });
  }

  /** Which active resources are free for a slot, with optional filters. */
  function availability(actor, query = {}) {
    requireUser(actor);
    const slot = { start: query.start, end: query.end };
    const fields = validateSlot(slot, { maxDurationMinutes: 600 }, now());
    const f = v.collect({
      type: () => v.oneOf(query.type, ['room', 'equipment']),
      minCapacity: () => v.integer(query.minCapacity, { min: 1, max: 500 }),
      tag: () => v.text(query.tag, { max: 24 }),
    });
    Object.assign(fields, f.errors);
    if (Object.keys(fields).length) throw fail.validation(fields);
    const tag = (f.values.tag || '').toLowerCase();
    return listResources(actor, { type: f.values.type })
      .filter((r) => !f.values.minCapacity || r.capacity >= f.values.minCapacity)
      .filter((r) => !tag || r.tags.includes(tag))
      .map((r) => {
        const conflicts = findConflicts(r.id, slot);
        const rules = validateSlot(slot, r, now());
        const tooLong = rules.end === 'TOO_LONG';
        return { ...r, available: conflicts.length === 0 && !tooLong, reason: conflicts.length ? 'BOOKED' : tooLong ? 'TOO_LONG' : null };
      })
      .sort((a, b) => Number(b.available) - Number(a.available) || a.capacity - b.capacity || a.name.localeCompare(b.name));
  }

  // ---------- bookings ----------
  function bookingText(input, { partial }) {
    const checks = {};
    if (!partial || input.title !== undefined) checks.title = () => v.text(input.title, { required: true, min: 2, max: 80 });
    if (!partial || input.notes !== undefined) checks.notes = () => v.text(input.notes, { max: 500 });
    return checks;
  }

  /** Bookings of one resource between two dates: used by the calendar (day/week views). */
  function listBookings(actor, query = {}) {
    requireUser(actor);
    const resource = getResource(actor, query.resourceId);
    const range = dateRange(query, { defaultFrom: today(), defaultTo: today(), maxDays: 42 });
    const list = repo.queryBookings({ resourceId: resource.id, status: 'confirmed', from: range.fromLocal, to: range.toLocal });
    // The calendar needs to show who holds a slot, but the notes are private: only the owner and admins get them.
    return decorate(list).map((b) => {
      const mine = b.userId === actor.id;
      return { ...b, notes: mine || actor.role === 'admin' ? b.notes : '', mine };
    });
  }

  function myBookings(actor, query = {}) {
    requireUser(actor);
    const scope = v.oneOf(query.scope ?? 'upcoming', ['upcoming', 'past', 'cancelled']);
    if (scope.error) throw fail.validation({ scope: scope.error });
    const n = nowLocal();
    let list = repo.queryBookings({ userId: actor.id });
    if (scope.value === 'cancelled') list = list.filter((b) => b.status === 'cancelled');
    else if (scope.value === 'upcoming') list = list.filter((b) => b.status === 'confirmed' && b.end > n);
    else list = list.filter((b) => b.status === 'confirmed' && b.end <= n).reverse();
    return decorate(list);
  }

  function getBooking(actor, id) {
    requireUser(actor);
    const b = repo.bookingById(idParam(id, 'Booking'));
    if (!b) throw fail.notFound('Booking');
    if (b.userId !== actor.id && actor.role !== 'admin') throw fail.notFound('Booking');
    return decorate([b])[0];
  }

  function createBooking(actor, input) {
    requireUser(actor);
    body(input);
    const r = v.collect({
      resourceId: () => v.integer(input.resourceId, { min: 1, required: true }),
      repeatWeeks: () => v.integer(input.repeatWeeks, { min: 1, max: OFFICE.maxRepeatWeeks }),
      ...bookingText(input, { partial: false }),
    });
    if (!r.ok) throw fail.validation(r.errors);
    const occurrences = r.values.repeatWeeks ?? 1;

    // Everything below runs inside one transaction: the conflict check and the insert are atomic,
    // so two people pressing "Book" at the same moment cannot both get the same slot.
    return repo.transaction(() => {
      const resource = repo.resourceById(r.values.resourceId);
      if (!resource) throw fail.validation({ resourceId: 'NOT_FOUND' });
      if (!resource.active) throw fail.validation({ resourceId: 'RESOURCE_INACTIVE' }, 'This resource is not available for booking.');
      const slotErrors = validateSlot({ start: input.start, end: input.end }, resource, now());
      if (Object.keys(slotErrors).length) throw fail.validation(slotErrors, 'The selected time is not allowed.');

      // Fair use: without a cap, one member could fill every slot of every room for 90 days
      // (12-week series in a loop). Administrators are exempt.
      if (actor.role !== 'admin') {
        const limit = OFFICE.maxUpcomingPerUser;
        const upcoming = repo.queryBookings({ userId: actor.id, status: 'confirmed', from: nowLocal(), to: '9999-12-31T23:59' }).length;
        if (upcoming + occurrences > limit) {
          throw new ServiceError(409, 'BOOKING_LIMIT', `Members can hold at most ${limit} upcoming bookings.`, { limit, upcoming });
        }
      }

      const slots = expandWeekly(input.start, input.end, occurrences);
      const conflicts = [];
      slots.forEach((slot, index) => {
        if (index > 0) {
          const e = validateSlot(slot, resource, now());
          if (Object.keys(e).length) conflicts.push({ start: slot.start, end: slot.end, reason: Object.values(e)[0] });
        }
        for (const c of findConflicts(resource.id, slot)) conflicts.push({ start: c.start, end: c.end, reason: 'BOOKED', bookingId: c.id });
      });
      if (conflicts.length) {
        throw new ServiceError(409, 'BOOKING_CONFLICT', occurrences > 1
          ? 'Some dates of the series are not available. Nothing was booked.'
          : 'This resource is already booked at that time.', { conflicts });
      }

      const stamp = new Date(now()).toISOString();
      const seriesId = occurrences > 1 ? `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}` : null;
      const created = slots.map((slot) => repo.insertBooking({
        resourceId: resource.id,
        userId: actor.id,
        title: r.values.title,
        notes: r.values.notes ?? '',
        start: slot.start,
        end: slot.end,
        status: 'confirmed',
        seriesId,
        createdAt: stamp,
        updatedAt: stamp,
      }));
      audit(actor, 'booking.created', 'booking', created[0].id, {
        resource: resource.name, start: input.start, end: input.end, occurrences,
      });
      return decorate(created);
    });
  }

  function updateBooking(actor, id, input) {
    requireUser(actor);
    body(input);
    const bid = idParam(id, 'Booking');
    const r = v.collect({
      resourceId: () => v.integer(input.resourceId, { min: 1 }),
      ...bookingText(input, { partial: true }),
    });
    if (!r.ok) throw fail.validation(r.errors);

    return repo.transaction(() => {
      const current = repo.bookingById(bid);
      if (!current || (current.userId !== actor.id && actor.role !== 'admin')) throw fail.notFound('Booking');
      if (current.status !== 'confirmed') throw new ServiceError(409, 'BOOKING_CANCELLED', 'Cancelled bookings cannot be changed.');
      if (current.start <= nowLocal()) throw new ServiceError(409, 'BOOKING_STARTED', 'Bookings that already started cannot be changed.');

      const next = {
        resourceId: r.values.resourceId ?? current.resourceId,
        start: input.start ?? current.start,
        end: input.end ?? current.end,
      };
      const resource = repo.resourceById(next.resourceId);
      if (!resource) throw fail.validation({ resourceId: 'NOT_FOUND' });
      if (!resource.active) throw fail.validation({ resourceId: 'RESOURCE_INACTIVE' });
      const slotErrors = validateSlot(next, resource, now());
      if (Object.keys(slotErrors).length) throw fail.validation(slotErrors, 'The selected time is not allowed.');
      const conflicts = findConflicts(resource.id, next, [bid]);
      if (conflicts.length) {
        throw new ServiceError(409, 'BOOKING_CONFLICT', 'This resource is already booked at that time.', {
          conflicts: conflicts.map((c) => ({ start: c.start, end: c.end, reason: 'BOOKED', bookingId: c.id })),
        });
      }
      const patch = { ...next, updatedAt: new Date(now()).toISOString() };
      if (r.values.title !== undefined) patch.title = r.values.title;
      if (r.values.notes !== undefined) patch.notes = r.values.notes;
      const updated = repo.updateBooking(bid, patch);
      audit(actor, 'booking.updated', 'booking', bid, {
        resource: resource.name, start: updated.start, end: updated.end, owner: current.userId === actor.id ? undefined : current.userId,
      });
      return decorate([updated])[0];
    });
  }

  /** Cancels one booking, or with { series: true } every future occurrence of its weekly series. */
  function cancelBooking(actor, id, { series = false } = {}) {
    requireUser(actor);
    const bid = idParam(id, 'Booking');
    return repo.transaction(() => {
      const current = repo.bookingById(bid);
      if (!current || (current.userId !== actor.id && actor.role !== 'admin')) throw fail.notFound('Booking');
      if (current.status !== 'confirmed') throw new ServiceError(409, 'BOOKING_CANCELLED', 'This booking is already cancelled.');
      const n = nowLocal();
      if (current.end <= n) throw new ServiceError(409, 'BOOKING_FINISHED', 'Past bookings cannot be cancelled.');

      let targets = [current];
      if (series && current.seriesId) {
        targets = repo.queryBookings({ seriesId: current.seriesId, status: 'confirmed' }).filter((b) => b.start >= current.start || b.id === bid);
      }
      const stamp = new Date(now()).toISOString();
      for (const b of targets) repo.updateBooking(b.id, { status: 'cancelled', cancelledAt: stamp, updatedAt: stamp });
      const resource = repo.resourceById(current.resourceId);
      audit(actor, 'booking.cancelled', 'booking', bid, {
        resource: resource?.name, start: current.start, count: targets.length,
        owner: current.userId === actor.id ? undefined : current.userId,
      });
      return { cancelled: targets.map((b) => b.id) };
    });
  }

  // ---------- admin ----------
  function listUsers(actor) {
    requireAdmin(actor);
    const upcoming = repo.queryBookings({ status: 'confirmed', from: nowLocal(), to: '9999-12-31T23:59' });
    return repo
      .listUsers()
      .map((u) => ({ ...publicUser(u), upcomingBookings: upcoming.filter((b) => b.userId === u.id).length }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  function updateUser(actor, id, input) {
    requireAdmin(actor);
    body(input);
    const uid = idParam(id, 'User');
    const r = v.collect({
      role: () => v.oneOf(input.role, ['admin', 'member']),
      active: () => v.bool(input.active),
    });
    if (!r.ok) throw fail.validation(r.errors);
    if (uid === actor.id) throw fail.forbidden('You cannot change your own role or status.');

    return repo.transaction(() => {
      const target = repo.userById(uid);
      if (!target) throw fail.notFound('User');
      const patch = {};
      if (r.values.role !== undefined && r.values.role !== target.role) patch.role = r.values.role;
      if (r.values.active !== undefined && r.values.active !== target.active) patch.active = r.values.active;
      // Never leave the organisation without an active administrator.
      const losesAdmin = target.role === 'admin' && target.active && (patch.role === 'member' || patch.active === false);
      if (losesAdmin && repo.listUsers().filter((u) => u.role === 'admin' && u.active).length <= 1) {
        throw new ServiceError(409, 'LAST_ADMIN', 'At least one active administrator must remain.');
      }
      let cancelledBookings = 0;
      if (patch.active === false) {
        // A deactivated person cannot attend: free their future bookings for everyone else.
        const stamp = new Date(now()).toISOString();
        const future = repo.queryBookings({ userId: uid, status: 'confirmed' }).filter((b) => b.start > nowLocal());
        for (const b of future) repo.updateBooking(b.id, { status: 'cancelled', cancelledAt: stamp, updatedAt: stamp });
        cancelledBookings = future.length;
      }
      const updated = Object.keys(patch).length ? repo.updateUser(uid, patch) : target;
      if (Object.keys(patch).length) audit(actor, 'user.updated', 'user', uid, { email: target.email, ...patch, cancelledBookings });
      return { ...publicUser(updated), cancelledBookings };
    });
  }

  function adminBookings(actor, query = {}) {
    requireAdmin(actor);
    const range = dateRange(query, { defaultFrom: addDays(today(), -7), defaultTo: addDays(today(), 30), maxDays: 366 });
    const f = v.collect({
      resourceId: () => v.integer(query.resourceId, { min: 1 }),
      userId: () => v.integer(query.userId, { min: 1 }),
      status: () => v.oneOf(query.status, ['confirmed', 'cancelled']),
    });
    if (!f.ok) throw fail.validation(f.errors);
    const list = repo.queryBookings({ from: range.fromLocal, to: range.toLocal, ...f.values });
    return decorate(list.slice(0, 500));
  }

  function stats(actor, query = {}) {
    requireAdmin(actor);
    const range = dateRange(query, { defaultFrom: addDays(today(), -30), defaultTo: addDays(today(), 30), maxDays: 366 });
    const list = repo.queryBookings({ from: range.fromLocal, to: range.toLocal });
    return { from: range.from, to: range.to, ...computeStats(list, repo.listResources()) };
  }

  function auditLog(actor, query = {}) {
    requireAdmin(actor);
    const r = v.collect({
      limit: () => v.integer(query.limit, { min: 1, max: 200 }),
      offset: () => v.integer(query.offset, { min: 0 }),
    });
    if (!r.ok) throw fail.validation(r.errors);
    const limit = r.values.limit ?? 50;
    const offset = r.values.offset ?? 0;
    return { items: repo.listAudit({ limit, offset }), total: repo.countAudit(), limit, offset };
  }

  return {
    validateRegistration, registerUser, validateLogin, recordLogin, updateProfile, validatePasswordChange, setPasswordHash,
    listResources, getResource, createResource, updateResource, deleteResource, availability,
    listBookings, myBookings, getBooking, createBooking, updateBooking, cancelBooking,
    listUsers, updateUser, adminBookings, stats, auditLog,
    audit, // used by the auth layer for events that happen outside the service (failed logins)
    // Internal record including the password hash: only for the login check, never sent to clients.
    findUserByEmail: (email) => repo.userByEmail(email),
    findUserById: (id) => repo.userById(id),
  };
}
