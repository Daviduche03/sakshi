import type { Response } from 'express';

export const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function fail(res: Response, e: unknown, status = 500): void {
  const msg = e instanceof Error ? e.message : String(e);
  console.error('[api]', msg);
  const s = /COINGECKO_API_KEY|no pool found|not found/i.test(msg) ? 502 : status;
  res.status(s).json({ error: msg });
}
