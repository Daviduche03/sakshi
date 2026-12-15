import { config, hasCoingeckoKey } from './core/config.js';
import { sqlite } from './core/db/client.js';
import { log } from './core/log.js';
import { createApp } from './app.js';
import { runWatcherCycle } from './modules/watcher/index.js';

const app = createApp();

const server = app.listen(config.apiPort, () => {
  log('info', 'server_listening', {
    port: config.apiPort,
    coingeckoKey: hasCoingeckoKey(),
  });
  if (process.env.ENABLE_WATCHER === '1' && hasCoingeckoKey()) {
    log('info', 'watcher_enabled', { intervalMs: config.watchIntervalMs });
    setInterval(() => {
      runWatcherCycle({ investigateTopN: 3 }).catch((e) =>
        log('error', 'watcher_cycle_failed', { error: String(e) }),
      );
    }, config.watchIntervalMs);
  }
});

let shuttingDown = false;
async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  log('info', 'shutdown_started', { signal });
  server.close();
  sqlite.close();
  process.exit(0);
}
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
