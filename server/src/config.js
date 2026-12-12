// Settings read from environment variables, with safe defaults for local use.
// There is no session secret to configure: session tokens are random per login and only their
// SHA-256 hash is stored, so nothing secret lives in the repository or in a .env file.
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const production = process.env.NODE_ENV === 'production';

export const config = {
  production,
  port: Number(process.env.PORT) || 3010,
  // Local development listens on localhost only; in production bind to all interfaces unless HOST says otherwise.
  host: process.env.HOST || (production ? '0.0.0.0' : '127.0.0.1'),
  dbPath: process.env.DB_PATH || path.resolve(here, '../data/booking-desk.db'),
  sessionDays: Math.min(Math.max(Number(process.env.SESSION_DAYS) || 7, 1), 30),
  secureCookies: production,
  allowDemoAccounts: process.env.ALLOW_DEMO_ACCOUNTS === 'true',
  // Host names this server answers to (DNS rebinding defence). Comma-separated, without port.
  // Development default: localhost only. Production: set ALLOWED_HOSTS to your domain (unset = no check).
  allowedHosts: process.env.ALLOWED_HOSTS
    ? process.env.ALLOWED_HOSTS.split(',').map((h) => h.trim()).filter(Boolean)
    : (production ? null : ['localhost', '127.0.0.1', '[::1]']),
};
