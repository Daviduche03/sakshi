import { Router } from 'express';
import { eq } from 'drizzle-orm';
import { db } from '../../core/db/client.js';
import { poolSnapshots, tokens } from '../../core/db/schema.js';
import { fail } from '../../core/http/respond.js';
import { num } from './coingecko.js';
import { exitForMint } from './exit.js';

export const providersRouter = Router();

providersRouter.get('/exit', async (req, res) => {
  try {
    const mint = typeof req.query.mint === 'string' ? req.query.mint : '';
    if (!mint) return res.status(400).json({ error: 'mint query param required' });
    const [tok] = await db.select().from(tokens).where(eq(tokens.mint, mint));
    let peak: number | null = null;
    if (tok) {
      const snaps = await db
        .select()
        .from(poolSnapshots)
        .where(eq(poolSnapshots.poolAddress, tok.poolAddress));
      if (snaps.length) peak = Math.max(...snaps.map((s) => num(s.reserveUsd) ?? 0));
    }
    const r = await exitForMint(mint, peak);
    res.json({ mint, ...r, attribution: 'Data by Coingecko API' });
  } catch (e) {
    fail(res, e);
  }
});
