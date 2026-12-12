// Entry point: open the database, apply migrations, seed demo data on first run (development only),
// refuse to run in production with the public demo passwords, then start the HTTP server.
import { config } from './config.js';
import { openDatabase, migrate } from './db.js';
import { isEmpty, seedDatabase, accountsWithDemoPasswords } from './seed.js';
import { createApp } from './app.js';

const db = openDatabase(config.dbPath);
const applied = migrate(db);
if (applied.length) console.log(`Applied migrations: ${applied.join(', ')}`);

if (isEmpty(db)) {
  if (config.production) {
    console.warn('Empty database in production: no demo data loaded. Create the first admin with a seed of your own.');
  } else {
    const counts = seedDatabase(db);
    console.log(`Empty database: loaded demo data (${counts.users} users, ${counts.resources} resources, ${counts.bookings} bookings).`);
    console.log('Demo accounts use PUBLIC passwords (see README). Never expose this database to the internet.');
  }
}

if (config.production) {
  const weak = await accountsWithDemoPasswords(db);
  if (weak.length && !config.allowDemoAccounts) {
    console.error(`Refusing to start in production: these accounts still use the public demo passwords: ${weak.join(', ')}.`);
    console.error('Change or deactivate them, or set ALLOW_DEMO_ACCOUNTS=true if this really is a public demo.');
    db.close();
    process.exit(1);
  }
  if (!config.allowedHosts) console.warn('ALLOWED_HOSTS is not set: the Host header is not checked (set it to your domain).');
  if (weak.length) console.warn(`WARNING: running in production with demo passwords for ${weak.join(', ')} (ALLOW_DEMO_ACCOUNTS=true).`);
}

const { app } = createApp({ db, config });
const server = app.listen(config.port, config.host, () => {
  console.log(`Booking Desk API listening on http://${config.host}:${config.port}`);
});

function shutdown() {
  server.close(() => {
    db.close();
    process.exit(0);
  });
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
