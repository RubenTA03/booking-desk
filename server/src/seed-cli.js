// npm run seed            — loads demo data if the database is empty
// npm run seed -- --reset — deletes all data and loads the demo data again
import { config } from './config.js';
import { openDatabase, migrate } from './db.js';
import { isEmpty, clearData, seedDatabase } from './seed.js';

const db = openDatabase(config.dbPath);
migrate(db);
const reset = process.argv.includes('--reset');
if (!reset && !isEmpty(db)) {
  console.log('The database already has data. Use "npm run seed -- --reset" to start again from the demo data.');
} else {
  if (reset) clearData(db);
  const counts = seedDatabase(db);
  console.log(`Demo data loaded: ${counts.users} users, ${counts.resources} resources, ${counts.bookings} bookings.`);
}
db.close();
