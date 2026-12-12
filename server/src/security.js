// Password hashing, session tokens, cookie parsing and login rate limiting.
import crypto from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(crypto.scrypt);
// OWASP Password Storage Cheat Sheet: scrypt N=2^17, r=8, p=1, or an equivalent trade-off such as
// N=2^14, r=8, p=5 (same CPU cost, 16 MiB of memory per hash instead of 128 MiB). The second one is used
// here so a burst of logins cannot exhaust the server's memory.
export const SCRYPT = Object.freeze({ N: 16384, r: 8, p: 5, keylen: 64 });

/**
 * Hashes a password with scrypt and a random per-user salt.
 * Stored format: scrypt$N$r$p$salt$hash (base64). The parameters travel with the hash,
 * so they can be raised in the future without breaking existing accounts.
 */
export async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(password, salt, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p });
  return ['scrypt', SCRYPT.N, SCRYPT.r, SCRYPT.p, salt.toString('base64'), key.toString('base64')].join('$');
}

export function hashPasswordSync(password) {
  const salt = crypto.randomBytes(16);
  const key = crypto.scryptSync(password, salt, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p });
  return ['scrypt', SCRYPT.N, SCRYPT.r, SCRYPT.p, salt.toString('base64'), key.toString('base64')].join('$');
}

export async function verifyPassword(password, stored) {
  const parts = String(stored).split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [, N, r, p, saltB64, keyB64] = parts;
  const expected = Buffer.from(keyB64, 'base64');
  const actual = await scrypt(password, Buffer.from(saltB64, 'base64'), expected.length, { N: Number(N), r: Number(r), p: Number(p) });
  // Constant-time comparison: the time taken does not reveal how many bytes matched.
  return crypto.timingSafeEqual(actual, expected);
}

/** True when a stored hash was made with older (weaker) parameters and should be replaced at the next login. */
export function needsRehash(stored) {
  const [kind, N, r, p, salt, key] = String(stored).split('$');
  return kind !== 'scrypt' || Number(N) !== SCRYPT.N || Number(r) !== SCRYPT.r || Number(p) !== SCRYPT.p
    || !salt || Buffer.from(key ?? '', 'base64').length !== SCRYPT.keylen;
}

// A real hash of a random password, used to spend the same time when the email does not exist,
// so response times do not reveal which emails have accounts. The first call builds it, which already
// costs exactly one scrypt run, so even that first answer takes the same time as a real check.
let dummyHash;
export async function burnPasswordCheck(password) {
  if (!dummyHash) {
    dummyHash = await hashPassword(crypto.randomBytes(12).toString('hex'));
    return;
  }
  await verifyPassword(password, dummyHash);
}

export const newSessionToken = () => crypto.randomBytes(32).toString('base64url');
export const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');

export function parseCookies(header = '') {
  const out = {};
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const name = part.slice(0, i).trim();
    const value = part.slice(i + 1).trim();
    if (name && !(name in out)) {
      try { out[name] = decodeURIComponent(value); } catch { out[name] = value; }
    }
  }
  return out;
}

/**
 * Simple fixed-window limiter that counts every attempt (used for registration, which costs a scrypt hash).
 * hit(key) returns the seconds to wait when the limit is reached, otherwise 0.
 */
export function createRateLimiter({ max = 10, windowMs = 60 * 60 * 1000, now = () => Date.now(), maxKeys = 10000 } = {}) {
  const hits = new Map();
  return {
    hit(key) {
      const t = now();
      sweep(hits, t, maxKeys);
      let e = hits.get(key);
      if (!e || e.resetAt <= t) {
        e = { count: 0, resetAt: t + windowMs };
        hits.set(key, e);
      }
      if (e.count >= max) return Math.ceil((e.resetAt - t) / 1000);
      e.count += 1;
      return 0;
    },
    clear: () => hits.clear(),
    get size() { return hits.size; },
  };
}

/**
 * Keeps the limiter's memory bounded: once the map is large, expired windows are dropped.
 * Without this, a client sending thousands of made-up emails would make the map grow forever.
 */
function sweep(hits, t, maxKeys) {
  if (hits.size < maxKeys) return;
  for (const [key, e] of hits) if (e.resetAt <= t) hits.delete(key);
}

/**
 * In-memory fixed-window limiter for login attempts.
 * Two keys are counted: IP + email (stops guessing one account) and IP alone (stops spraying many accounts).
 */
export function createLoginLimiter({ maxPerAccount = 5, maxPerIp = 30, windowMs = 15 * 60 * 1000, now = () => Date.now(), maxKeys = 10000 } = {}) {
  const hits = new Map();
  const entry = (key) => {
    const t = now();
    sweep(hits, t, maxKeys);
    let e = hits.get(key);
    if (!e || e.resetAt <= t) {
      e = { count: 0, resetAt: t + windowMs };
      hits.set(key, e);
    }
    return e;
  };
  return {
    /** Returns the seconds to wait if the attempt must be blocked, otherwise 0. */
    check(ip, email) {
      const a = entry(`acct:${ip}:${email}`);
      const b = entry(`ip:${ip}`);
      if (a.count >= maxPerAccount) return Math.ceil((a.resetAt - now()) / 1000);
      if (b.count >= maxPerIp) return Math.ceil((b.resetAt - now()) / 1000);
      return 0;
    },
    fail(ip, email) {
      entry(`acct:${ip}:${email}`).count += 1;
      entry(`ip:${ip}`).count += 1;
    },
    success(ip, email) {
      hits.delete(`acct:${ip}:${email}`);
    },
    clear: () => hits.clear(),
    get size() { return hits.size; },
  };
}
