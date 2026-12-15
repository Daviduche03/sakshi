import { db, sqlite } from './client.js';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

// Explicit migrate for CLI/Docker entrypoints. Boot also auto-migrates
// (see client.ts); this stays idempotent and prints confirmation.
const migrationsFolder = join(dirname(fileURLToPath(import.meta.url)), '../../../drizzle');
migrate(db, { migrationsFolder });
console.log('migrations applied');
sqlite.close();
