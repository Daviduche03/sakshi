import { createApp } from './src/app.js';

/**
 * Vercel entrypoint for the api service (see vercel.json: services.api).
 * Vercel's Express preset wraps the default-exported app as a serverless
 * handler. Local/Docker runs still use src/main.ts (listen + watcher).
 * The service receives the original request path (routing docs: the
 * /api prefix is preserved), so the /api mounts in routes.ts apply as-is.
 */
export default createApp();
