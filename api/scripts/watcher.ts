import { config, hasCoingeckoKey } from '../src/core/config.js';
import { runWatcherCycle } from '../src/modules/watcher/service.js';
import { pool } from '../src/core/db/client.js';

if (!hasCoingeckoKey()) {
  console.error('COINGECKO_API_KEY missing — set it in repo-root .env before starting the watcher.');
  process.exit(1);
}

async function cycle() {
  const started = Date.now();
  try {
    const r = await runWatcherCycle({ investigateTopN: 3, pages: 2 });
    console.log(`[watcher ${new Date().toISOString()}] seen=${r.seen} new=${r.newTokens.length} cases=${r.casesOpened.join(',') || '-'} (${Date.now() - started}ms)`);
  } catch (e) {
    console.error('[watcher] cycle failed:', e instanceof Error ? e.message : e);
  }
}

await cycle();
const timer = setInterval(cycle, config.watchIntervalMs);
console.log(`[watcher] running every ${config.watchIntervalMs / 1000}s. Ctrl-C to stop.`);
process.on('SIGINT', async () => { clearInterval(timer); await pool.end(); process.exit(0); });
