import 'dotenv/config';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

// Load root .env (repo root) regardless of cwd; fall back to apps/api/.env
const here = dirname(fileURLToPath(import.meta.url)); // apps/api/src
const candidates = [
  join(here, '../../../.env'), // repo root
  join(here, '../../.env'),
  join(process.cwd(), '.env'),
  join(process.cwd(), '../../.env'),
];
for (const p of candidates) {
  if (existsSync(p)) {
    dotenv.config({ path: p });
    break;
  }
}

export const config = {
  databaseUrl:
    process.env.DATABASE_URL ??
    'postgres://trace:trace@localhost:5434/trace',
  coingeckoApiKey: process.env.COINGECKO_API_KEY ?? '',
  coingeckoBaseUrl:
    process.env.COINGECKO_BASE_URL ?? 'https://pro-api.coingecko.com/api/v3',
  solanaRpcUrl:
    process.env.SOLANA_RPC_URL ?? 'https://api.mainnet-beta.solana.com',
  apiPort: Number(process.env.API_PORT ?? 3001),
  watchIntervalMs: Number(process.env.WATCH_INTERVAL_MS ?? 5 * 60 * 1000),
  minReserveUsd: Number(process.env.MIN_RESERVE_USD ?? 5000),
  // Agent budgets (build-scope § budgets)
  maxToolCallsPerRun: 15,
  maxWalletsTraced: 10,
  feedThreshold: 40,
};

export const hasCoingeckoKey = () => config.coingeckoApiKey.trim().length > 0;
