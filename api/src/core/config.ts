import 'dotenv/config';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

// Load root .env (repo root) regardless of cwd; fall back to api/.env
const here = dirname(fileURLToPath(import.meta.url)); // api/src/core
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

function envOr(name: string, fallback: string): string {
  const v = process.env[name]?.trim();
  return v ? v : fallback;
}

export const config = {
  // Single-file SQLite database (better-sqlite3). Override with SQLITE_PATH.
  // Vercel's filesystem is read-only except /tmp, so default there.
  sqlitePath:
    process.env.SQLITE_PATH ??
    (process.env.VERCEL ? '/tmp/sakshi.db' : './data/sakshi.db'),
  coingeckoApiKey: process.env.COINGECKO_API_KEY ?? '',
  coingeckoBaseUrl:
    process.env.COINGECKO_BASE_URL ?? 'https://pro-api.coingecko.com/api/v3',
  solanaRpcUrl:
    process.env.SOLANA_RPC_URL ?? 'https://api.mainnet-beta.solana.com',
  // AI layer (Muse Ember 1.1). Meta Model API by default; OpenCode Zen free
  // variant: AI_BASE_URL=https://opencode.ai/inference/openai/v1
  //          AI_MODEL=muse-ember-1.1-free
  aiApiKey:
    process.env.AI_API_KEY?.trim() ||
    process.env.MODEL_API_KEY?.trim() ||
    process.env.MUSE_API_KEY?.trim() ||
    '',
  aiBaseUrl: envOr('AI_BASE_URL', 'https://api.meta.ai/v1').replace(/\/+$/, ''),
  aiModel: envOr('AI_MODEL', 'muse-ember-1.1'),
  // Web intelligence: Firecrawl (search + scrape in one API).
  firecrawlApiKey: process.env.FIRECRAWL_API_KEY?.trim() || '',
  // Embeddings: Gemini (free tier). 768-dim truncated+renormalized vectors.
  geminiApiKey: process.env.GEMINI_API_KEY?.trim() || '',
  geminiEmbedModel: envOr('GEMINI_EMBED_MODEL', 'gemini-embedding-001'),
  embeddingDims: 768,
  firecrawlBaseUrl: envOr('FIRECRAWL_BASE_URL', 'https://api.firecrawl.dev/v2'),
  apiPort: Number(process.env.API_PORT ?? 3001),
  watchIntervalMs: Number(process.env.WATCH_INTERVAL_MS ?? 5 * 60 * 1000),
  minReserveUsd: Number(process.env.MIN_RESERVE_USD ?? 5000),
  // Agent budgets (build-scope § budgets)
  maxToolCallsPerRun: 15,
  maxWalletsTraced: 10,
  feedThreshold: 40,
};

export const hasCoingeckoKey = () => config.coingeckoApiKey.trim().length > 0;
export const hasAiKey = () => config.aiApiKey.trim().length > 0;
export const hasFirecrawlKey = () => config.firecrawlApiKey.trim().length > 0;
export const hasGeminiKey = () => config.geminiApiKey.trim().length > 0;
