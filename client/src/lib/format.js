// Date and time formatting with Intl, from the "YYYY-MM-DDTHH:MM" office time strings.
import { parseLocal, durationMinutes } from '../../../shared/rules.js';

const toDate = (value) => (value instanceof Date ? value : value.length === 10 ? parseLocal(`${value}T12:00`) : parseLocal(value) ?? new Date(value));

export function formatDate(value, locale, options = { weekday: 'short', day: 'numeric', month: 'short' }) {
  return new Intl.DateTimeFormat(locale, options).format(toDate(value));
}

export function formatLongDate(value, locale) {
  const text = formatDate(value, locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  return text.charAt(0).toUpperCase() + text.slice(1); // first letter only, never "De"
}

export const formatTime = (local) => local.slice(11, 16);

/** "Tue 8 Jan, 10:00–11:00" */
export function formatSlot(start, end, locale) {
  return `${formatDate(start, locale)}, ${formatTime(start)}–${formatTime(end)}`;
}

export function formatDuration(minutes) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return `${m} min`;
  return m ? `${h} h ${m} min` : `${h} h`;
}

export const slotDuration = (start, end) => formatDuration(durationMinutes(start, end));

export function formatDateTime(iso, locale) {
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso));
}

/** Time options every 15 minutes between two hours, e.g. ["08:00", "08:15", ...]. */
export function timeOptions(fromHour, toHour, { includeEnd = false } = {}) {
  const list = [];
  for (let m = fromHour * 60; m < toHour * 60 + (includeEnd ? 1 : 0); m += 15) {
    list.push(`${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`);
  }
  return list;
}
