import express, { type Express } from 'express';
import cors from 'cors';
import { registerRoutes } from './routes.js';

export function createApp(): Express {
  const app = express();
  app.use(cors());
  app.use(express.json());
  registerRoutes(app);
  return app;
}
