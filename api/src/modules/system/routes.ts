import { Router } from 'express';
import { config, hasAiKey, hasCoingeckoKey, hasFirecrawlKey } from '../../core/config.js';
import { sqlite } from '../../core/db/client.js';

export const systemRouter = Router();

systemRouter.get('/health', async (_req, res) => {
  let dbOk = false;
  try {
    sqlite.prepare('select 1').get();
    dbOk = true;
  } catch {}
  res.json({
    ok: true,
    db: dbOk,
    coingeckoKey: hasCoingeckoKey(),
    ai: { enabled: hasAiKey(), model: hasAiKey() ? config.aiModel : null },
    webIntel: { firecrawl: hasFirecrawlKey() },
    at: new Date().toISOString(),
  });
});
