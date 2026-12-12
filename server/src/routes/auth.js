// Authentication: register, login, logout, current user, profile and password change.
import express from 'express';
import { publicUser, ServiceError } from '../../../shared/service.js';
import { hashPassword, verifyPassword, needsRehash, burnPasswordCheck, newSessionToken, hashToken } from '../security.js';
import { handle } from '../http.js';

export const SESSION_COOKIE = 'bd_session';

export function authRouter({ db, service, limiter, registerLimiter, config }) {
  const router = express.Router();
  const insertSession = db.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)');
  const deleteSession = db.prepare('DELETE FROM sessions WHERE token_hash = ?');
  const deleteUserSessions = db.prepare('DELETE FROM sessions WHERE user_id = ?');
  const dropExpired = db.prepare('DELETE FROM sessions WHERE expires_at < ?');

  // Secure flag: always in production, and also whenever the request itself arrived over HTTPS.
  const secure = (req) => Boolean(config.secureCookies || req.secure);

  function startSession(req, res, userId) {
    const token = newSessionToken();
    const created = new Date();
    const expires = new Date(created.getTime() + config.sessionDays * 86400000);
    insertSession.run(hashToken(token), userId, created.toISOString(), expires.toISOString());
    res.cookie(SESSION_COOKIE, token, {
      httpOnly: true, // JavaScript in the page cannot read it (protects against token theft via XSS)
      sameSite: 'strict', // the browser does not send it on requests started by other sites (CSRF)
      secure: secure(req), // HTTPS only outside local development
      path: '/',
      expires,
    });
  }

  router.post('/register', handle(async (req, res) => {
    const wait = registerLimiter.hit(req.ip || 'unknown');
    if (wait > 0) {
      res.set('Retry-After', String(wait));
      throw new ServiceError(429, 'RATE_LIMITED', 'Too many sign-ups from this address. Try again later.', { retryAfterSeconds: wait });
    }
    const values = service.validateRegistration(req.body);
    const passwordHash = await hashPassword(values.password);
    const user = service.registerUser({ name: values.name, email: values.email, passwordHash });
    startSession(req, res, user.id);
    res.status(201);
    return { user };
  }));

  router.post('/login', handle(async (req, res) => {
    const { email, password } = service.validateLogin(req.body);
    const ip = req.ip || 'unknown';
    const wait = limiter.check(ip, email);
    if (wait > 0) {
      res.set('Retry-After', String(wait));
      throw new ServiceError(429, 'RATE_LIMITED', 'Too many failed attempts. Try again later.', { retryAfterSeconds: wait });
    }
    const user = service.findUserByEmail(email);
    const ok = user ? await verifyPassword(password, user.passwordHash) : (await burnPasswordCheck(password), false);
    if (!ok || !user.active) {
      limiter.fail(ip, email);
      service.audit(null, 'auth.login_failed', 'user', user?.id ?? null, { email });
      // Same message for "no such user", "wrong password" and "deactivated": do not leak which one.
      throw new ServiceError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.');
    }
    limiter.success(ip, email);
    // Hashes made with older, weaker scrypt settings are upgraded now that the plain password is known.
    if (needsRehash(user.passwordHash)) service.setPasswordHash(user, await hashPassword(password), { silent: true });
    service.recordLogin(user);
    // Session renewal: whatever session this browser had before is dropped, and a brand-new token is issued.
    if (req.sessionTokenHash) deleteSession.run(req.sessionTokenHash);
    dropExpired.run(new Date().toISOString());
    startSession(req, res, user.id);
    return { user: publicUser(user) };
  }));

  router.post('/logout', handle((req, res) => {
    if (req.sessionTokenHash) deleteSession.run(req.sessionTokenHash);
    res.clearCookie(SESSION_COOKIE, { path: '/', httpOnly: true, sameSite: 'strict', secure: secure(req) });
    return { ok: true };
  }));

  router.get('/me', handle((req) => {
    if (!req.user) throw new ServiceError(401, 'UNAUTHENTICATED', 'You need to log in.');
    return { user: publicUser(req.user) };
  }));

  router.patch('/me', handle((req) => ({ user: service.updateProfile(req.user, req.body) })));

  router.post('/me/password', handle(async (req, res) => {
    const values = service.validatePasswordChange(req.user, req.body);
    // Guessing the current password with a stolen session is limited like the login (5 tries in 15 minutes).
    // The attempt is counted before the slow hash check, so requests sent in parallel cannot slip past the limit.
    const key = `password:${req.user.id}`;
    const wait = limiter.check(key, 'change');
    if (wait > 0) {
      res.set('Retry-After', String(wait));
      throw new ServiceError(429, 'RATE_LIMITED', 'Too many failed attempts. Try again later.', { retryAfterSeconds: wait });
    }
    limiter.fail(key, 'change');
    const ok = await verifyPassword(values.currentPassword, req.user.passwordHash);
    if (ok) limiter.success(key, 'change');
    if (!ok) throw new ServiceError(400, 'VALIDATION_ERROR', 'The current password is incorrect.', { fields: { currentPassword: 'WRONG_PASSWORD' } });
    service.setPasswordHash(req.user, await hashPassword(values.newPassword));
    // Log out every device that was using the old password, this one included, and give this browser
    // a fresh session token (OWASP: renew the session ID after a password change).
    deleteUserSessions.run(req.user.id);
    startSession(req, res, req.user.id);
    return { ok: true };
  }));

  return router;
}
