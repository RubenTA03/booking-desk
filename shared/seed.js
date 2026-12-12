// Demo data used by the seed script (SQLite) and by the browser demo (localStorage).
// Bookings are generated around "today" so the calendar never looks empty, whatever day you open it.
// The data is fictional: "Northwind Studio" is an invented company.

import { OFFICE, addDays, datePart, toLocal, parseLocal } from './rules.js';

export const DEMO_ACCOUNTS = Object.freeze({
  admin: { email: 'admin@bookingdesk.example', password: 'Admin1234' },
  member: { email: 'maria@bookingdesk.example', password: 'Member1234' },
});

export const SEED_USERS = [
  { name: 'Alex Romero', email: DEMO_ACCOUNTS.admin.email, password: DEMO_ACCOUNTS.admin.password, role: 'admin', active: true },
  { name: 'María López', email: DEMO_ACCOUNTS.member.email, password: DEMO_ACCOUNTS.member.password, role: 'member', active: true },
  { name: 'Tom Becker', email: 'tom@bookingdesk.example', password: 'Member1234', role: 'member', active: true },
  { name: 'Lucía Fernández', email: 'lucia@bookingdesk.example', password: 'Member1234', role: 'member', active: true },
  { name: 'Kenji Watanabe', email: 'kenji@bookingdesk.example', password: 'Member1234', role: 'member', active: true },
  { name: 'Sam Carter', email: 'sam@bookingdesk.example', password: 'Member1234', role: 'member', active: false },
];

export const SEED_RESOURCES = [
  { name: 'Atlas', type: 'room', capacity: 12, location: 'Floor 3 · North wing', tags: ['projector', 'video-call', 'whiteboard'], description: 'Main meeting room with a 75" screen and ceiling microphones.', maxDurationMinutes: 240, active: true },
  { name: 'Boreal', type: 'room', capacity: 6, location: 'Floor 3 · North wing', tags: ['video-call', 'whiteboard'], description: 'Medium room for team meetings and interviews.', maxDurationMinutes: 240, active: true },
  { name: 'Cedar', type: 'room', capacity: 4, location: 'Floor 2 · Open space', tags: ['whiteboard'], description: 'Small room for quick syncs.', maxDurationMinutes: 180, active: true },
  { name: 'Delta', type: 'room', capacity: 24, location: 'Floor 1 · Reception', tags: ['projector', 'video-call', 'accessible'], description: 'Training room. Step-free access from reception.', maxDurationMinutes: 480, active: true },
  { name: 'Echo', type: 'room', capacity: 1, location: 'Floor 2 · Phone booths', tags: ['quiet'], description: 'Single phone booth for calls.', maxDurationMinutes: 120, active: true },
  { name: 'Fjord', type: 'room', capacity: 8, location: 'Floor 4 · South wing', tags: ['screen', 'video-call', 'accessible'], description: 'Bright room next to the kitchen.', maxDurationMinutes: 240, active: true },
  { name: 'Garnet', type: 'room', capacity: 10, location: 'Floor 4 · South wing', tags: ['projector'], description: 'Closed for renovation.', maxDurationMinutes: 240, active: false },
  { name: 'Projector Epson EB-U04', type: 'equipment', capacity: 1, location: 'IT desk · Floor 1', tags: ['portable', 'hdmi'], description: 'Portable projector with HDMI and USB-C adapters.', maxDurationMinutes: 480, active: true },
  { name: 'Laptop Latitude 7490 #1', type: 'equipment', capacity: 1, location: 'IT desk · Floor 1', tags: ['loaner', 'windows'], description: 'Loaner laptop for visitors and repairs.', maxDurationMinutes: 720, active: true },
  { name: 'Laptop Latitude 7490 #2', type: 'equipment', capacity: 1, location: 'IT desk · Floor 1', tags: ['loaner', 'windows'], description: 'Loaner laptop for visitors and repairs.', maxDurationMinutes: 720, active: true },
  { name: 'Conference speaker CleverMic SP3', type: 'equipment', capacity: 1, location: 'IT desk · Floor 1', tags: ['portable', 'usb', 'bluetooth'], description: 'Speakerphone for rooms without ceiling microphones.', maxDurationMinutes: 480, active: true },
  { name: 'Camera Sony ZV-1', type: 'equipment', capacity: 1, location: 'Marketing · Floor 2', tags: ['portable', 'video'], description: 'Compact camera for recording talks and events.', maxDurationMinutes: 480, active: true },
];

const TITLES = [
  'Weekly team sync', 'Client call', 'Sprint planning', 'Design review', '1:1', 'Interview',
  'Onboarding session', 'Budget review', 'Retrospective', 'Workshop', 'Demo rehearsal', 'IT support visit',
];

// Non-overlapping time templates per day; a pseudo-random pick decides which ones are used.
const TEMPLATES = [
  ['09:00', '10:00'], ['10:30', '11:30'], ['12:00', '13:00'], ['14:00', '15:30'], ['16:00', '17:00'], ['17:30', '18:30'],
];

/** Deterministic pseudo-random numbers, so every fresh demo looks the same on a given day. */
function random(seed) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/**
 * Bookings from two weeks ago until two weeks ahead, on working days only.
 * userIndex / resourceIndex point into SEED_USERS / SEED_RESOURCES.
 */
export function buildSeedBookings(now = new Date()) {
  const today = datePart(toLocal(now));
  const rnd = random(Number(today.replaceAll('-', '')));
  const bookings = [];
  const activeUsers = [0, 1, 2, 3, 4];
  for (let offset = -14; offset <= 14; offset += 1) {
    const day = addDays(today, offset);
    if (!OFFICE.workDays.includes(parseLocal(`${day}T12:00`).getDay())) continue;
    SEED_RESOURCES.forEach((resource, resourceIndex) => {
      if (!resource.active) return;
      const busy = resource.type === 'room' ? 0.45 : 0.22;
      TEMPLATES.forEach(([from, to]) => {
        if (rnd() > busy) return;
        bookings.push({
          resourceIndex,
          userIndex: activeUsers[Math.floor(rnd() * activeUsers.length)],
          title: resource.type === 'room' ? TITLES[Math.floor(rnd() * TITLES.length)] : 'Equipment loan',
          notes: '',
          start: `${day}T${from}`,
          end: `${day}T${to}`,
          status: rnd() < 0.06 ? 'cancelled' : 'confirmed',
        });
      });
    });
  }
  // A weekly series for María, so the demo shows recurring bookings too.
  const monday = (() => {
    let d = today;
    while (parseLocal(`${d}T12:00`).getDay() !== 1) d = addDays(d, 1);
    return d;
  })();
  for (let w = 0; w < 4; w += 1) {
    const day = addDays(monday, w * 7);
    const start = `${day}T08:00`;
    const end = `${day}T08:45`;
    bookings.push({ resourceIndex: 1, userIndex: 1, title: 'Team stand-up (weekly)', notes: 'Recurring every Monday.', start, end, status: 'confirmed', series: 'seed-standup' });
  }
  return bookings;
}
