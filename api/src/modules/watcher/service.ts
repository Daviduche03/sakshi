import { eq } from 'drizzle-orm';
import { db } from '../../core/db/client.js';
import { poolSnapshots, tokens } from '../../core/db/schema.js';
import { config } from '../../core/config.js';
import { listNewPools } from '../providers/coingecko.js';
import { investigateCase, openCase, recheckFlagged } from '../agent/service.js';

const WSOL = 'So11111111111111111111111111111111111111112';

function triageScore(p: {
  reserveUsd: number | null; volume24hUsd: number | null;
  buyers24h: number | null; sellers24h: number | null;
  priceChangeH24: number | null; buys24h: number | null; sells24h: number | null;
}): number {
  let s = 0;
  if ((p.reserveUsd ?? 0) >= 50_000) s += 3; else if ((p.reserveUsd ?? 0) >= config.minReserveUsd) s += 1;
  if ((p.buyers24h ?? 0) >= 20) s += 2; else if ((p.buyers24h ?? 0) >= 5) s += 1;
  if ((p.buys24h ?? 0) > (p.sells24h ?? 0) * 1.5 && (p.buys24h ?? 0) >= 10) s += 1;
  if (Math.abs(p.priceChangeH24 ?? 0) >= 50) s += 1;
  s += Math.min(2, (p.volume24hUsd ?? 0) / 100_000);
  return s;
}

export async function runWatcherCycle(opts: { investigateTopN?: number; pages?: number } = {}) {
  const topN = opts.investigateTopN ?? 3;
  const pages = opts.pages ?? 2;
  const seen: string[] = [];
  const inserted: string[] = [];
  const triaged: { mint: string; symbol: string | null; reserveUsd: number | null; score: number; _pool?: unknown }[] = [];
  const casesOpened: string[] = [];

  for (let page = 1; page <= pages; page++) {
    const { pools } = await listNewPools(page);
    for (const p of pools) {
      const mint = p.baseMint ?? p.mint;
      if (!mint || mint === WSOL || !p.poolAddress) continue;
      if ((p.reserveUsd ?? 0) < config.minReserveUsd) continue;
      seen.push(mint);

      const [existing] = await db.select().from(tokens).where(eq(tokens.mint, mint));
      if (!existing) {
        await db.insert(tokens).values({
          mint, symbol: p.symbol, name: p.name, poolAddress: p.poolAddress,
          poolCreatedAt: p.poolCreatedAt, raw: p.raw as any,
        }).onConflictDoNothing();
        if ((await db.select().from(tokens).where(eq(tokens.mint, mint))).length) inserted.push(mint);
      }
      await db.insert(poolSnapshots).values({
        poolAddress: p.poolAddress,
        reserveUsd: p.reserveUsd?.toString() ?? null,
        priceUsd: p.priceUsd?.toString() ?? null,
        volume24hUsd: p.volume24hUsd?.toString() ?? null,
        buys24h: p.buys24h, sells24h: p.sells24h,
        baseTokenBalance: p.baseTokenBalance?.toString() ?? null,
        quoteTokenBalance: p.quoteTokenBalance?.toString() ?? null,
        quoteTokenPriceUsd: p.quoteTokenPriceUsd?.toString() ?? null,
        dex: p.dex, raw: p.raw as any,
      });
      triaged.push({ mint, symbol: p.symbol, reserveUsd: p.reserveUsd, score: triageScore(p) });
      // keep triage pool with its pool info for opening
      (triaged[triaged.length - 1] as any)._pool = p;
    }
  }

  triaged.sort((a, b) => b.score - a.score || (b.reserveUsd ?? 0) - (a.reserveUsd ?? 0));
  let investigated = 0;
  for (const t of triaged) {
    if (investigated >= topN) break;
    if (!inserted.includes(t.mint)) continue; // only auto-open for newly seen tokens
    try {
      const opened = await openCase(t.mint, 'agent');
      await investigateCase(opened.caseId);
      casesOpened.push(opened.caseId);
      investigated++;
    } catch (e) {
      console.warn('[watcher] investigate failed', t.mint, (e as Error).message);
    }
  }

  const rechecked = await recheckFlagged(3);
  const clean = triaged.map(({ _pool, ...rest }) => rest);
  return {
    seen: seen.length, newTokens: inserted, snapshots: seen.length,
    triaged: clean.slice(0, 10), casesOpened, rechecked,
    at: new Date().toISOString(),
  };
}
