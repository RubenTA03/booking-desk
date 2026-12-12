// npm run migrate — applies pending schema migrations.
import { config } from './config.js';
import { openDatabase, migrate } from './db.js';

const db = openDatabase(config.dbPath);
const applied = migrate(db);
console.log(applied.length ? `Applied migrations: ${applied.join(', ')}` : 'Database schema is up to date.');
db.close();
