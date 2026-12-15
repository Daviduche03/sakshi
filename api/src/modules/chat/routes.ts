import { Router } from 'express';
import { fail } from '../../core/http/respond.js';
import { ChatHttpError, prepareChat, runChatStream } from './service.js';
import type { ChatStreamEvent } from './types.js';

export const chatRouter = Router();

chatRouter.post('/chat', async (req, res) => {
  // Pre-stream validation (400 bad body / 404 unknown case) answers plain
  // JSON before any SSE headers are sent.
  let prepared;
  try {
    prepared = await prepareChat(req.body);
  } catch (e) {
    if (e instanceof ChatHttpError) {
      return res.status(e.status).json({ error: e.message });
    }
    return fail(res, e);
  }

  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
  });
  res.flushHeaders();
  res.on('error', () => {});

  const emit = (evt: ChatStreamEvent): void => {
    if (res.writableEnded || res.destroyed) return;
    try {
      res.write(`event: ${evt.event}\ndata: ${JSON.stringify(evt.data)}\n\n`);
    } catch {}
  };

  try {
    await runChatStream(prepared, emit);
  } catch (e) {
    // runChatStream reports model/digest failures as SSE error events; this
    // is only a last-resort guard for unexpected throws after headers.
    try {
      emit({
        event: 'error',
        data: { error: e instanceof Error ? e.message : String(e) },
      });
    } catch {}
  } finally {
    if (!res.writableEnded) res.end();
  }
});
