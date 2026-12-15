import { defineConfig } from 'drizzle-kit';
import 'dotenv/config';
import { config } from './src/core/config.js';

export default defineConfig({
  schema: './src/core/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  dbCredentials: { url: config.databaseUrl },
});
