# Booking Desk

![Screenshot](docs/screenshot.jpg)

Room and equipment booking for a small office: people sign in, find a free meeting room or a
laptop, book it (once or every week) and see everything on a day/week calendar. Administrators
manage users and resources, see usage charts and read an audit log.

> **Practice project.** I built this to practise full-stack work (accounts, permissions, data
> integrity, testing). "Northwind Studio" and every person in the demo data are invented. It has
> not been used in production.

> Built with AI assistance (Claude Code), with the author reviewing and testing the result. All data in it is fictional.

**Live demo:** https://rubenta03.github.io/portfolio/booking-desk/
**Source:** https://github.com/RubenTA03/booking-desk
**Full portfolio:** https://rubenta03.github.io/portfolio/

The static build runs entirely in your browser (no server). It detects that there
is no API and switches to a local demo mode: data is kept in `localStorage`, and you can log in with
the demo buttons. Do not type a real password there.

## Features

- **Accounts:** register, log in, log out, edit your name, change your password.
- **Roles:** `member` books for themselves; `admin` also manages users, resources and every booking.
- **Resources:** meeting rooms and equipment with capacity, location, tags and a maximum booking length.
- **Bookings**
  - conflict detection inside a database transaction (plus a SQLite trigger as a last line of defence);
  - office rules: Monday–Friday, 08:00–20:00, 15-minute steps, up to 90 days ahead, maximum length per resource;
  - weekly recurrence (2–12 weeks), all-or-nothing, with the list of conflicting dates if any week is taken;
  - edit or cancel one booking or the rest of its series.
- **Find a slot:** search by time, type, minimum capacity and tag.
- **Calendar:** day and week view per resource; click a free hour to book.
- **Admin:** user list (role, deactivate), all bookings with filters, resource CRUD, usage dashboard
  (bookings and hours per resource, busiest hours, weekdays) and a paginated audit log.
- **UX:** toasts, loading / empty / error states, confirmation dialogs, English/Spanish, light/dark
  theme, responsive layout, keyboard and screen-reader friendly forms.

## Public front page

`/welcome` is what a visitor sees before signing in: the six rooms of
"Northwind Studio" (a fictional business), each with a photo gallery, a data
sheet (capacity, floor, longest booking, equipment) and a link that takes you to
that room's calendar after signing in. Scroll animations (reveal, soft parallax,
progress bar) are plain CSS plus one small hook (`lib/useScrollFx.js`): no
library, no scroll hijacking, and they switch off with `prefers-reduced-motion`.
The catalogue lives in `client/src/data/spaces.js` and a test checks it against
the seed data. Photo sources and licences: see `CREDITS.md`.

## Architecture

```
client/   React 18 + Vite, HashRouter, plain CSS
  src/api/remoteStore.js   talks to the Express API (fetch, JSON, cookie session)
  src/api/localStore.js    browser-only demo: same service, data in localStorage
shared/   code used by BOTH server and browser
  rules.js     office rules, overlap check, weekly series, statistics
  validate.js  input validation helpers
  service.js   business logic + permissions, written against a small "repo" interface
server/   Express + better-sqlite3
  db.js        migrations (tables, indexes, overlap triggers)
  repo.js      SQLite repository (prepared statements only)
  app.js       security headers, CSRF checks, sessions, routes, JSON errors
  security.js  scrypt hashing, session tokens, rate limiters
test/     node:test — API tests over real HTTP, security tests, unit tests
```

The service layer is shared, so the online demo applies exactly the same validation, permissions
and conflict rules as the real API. When the app starts it calls `GET /api/health` (the demo build skips this call); if that fails it
loads the local store and shows a "demo mode" banner.

## Run it

Requires Node.js 20 or newer.

```bash
npm install            # server dependencies
npm run install:client # client dependencies
npm run build          # builds client/dist, which the server also serves
npm run build:demo     # static demo build (client/dist-demo, browser-only, no /api/health request)
npm start              # http://127.0.0.1:3010  (creates and seeds server/data/booking-desk.db)
```

Development with hot reload: `npm run dev:server` in one terminal and `npm --prefix client run dev`
in another (Vite on http://localhost:5180, proxying `/api` to port 3010).

Other scripts: `npm run migrate`, `npm run seed` (wipes and reloads demo data), `npm test`.

Configuration (environment variables, see `.env.example`): `PORT` (3010), `HOST`, `DB_PATH`,
`SESSION_DAYS` (7, limited to 1–30), `NODE_ENV=production`, `ALLOW_DEMO_ACCOUNTS`, `ALLOWED_HOSTS`
(host names the server answers to; defaults to localhost in development, set it in production).

### Demo accounts (public demo passwords)

| Role   | Email                       | Password     |
|--------|-----------------------------|--------------|
| Admin  | admin@bookingdesk.example   | Admin1234    |
| Member | maria@bookingdesk.example   | Member1234   |

These passwords are published on purpose and are **for demonstration only**. They are created only
by the seed (automatically on an empty database in development, or with `npm run seed`). With
`NODE_ENV=production` the server does not seed and **refuses to start** while any active account
still uses a demo password, unless `ALLOW_DEMO_ACCOUNTS=true` is set explicitly.

## API

All responses are JSON. Errors always look like `{"error": {"code", "message", "details?"}}`.

| Method | Path | Who | Purpose |
|---|---|---|---|
| GET | /api/health | anyone | health check |
| POST | /api/auth/register | anyone | create a member account and log in |
| POST | /api/auth/login | anyone | log in (rate limited) |
| POST | /api/auth/logout | user | end the session |
| GET / PATCH | /api/auth/me | user | current user / change name |
| POST | /api/auth/me/password | user | change password (logs out every session, renews this one) |
| GET | /api/resources, /api/resources/:id | user | list / detail |
| POST, PATCH, DELETE | /api/resources[/:id] | admin | manage resources |
| GET | /api/availability | user | free resources for a time range |
| GET | /api/bookings?resourceId&from&to | user | calendar of one resource (max 42 days) |
| GET | /api/bookings/mine?scope= | user | upcoming / past / cancelled |
| POST | /api/bookings | user | create (optionally `repeatWeeks`) |
| PATCH, DELETE | /api/bookings/:id[?series=true] | owner or admin | edit / cancel |
| GET, PATCH | /api/admin/users[/:id] | admin | list users / change role or status |
| GET | /api/admin/bookings, /api/admin/stats, /api/admin/audit | admin | admin views |

## Tests

```bash
npm test
```

78 tests in 14 suites (`node:test`, no extra libraries):

- `test/api.test.js`: real HTTP requests to the app with a temporary SQLite file and a fixed clock
  (auth, permissions, booking rules, conflicts, series, admin features);
- `test/security.test.js`: headers, cookie flags, account enumeration, rate limits, IDOR, payload
  limit, no secrets in responses or logs, session invalidation, plus regression tests for the fixes
  from a code review (session renewal, Host check, booking cap, hash upgrade);
- `test/unit.test.js`: booking rules, statistics, EN/ES translation keys and the browser demo store.

## Security

What is in place:

- **Passwords:** scrypt (N=2^14, r=8, p=5, one of the settings OWASP recommends) with a random 16-byte
  salt per user, compared in constant time. Hashes made with older, weaker settings are upgraded on the
  next successful login. Minimum 8 characters with letters and numbers, maximum 128. Passwords and
  hashes are never returned by the API or written to the audit log (tested).
- **Login:** the same error for "unknown email", "wrong password" and "deactivated account", and a dummy
  hash is checked for unknown emails so timing does not reveal them. Rate limit: 5 failures per IP+email
  and 30 per IP in 15 minutes. Registration: 10 attempts per IP per hour. Changing the password: 5 wrong
  guesses of the current one per account in 15 minutes. The limiters drop expired
  entries, so many different IPs cannot make them grow without limit.
- **Sessions:** a random 256-bit token in an `HttpOnly`, `SameSite=Strict` cookie (`Secure` in
  production or behind HTTPS), expiring after 7 days. The database stores only its SHA-256 hash, so
  there is no session secret to leak or to commit. Logging in always issues a new token and deletes
  the one the browser had (no session fixation); logging out deletes the session; changing the password
  deletes every session of that user and gives the current browser a new token; deactivating a user
  deletes all of theirs.
- **Authorisation:** checked on the server in every service function. Members get `404` for other
  people's bookings (no ID guessing) and `403` on admin routes (tested route by route). Admins cannot
  change their own role or status, and the last active admin can never be removed.
- **Input:** every field validated with length limits; JSON bodies limited to 20 kB; SQL only through
  prepared statements; React escapes all output (no `innerHTML` / `dangerouslySetInnerHTML`).
  Malformed requests (for example a broken `%` encoding in the URL) get a 400, never a 500.
- **Fair use:** a member can hold at most 100 upcoming bookings (a weekly series counts each week), so
  one account cannot block every room for months. Admins are exempt.
- **Host check:** the server only answers to the host names in `ALLOWED_HOSTS` (localhost in
  development) and returns `421` otherwise, which blocks DNS-rebinding attacks from other web pages.
- **CSRF:** `SameSite=Strict` cookie, state-changing requests must be `application/json`, and a
  foreign `Origin` header is rejected. No CORS headers are sent, so other sites cannot read the API.
- **Headers:** Content-Security-Policy (`default-src 'self'`, `frame-ancestors 'none'`,
  `object-src 'none'`), `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`,
  COOP/CORP, `Permissions-Policy`, HSTS in production, `Cache-Control: no-store` on the API.
- **Demo mode:** the login screen says it is a demo, that data stays in the browser and that a real
  password must not be used. Passwords there are stored as PBKDF2-SHA-256 hashes (Web Crypto), never
  in clear text.
- **Dependencies:** two runtime dependencies on the server (express, better-sqlite3); `npm audit`
  reports 0 vulnerabilities for both the server and the client.

What it does **not** cover (known limits):

- No email verification, password reset, two-factor authentication or account lockout notifications.
- Registration tells you if an email is already taken (a usability trade-off that allows account
  enumeration; the registration rate limit slows it down).
- Sessions end after 7 days or on logout; there is no idle timeout.
- Rate limits live in memory: they reset on restart and do not work across several server instances.
- No breached-password check (e.g. Have I Been Pwned) and no password strength meter.
- HTTPS is expected to come from a reverse proxy; the app does not terminate TLS itself.
- The browser demo is not secure storage: anyone with access to that browser can read or change its
  data. Its demo passwords are part of the public JavaScript bundle by design.
- No independent security review or penetration test has been done.

## License

MIT, for learning purposes.
