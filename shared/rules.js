// Booking rules shared by the server (Express + SQLite) and the browser demo (localStorage).
// Pure functions only: no database, no DOM, no Node-only APIs, so both sides run exactly the same code.
//
// Times are "office local time" strings in the fixed format YYYY-MM-DDTHH:MM (no time zone).
// Because the format is fixed-width, comparing two strings with < or > gives chronological order.

export const OFFICE = Object.freeze({
  openHour: 8, // first bookable minute: 08:00
  closeHour: 20, // everything must end by 20:00
  workDays: [1, 2, 3, 4, 5], // Monday..Friday (Date#getDay numbering)
  slotMinutes: 15, // starts and ends snap to quarter hours
  maxAdvanceDays: 90, // cannot book more than 90 days ahead
  maxRepeatWeeks: 12, // a weekly series has at most 12 occurrences
  maxUpcomingPerUser: 100, // a member can hold at most 100 upcoming confirmed bookings (admins are exempt)
  defaultMaxDurationMinutes: 240,
});

const LOCAL_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

const pad = (n) => String(n).padStart(2, '0');

/** Parses "YYYY-MM-DDTHH:MM" into a local Date, or returns null when the text is not a real time. */
export function parseLocal(value) {
  if (typeof value !== 'string') return null;
  const m = LOCAL_RE.exec(value);
  if (!m) return null;
  const [y, mo, d, h, mi] = m.slice(1).map(Number);
  const date = new Date(y, mo - 1, d, h, mi, 0, 0);
  // Reject impossible values such as 2026-02-31 or 25:00 (Date would silently roll them over).
  if (date.getFullYear() !== y || date.getMonth() !== mo - 1 || date.getDate() !== d) return null;
  if (date.getHours() !== h || date.getMinutes() !== mi) return null;
  return date;
}

export function isValidDate(value) {
  if (typeof value !== 'string' || !DATE_RE.test(value)) return false;
  return parseLocal(`${value}T12:00`) !== null;
}

/** Formats a Date as "YYYY-MM-DDTHH:MM" using its local fields. */
export function toLocal(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export const datePart = (local) => local.slice(0, 10);
export const timePart = (local) => local.slice(11, 16);

export function minutesOfDay(local) {
  return Number(local.slice(11, 13)) * 60 + Number(local.slice(14, 16));
}

export function durationMinutes(start, end) {
  return Math.round((parseLocal(end) - parseLocal(start)) / 60000);
}

/** Adds whole days keeping the wall-clock time (safe across daylight-saving changes). */
export function addDays(local, days) {
  const d = parseLocal(local.length === 10 ? `${local}T00:00` : local);
  d.setDate(d.getDate() + days);
  const out = toLocal(d);
  return local.length === 10 ? datePart(out) : out;
}

export const addWeeks = (local, weeks) => addDays(local, weeks * 7);

/** Monday of the week containing the given date ("YYYY-MM-DD"). */
export function startOfWeek(dateStr) {
  const d = parseLocal(`${dateStr}T12:00`);
  const day = d.getDay(); // 0 = Sunday
  const diff = day === 0 ? -6 : 1 - day;
  return addDays(dateStr, diff);
}

/** Monday of the working week to show for a date: on Saturday/Sunday, the NEXT Monday. */
export function startOfWorkWeek(dateStr) {
  const day = parseLocal(`${dateStr}T12:00`).getDay();
  return day === 6 || day === 0 ? addDays(dateStr, day === 6 ? 2 : 1) : startOfWeek(dateStr);
}

/** Two half-open intervals [start, end) overlap when each one starts before the other ends. */
export function overlaps(a, b) {
  return a.start < b.end && b.start < a.end;
}

/**
 * Checks one time slot against the office rules and the resource limits.
 * Returns an object { field: ERROR_CODE }; an empty object means the slot is valid.
 */
export function validateSlot({ start, end }, { maxDurationMinutes } = {}, now = new Date()) {
  const errors = {};
  const s = parseLocal(start);
  const e = parseLocal(end);
  if (!s) errors.start = 'INVALID_TIME';
  if (!e) errors.end = 'INVALID_TIME';
  if (!s || !e) return errors;

  if (end <= start) {
    errors.end = 'END_BEFORE_START';
    return errors;
  }
  if (datePart(start) !== datePart(end)) {
    errors.end = 'SAME_DAY_ONLY';
    return errors;
  }
  if (minutesOfDay(start) % OFFICE.slotMinutes !== 0) errors.start = 'NOT_ALIGNED';
  if (minutesOfDay(end) % OFFICE.slotMinutes !== 0) errors.end = 'NOT_ALIGNED';

  if (!OFFICE.workDays.includes(s.getDay())) errors.start = 'CLOSED_DAY';
  else {
    if (minutesOfDay(start) < OFFICE.openHour * 60) errors.start = 'OUTSIDE_HOURS';
    if (minutesOfDay(end) > OFFICE.closeHour * 60) errors.end = 'OUTSIDE_HOURS';
  }

  const max = maxDurationMinutes || OFFICE.defaultMaxDurationMinutes;
  if (!errors.end && durationMinutes(start, end) > max) errors.end = 'TOO_LONG';

  const nowLocal = toLocal(now);
  if (!errors.start && start < nowLocal) errors.start = 'IN_PAST';
  const limit = addDays(datePart(nowLocal), OFFICE.maxAdvanceDays);
  if (!errors.start && datePart(start) > limit) errors.start = 'TOO_FAR';
  return errors;
}

/** Expands a weekly series: occurrence 0 is the given slot, then +1 week, +2 weeks... */
export function expandWeekly(start, end, occurrences = 1) {
  const list = [];
  for (let i = 0; i < occurrences; i += 1) {
    list.push({ start: addWeeks(start, i), end: addWeeks(end, i) });
  }
  return list;
}

/**
 * Usage numbers for the admin dashboard, computed from confirmed bookings.
 * - perResource: number of bookings and booked hours for each resource
 * - byHour: how many bookings are running during each office hour (busiest hours)
 * - byWeekday: bookings per weekday (Mon..Fri)
 */
export function computeStats(bookings, resources) {
  const confirmed = bookings.filter((b) => b.status === 'confirmed');
  const perResource = resources.map((r) => {
    const mine = confirmed.filter((b) => b.resourceId === r.id);
    const minutes = mine.reduce((sum, b) => sum + durationMinutes(b.start, b.end), 0);
    return { resourceId: r.id, name: r.name, type: r.type, bookings: mine.length, hours: Math.round((minutes / 60) * 10) / 10 };
  }).sort((a, b) => b.hours - a.hours || a.name.localeCompare(b.name));

  const byHour = [];
  for (let h = OFFICE.openHour; h < OFFICE.closeHour; h += 1) {
    const from = h * 60;
    const to = from + 60;
    const count = confirmed.filter((b) => minutesOfDay(b.start) < to && from < minutesOfDay(b.end)).length;
    byHour.push({ hour: h, count });
  }

  const byWeekday = OFFICE.workDays.map((day) => ({
    day,
    count: confirmed.filter((b) => parseLocal(b.start).getDay() === day).length,
  }));

  const totalMinutes = confirmed.reduce((sum, b) => sum + durationMinutes(b.start, b.end), 0);
  return {
    totals: {
      bookings: confirmed.length,
      cancelled: bookings.length - confirmed.length,
      hours: Math.round((totalMinutes / 60) * 10) / 10,
      activeUsers: new Set(confirmed.map((b) => b.userId)).size,
    },
    perResource,
    byHour,
    byWeekday,
  };
}
