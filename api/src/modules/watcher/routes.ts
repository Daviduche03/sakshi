import { Router } from 'express';
import { fail } from '../../core/http/respond.js';
import { runWatcherCycle } from './service.js';

export const watcherRouter = Router();

watcherRouter.post('/watcher/run', async (req, res) => {
  try {
    const topN = Number(req.body?.investigateTopN ?? 3);
    const result = await runWatcherCycle({
      investigateTopN: Number.isFinite(topN) ? topN : 3,
    });
    res.json(result);
  } catch (e) {
    fail(res, e);
  }
});
