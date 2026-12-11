import type { Express } from 'express';
import { systemRouter } from './modules/system/index.js';
import { casesRouter } from './modules/cases/index.js';
import { providersRouter } from './modules/providers/index.js';
import { tracerRouter } from './modules/tracer/index.js';
import { watcherRouter } from './modules/watcher/index.js';

/**
 * Mount order follows the dependency flow: system health first, then the
 * case feed/detail surface, provider-backed exit exposure, and finally the
 * watcher trigger used for the demo.
 */
export function registerRoutes(app: Express): void {
  app.use('/api', systemRouter);
  app.use('/api', casesRouter);
  app.use('/api', providersRouter);
  app.use('/api', tracerRouter);
  app.use('/api', watcherRouter);
}
