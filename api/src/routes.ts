import type { Express } from 'express';
import { systemRouter } from './modules/system/index.js';
import { casesRouter } from './modules/cases/index.js';
import { providersRouter } from './modules/providers/index.js';
import { tracerRouter } from './modules/tracer/index.js';
import { watcherRouter } from './modules/watcher/index.js';
import { chatRouter } from './modules/chat/index.js';
import { authRouter, authGuard } from './modules/auth/index.js';

/**
 * Mount order: auth guard first (public paths self-skip: /api/health,
 * /api/auth/*), then auth routes, system health, the case feed/detail
 * surface, provider-backed exit exposure, watcher trigger (demo), chat.
 */
export function registerRoutes(app: Express): void {
  app.use('/api', authGuard);
  app.use('/api', authRouter);
  app.use('/api', systemRouter);
  app.use('/api', casesRouter);
  app.use('/api', providersRouter);
  app.use('/api', tracerRouter);
  app.use('/api', watcherRouter);
  app.use('/api', chatRouter);
}
