// Builds the Express application. Kept separate from index.js so tests can create an app
// with a temporary database and a fake clock, without opening a network port.
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createService } from '../../shared/service.js';
import { createSqliteRepo } from './repo.js';
import { createLoginLimiter, createRateLimiter, parseCookies, hashToken } from './security.js';
import { authRouter, SESSION_COOKIE } from './routes/auth.js';
import { apiRouter } from './routes/api.js';
import { errorHandler, sendError } from './http.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const CLIENT_DIST = path.resolve(here, '../../client/dist');

export function createApp({ db, now, limiter, registerLimiter, config = {}, log = console } = {}) {
  const settings = { sessionDays: 7, secureCookies: false, serveClient: true, allowedHosts: null, ...config };
  const allowedHosts = settings.allowedHosts ? new Set(settings.allowedHosts.map((h) => h.toLowerCase())) : null;
  const service = createService({ repo: createSqliteRepo(db), now });
  const loginLimiter = limiter ?? createLoginLimiter();
  const signupLimiter = registerLimiter ?? createRateLimiter({ max: 10, windowMs: 60 * 60 * 1000 });
  const findSession = db.prepare(`SELECT s.token_hash, s.expires_at, u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?`);

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 'loopback');

  // DNS rebinding defence: a malicious page can point its own domain at 127.0.0.1 and then talk to this
  // server "same-origin". The browser still sends that domain in the Host header, so only known host
  // names are answered (localhost by default in development; ALLOWED_HOSTS in production).
  if (allowedHosts) {
    app.use((req, res, next) => {
      const host = String(req.get('host') || '').toLowerCase().replace(/:\d+$/, '');
      if (allowedHosts.has(host)) return next();
      return sendError(res, 421, 'MISDIRECTED_REQUEST', 'Unknown host name.');
    });
  }

  // Basic security headers on every response.
  app.use((req, res, next) => {
    // No Access-Control-Allow-* headers are ever sent, so browsers keep CORS closed to this origin.
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'same-origin',
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Resource-Policy': 'same-origin',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
      'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
    });
    if (settings.secureCookies) res.set('Strict-Transport-Security', 'max-age=15552000');
    if (req.path.startsWith('/api')) res.set('Cache-Control', 'no-store');
    next();
  });

  // CSRF defence, part 2 (part 1 is the SameSite=Strict cookie):
  // state-changing API calls must be JSON, which a plain HTML form on another site cannot send,
  // and if the browser says where the request comes from (Origin), it must be this same site.
  app.use('/api', (req, res, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    const origin = req.get('origin');
    if (origin) {
      let sameSite = false;
      try { sameSite = new URL(origin).host === req.get('host'); } catch { /* malformed origin */ }
      if (!sameSite) return sendError(res, 403, 'CSRF_REJECTED', 'Cross-site request blocked.');
    }
    const hasBody = Number(req.get('content-length') || 0) > 0 || req.get('transfer-encoding');
    if (hasBody && !req.is('application/json')) {
      return sendError(res, 415, 'UNSUPPORTED_MEDIA_TYPE', 'Send the request body as application/json.');
    }
    return next();
  });

  app.use('/api', express.json({ limit: '20kb' }));

  // Loads the logged-in user from the session cookie (or leaves req.user = null).
  app.use('/api', (req, res, next) => {
    req.user = null;
    const token = parseCookies(req.get('cookie'))[SESSION_COOKIE];
    if (!token) return next();
    const tokenHash = hashToken(token);
    const row = findSession.get(tokenHash);
    if (row && row.expires_at > new Date().toISOString() && row.active === 1) {
      req.sessionTokenHash = tokenHash;
      req.user = {
        id: row.id, name: row.name, email: row.email, role: row.role, active: true,
        createdAt: row.created_at, passwordHash: row.password_hash,
      };
    }
    return next();
  });

  app.get('/api/health', (req, res) => {
    res.json({ ok: true, service: 'booking-desk', time: new Date().toISOString() });
  });
  app.use('/api/auth', authRouter({ db, service, limiter: loginLimiter, registerLimiter: signupLimiter, config: settings }));
  app.use('/api', apiRouter({ db, service }));
  app.use('/api', (req, res) => sendError(res, 404, 'NOT_FOUND', 'Unknown API route.'));

  // Production: the same server also serves the built React app.
  if (settings.serveClient && fs.existsSync(path.join(CLIENT_DIST, 'index.html'))) {
    app.use(express.static(CLIENT_DIST, { index: 'index.html', maxAge: '1h' }));
    app.get('*', (req, res) => res.sendFile(path.join(CLIENT_DIST, 'index.html')));
  }

  app.use(errorHandler(log));
  return { app, service };
}
