import { existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { config } from '../config.js';
import * as schema from './schema.js';

const dbPath = config.sqlitePath;
if (dbPath !== ':memory:') {
  mkdirSync(dirname(dbPath), { recursive: true });
}

export const sqlite = new Database(dbPath);
sqlite.pragma('journal_mode = WAL');
sqlite.pragma('foreign_keys = ON');
sqlite.pragma('busy_timeout = 5000');

export const db = drizzle(sqlite, { schema });

/**
 * Apply pending migrations on boot so a fresh checkout (or a fresh
 * container volume) works with no separate migrate step. Idempotent:
 * drizzle tracks applied migrations in __drizzle_migrations. If the
 * migrations folder is not present (e.g. a bundler that did not trace
 * it), skip silently — queries will fail loudly via /api/health.
 */
const migrationsFolder = join(dirname(fileURLToPath(import.meta.url)), '../../../drizzle');
if (existsSync(join(migrationsFolder, 'meta', '_journal.json'))) {
  try {
    migrate(db, { migrationsFolder });
  } catch (e) {
    console.warn('[db] auto-migrate failed:', e instanceof Error ? e.message : String(e));
  }
} else {
  console.warn('[db] migrations folder not found at', migrationsFolder, '— skipping auto-migrate');
}

export type DB = typeof db;
