import { and, asc, eq, sql } from 'drizzle-orm';
import { db } from '../../core/db/client.js';
import {
  cases, poolSnapshots, tokens, trades as tradesTable, walletActivity, wallets,
} from '../../core/db/schema.js';
import { getOhlcv, getPoolTrades, getToken, getTopHolders, getTopTraders, num } from '../providers/coingecko.js';
import { getWalletFundingRpc } from '../providers/funding.js';
import { runSignals, scoreHits, type SignalHit } from './signals.js';
import { insertSnapshot, recordFindingWithEvidence, upsertToken, HUMAN } from './service.js';
import { exitForMint } from '../providers/exit.js';

/**
 * Tools for the agent decision loop. The model chooses WHAT to call and
 * in what order; code enforces budgets/caps and computes every number.
 * runSignals is the only source of findings; recordFinding rejects
 * codes that runSignals did not return. Tool results are slim summaries
 * (raw provider payloads still land in the DB via the same upserts the
 * deterministic pipeline uses).
 */

export interface ToolCtx {
  caseId: string;
  mint: string;
  walletsTraced: Set<string>;
  candles: Awaited<ReturnType<typeof getOhlcv>>['candles'];
  hits: SignalHit[] | null;
  lastScore: number | null;
  recordedHitIdx: Set<number>;
  recordedCount: number;
  closed: boolean;
  fundingFailures: number;
  signalsStale: boolean;
  tokRaw: any;
  pool: any;
}

export function newToolCtx(caseId: string, mint: string): ToolCtx {
  return {
    caseId, mint,
    walletsTraced: new Set(), candles: [],
    hits: null, lastScore: null,
    recordedHitIdx: new Set(), recordedCount: 0, closed: false,
    fundingFailures: 0, signalsStale: false, tokRaw: null, pool: null,
  };
}

const strArg = (args: Record<string, unknown>, key: string): string =>
  typeof args[key] === 'string' ? (args[key] as string).trim() : '';

export const TOOL_DEFS = [
  { type: 'function', function: { name: 'getToken', description: 'Fetch token data + top pools from CoinGecko for a mint. Call this first.', parameters: { type: 'object', properties: { mint: { type: 'string', description: 'Token mint address' } }, required: ['mint'] } } },
  { type: 'function', function: { name: 'getPoolTrades', description: 'Fetch and store pool trades (up to 3 pages), then compute first buyers within 10s of pool creation.', parameters: { type: 'object', properties: { poolAddress: { type: 'string' } }, required: ['poolAddress'] } } },
  { type: 'function', function: { name: 'getTopHolders', description: 'Fetch and store top holders for a mint.', parameters: { type: 'object', properties: { mint: { type: 'string' } }, required: ['mint'] } } },
  { type: 'function', function: { name: 'getTopTraders', description: 'Fetch and store top traders (realized PnL leaders) for a mint.', parameters: { type: 'object', properties: { mint: { type: 'string' } }, required: ['mint'] } } },
  { type: 'function', function: { name: 'getOhlcv', description: 'Fetch minute OHLCV candles for a pool (used by exit/price-drop checks).', parameters: { type: 'object', properties: { poolAddress: { type: 'string' } }, required: ['poolAddress'] } } },
  { type: 'function', function: { name: 'getWalletFunding', description: 'Trace ONE wallet\u2019s first SOL funder (1 hop). Max 10 wallets per case. Use on early buyers, top holders, or top traders you suspect are linked.', parameters: { type: 'object', properties: { wallet: { type: 'string', description: 'Wallet address to trace' } }, required: ['wallet'] } } },
  { type: 'function', function: { name: 'getWalletFundingBatch', description: 'Trace first-funders for MANY wallets in ONE call (up to your remaining 10-wallet budget). Prefer this over repeated single traces.', parameters: { type: 'object', properties: { wallets: { type: 'array', items: { type: 'string' }, description: 'Wallet addresses to trace' } }, required: ['wallets'] } } },
  { type: 'function', function: { name: 'runSignals', description: 'Run all deterministic detection signals over collected data. Returns score and hits with observed/inferred text. Required before recordFinding and closeCase.', parameters: { type: 'object', properties: {} } } },
  { type: 'function', function: { name: 'recordFinding', description: 'Record every pending hit for a signal code returned by runSignals, with its evidence. Call once per code you want in the case file.', parameters: { type: 'object', properties: { code: { type: 'string', description: 'Signal code, e.g. SHARED_FUNDER' } }, required: ['code'] } } },
  { type: 'function', function: { name: 'closeCase', description: 'Finish the case. Verdict must match the score from runSignals (score>=40 means flagged).', parameters: { type: 'object', properties: { verdict: { type: 'string', enum: ['flagged', 'closed_no_pattern'] } }, required: ['verdict'] } } },
];

async function registryInsert(addresses: string[]) {
  for (const w of [...new Set(addresses)]) {
    await db.insert(wallets).values({ address: w }).onConflictDoNothing();
  }
}

async function tokenRow(mint: string) {
  const [row] = await db.select().from(tokens).where(eq(tokens.mint, mint));
  return row ?? null;
}

async function traceOneWallet(wallet: string, ctx: ToolCtx): Promise<any> {
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(wallet)) return { wallet, error: 'invalid wallet address' };
  if (ctx.fundingFailures >= 3) {
    return { wallet, error: 'funding RPC unavailable (repeated failures) - do not call funding tools again this run' };
  }
  const [existing] = await db.select().from(wallets).where(eq(wallets.address, wallet));
  if (existing?.fundingRaw) {
    ctx.walletsTraced.add(wallet);
    return { wallet, fundedBy: existing.fundedBy, fundedAt: existing.fundedAt?.toISOString() ?? null, cached: true };
  }
  if (ctx.walletsTraced.size >= 10) return { wallet, error: 'wallet trace budget exhausted (10 max per case)' };
  ctx.walletsTraced.add(wallet);
  try {
    const f = await getWalletFundingRpc(wallet);
    await db.insert(wallets).values({
      address: wallet, fundedBy: f.fundedBy,
      fundedAmountSol: f.fundedAmountSol?.toString() ?? null,
      fundedAt: f.fundedAt, fundingRaw: f.raw as any,
    }).onConflictDoUpdate({
      target: wallets.address,
      set: { fundedBy: f.fundedBy, fundedAmountSol: f.fundedAmountSol?.toString() ?? null, fundedAt: f.fundedAt, fundingRaw: f.raw as any },
    });
    ctx.signalsStale = true;
    return { wallet, fundedBy: f.fundedBy, fundedAt: f.fundedAt?.toISOString() ?? null, amountSol: f.fundedAmountSol, truncated: f.truncated };
  } catch (e) {
    ctx.fundingFailures++;
    ctx.signalsStale = true;
    return { wallet, error: e instanceof Error ? e.message : String(e) };
  }
}

export async function dispatchTool(name: string, args: Record<string, unknown>, ctx: ToolCtx): Promise<any> {
  switch (name) {
    case 'getToken': {
      const mint = strArg(args, 'mint') || ctx.mint;
      const tok = await getToken(mint);
      ctx.tokRaw = tok.raw;
      const pool = await upsertToken(mint, tok);
      ctx.pool = pool;
      await insertSnapshot(pool);
      return {
        symbol: tok.symbol, name: tok.name, priceUsd: tok.priceUsd,
        topPoolAddress: pool.poolAddress, dex: pool.dex,
        poolCreatedAt: pool.poolCreatedAt?.toISOString() ?? null,
        reserveUsd: pool.reserveUsd, volume24hUsd: pool.volume24hUsd,
        buys24h: pool.buys24h, sells24h: pool.sells24h,
      };
    }
    case 'getPoolTrades': {
      const poolAddress = strArg(args, 'poolAddress');
      if (!poolAddress) return { error: 'poolAddress is required' };
      const { trades: fetched } = await getPoolTrades(poolAddress, { maxPages: 3 });
      for (let i = 0; i < fetched.length; i += 200) {
        const chunk = fetched.slice(i, i + 200);
        await db.insert(tradesTable).values(chunk.map((t) => ({
          id: t.id, poolAddress, txHash: t.txHash, wallet: t.wallet, kind: t.kind,
          volumeUsd: t.volumeUsd?.toString() ?? null, blockTime: t.blockTime,
          isAnomalous: t.isAnomalous, raw: t.raw as any,
        }))).onConflictDoUpdate({
          target: tradesTable.id,
          set: { kind: sql`excluded.kind`, volumeUsd: sql`excluded.volume_usd`, blockTime: sql`excluded.block_time`, raw: sql`excluded.raw` },
        });
      }
      const all = await db.select().from(tradesTable).where(eq(tradesTable.poolAddress, poolAddress)).orderBy(asc(tradesTable.blockTime));
      const tok = await tokenRow(ctx.mint);
      const created = tok?.poolCreatedAt ?? null;
      const firstBuy = new Map<string, Date>();
      for (const t of all) if (t.kind === 'buy' && !firstBuy.has(t.wallet)) firstBuy.set(t.wallet, t.blockTime);
      const early = created
        ? [...firstBuy.entries()].filter(([, bt]) => +bt >= +created && +bt - +created <= 10_000).map(([w]) => w)
        : [];
      await db.delete(walletActivity).where(and(eq(walletActivity.tokenMint, ctx.mint), eq(walletActivity.role, 'early_buyer')));
      if (early.length) {
        await registryInsert(early);
        await db.insert(walletActivity).values(early.map((w) => ({
          tokenMint: ctx.mint, wallet: w, role: 'early_buyer', raw: { firstBuyAt: firstBuy.get(w) } as any,
        })));
      }
      return {
        tradesStored: all.length,
        buys: all.filter((t) => t.kind === 'buy').length,
        sells: all.filter((t) => t.kind === 'sell').length,
        volumeUsd: Math.round(all.reduce((s, t) => s + Math.abs(num(t.volumeUsd) ?? 0), 0)),
        earlyBuyers: early.slice(0, 12).map((w) => ({ wallet: w, firstBuyAt: firstBuy.get(w)?.toISOString() })),
      };
    }
    case 'getTopHolders': {
      const mint = strArg(args, 'mint') || ctx.mint;
      const { holders } = await getTopHolders(mint);
      await db.delete(walletActivity).where(and(eq(walletActivity.tokenMint, mint), eq(walletActivity.role, 'top_holder')));
      await registryInsert(holders.map((h) => h.address));
      if (holders.length) {
        await db.insert(walletActivity).values(holders.map((h) => ({
          tokenMint: mint, wallet: h.address, role: 'top_holder',
          pctSupply: h.pctSupply?.toString() ?? null,
          realizedPnlUsd: h.realizedPnlUsd?.toString() ?? null, raw: h.raw as any,
        })));
      }
      return { count: holders.length, holders: holders.slice(0, 10).map((h) => ({ wallet: h.address, pctSupply: h.pctSupply, valueUsd: h.valueUsd, label: h.label })) };
    }
    case 'getTopTraders': {
      const mint = strArg(args, 'mint') || ctx.mint;
      const { traders } = await getTopTraders(mint);
      await db.delete(walletActivity).where(and(eq(walletActivity.tokenMint, mint), eq(walletActivity.role, 'top_trader')));
      await registryInsert(traders.map((t) => t.address));
      if (traders.length) {
        await db.insert(walletActivity).values(traders.map((t) => ({
          tokenMint: mint, wallet: t.address, role: 'top_trader',
          realizedPnlUsd: t.realizedPnlUsd?.toString() ?? null,
          totalBuyUsd: t.totalBuyUsd?.toString() ?? null,
          totalSellUsd: t.totalSellUsd?.toString() ?? null,
          raw: t.raw as any,
        })));
      }
      return { count: traders.length, traders: traders.slice(0, 10).map((t) => ({ wallet: t.address, realizedPnlUsd: t.realizedPnlUsd, totalBuyUsd: t.totalBuyUsd, totalSellUsd: t.totalSellUsd })) };
    }
    case 'getOhlcv': {
      const poolAddress = strArg(args, 'poolAddress');
      if (!poolAddress) return { error: 'poolAddress is required' };
      const { candles } = await getOhlcv(poolAddress, 'minute', 1);
      ctx.candles = candles;
      if (!candles.length) return { candles: 0 };
      const closes = candles.map((c) => c.close);
      return { candles: candles.length, firstClose: closes[0], lastClose: closes[closes.length - 1], minClose: Math.min(...closes), maxClose: Math.max(...closes) };
    }
    case 'getWalletFunding': {
      const wallet = strArg(args, 'wallet');
      return traceOneWallet(wallet, ctx);
    }
    case 'getWalletFundingBatch': {
      const list = Array.isArray(args.wallets) ? (args.wallets as unknown[]).filter((w) => typeof w === 'string') as string[] : [];
      const results: any[] = [];
      for (const w of list.slice(0, 10)) {
        results.push(await traceOneWallet(w, ctx));
        if (ctx.fundingFailures >= 3) break;
      }
      return { traced: results.length, results };
    }
    case 'runSignals': {
      const tok = await tokenRow(ctx.mint);
      if (!tok) return { error: 'token not found in DB - call getToken first' };
      const poolAddress = tok.poolAddress;
      const allTrades = await db.select().from(tradesTable).where(eq(tradesTable.poolAddress, poolAddress)).orderBy(asc(tradesTable.blockTime));
      const acts = await db.select().from(walletActivity).where(eq(walletActivity.tokenMint, ctx.mint));
      const holders = acts.filter((a) => a.role === 'top_holder')
        .filter((a) => a.wallet !== poolAddress && !/^LP$/i.test(((a.raw as any)?.label ?? '') as string))
        .sort((a, b) => Number(b.pctSupply ?? 0) - Number(a.pctSupply ?? 0))
        .map((a) => ({ wallet: a.wallet, pctSupply: num(a.pctSupply), valueUsd: num((a.raw as any)?.value), label: (a.raw as any)?.label ?? null }));
      const traders = acts.filter((a) => a.role === 'top_trader')
        .map((a) => ({ wallet: a.wallet, realizedPnlUsd: num(a.realizedPnlUsd), totalBuyUsd: num(a.totalBuyUsd) }));
      const earlyBuyers = acts.filter((a) => a.role === 'early_buyer').map((a) => a.wallet);
      const universe = [...new Set([...earlyBuyers, ...holders.map((h) => h.wallet), ...traders.map((t) => t.wallet)])];
      const fundingAll = await db.select().from(wallets);
      const byAddr = new Map(fundingAll.map((r) => [r.address, r]));
      const funding = new Map(universe.map((w) => [w, {
        fundedBy: byAddr.get(w)?.fundedBy ?? null,
        funderLabel: byAddr.get(w)?.funderLabel ?? null,
        fundedAt: byAddr.get(w)?.fundedAt ?? null,
        fundedAmountSol: byAddr.get(w)?.fundedAmountSol ? Number(byAddr.get(w)!.fundedAmountSol) : null,
      }]));
      const freq = await db.select({ fundedBy: wallets.fundedBy, n: sql<number>`count(*)::int` })
        .from(wallets).where(sql`${wallets.fundedBy} is not null`)
        .groupBy(wallets.fundedBy).having(sql`count(*) >= 15`);
      const snaps = await db.select().from(poolSnapshots).where(eq(poolSnapshots.poolAddress, poolAddress)).orderBy(asc(poolSnapshots.takenAt));
      if (!ctx.candles.length) {
        try { ctx.candles = (await getOhlcv(poolAddress, 'minute', 1)).candles; } catch {}
      }
      const hits: SignalHit[] = runSignals({
        mint: ctx.mint, poolAddress, poolCreatedAt: tok.poolCreatedAt,
        trades: allTrades.map((t) => ({ wallet: t.wallet, kind: t.kind, volumeUsd: num(t.volumeUsd), blockTime: t.blockTime, txHash: t.txHash })),
        holders, traders, funding,
        snapshots: snaps.map((s) => ({ takenAt: s.takenAt, reserveUsd: num(s.reserveUsd), priceUsd: num(s.priceUsd) })),
        dex: snaps[snaps.length - 1]?.dex ?? null,
        candles: ctx.candles, frequentFunders: new Set(freq.map((r) => r.fundedBy as string)), earlyBuyers,
      });
      ctx.hits = hits;
      ctx.lastScore = scoreHits(hits);
      ctx.signalsStale = false;
      return {
        score: ctx.lastScore,
        hits: hits.map((h) => ({ code: h.code, observed: h.observed, inference: h.inference, evidenceCount: h.evidence.length })),
      };
    }
    case 'recordFinding': {
      const code = strArg(args, 'code');
      if (!ctx.hits) return { error: 'run runSignals first' };
      const inferredConfidence = ctx.hits.length >= 3 ? 'medium' : 'low';
      let recorded = 0;
      for (let i = 0; i < ctx.hits.length; i++) {
        const hit = ctx.hits[i];
        if (hit.code !== code || ctx.recordedHitIdx.has(i)) continue;
        const ids = await recordFindingWithEvidence(ctx.caseId, hit, inferredConfidence);
        if (ids.length) { ctx.recordedHitIdx.add(i); ctx.recordedCount++; recorded++; }
      }
      if (!recorded) return { error: `no unrecorded hit for code ${code} from the last runSignals` };
      return { recorded, code };
    }
    case 'closeCase': {
      if (ctx.lastScore === null) return { error: 'run runSignals first' };
      const expected = ctx.lastScore >= 40 ? 'flagged' : 'closed_no_pattern';
      const verdict = strArg(args, 'verdict');
      if (verdict && verdict !== expected) {
        return { error: `score ${ctx.lastScore} requires verdict ${expected}` };
      }
      const codes = [...new Set((ctx.hits ?? []).map((h) => h.code))];
      const headline = codes.length
        ? `${ctx.mint.slice(0, 4)}…: ${codes.slice(0, 3).map((c) => HUMAN[c] ?? c).join(' · ')}`
        : 'No pattern found';
      const summary = codes.length
        ? `Score ${ctx.lastScore}/100 via agent loop. Signals: ${codes.join(', ')}. Automated, evidence-linked observations needing human review.`
        : `No rug-style pattern reached thresholds (agent loop).`;
      await db.update(cases).set({
        status: expected as any, score: ctx.lastScore, headline, summary, updatedAt: new Date(),
      }).where(eq(cases.id, ctx.caseId));
      try {
        const attrs: any = ctx.tokRaw?.data?.attributes ?? {};
        let exitSnap: unknown = null;
        try { exitSnap = await exitForMint(ctx.mint, ctx.pool?.reserveUsd ?? null); } catch {}
        if (!ctx.candles.length && ctx.pool?.poolAddress) {
          try { ctx.candles = (await getOhlcv(ctx.pool.poolAddress, 'minute', 1)).candles; } catch {}
        }
        await db.update(cases).set({
          payload: {
            v: 1, snapshotAt: new Date().toISOString(),
            stats: {
              priceUsd: num(attrs.price_usd), marketCapUsd: num(attrs.market_cap_usd),
              fdvUsd: num(attrs.fdv_usd), totalSupply: attrs.total_supply ?? null,
              pool: ctx.pool ? { address: ctx.pool.poolAddress, dex: ctx.pool.dex, reserveUsd: ctx.pool.reserveUsd, createdAt: ctx.pool.poolCreatedAt?.toISOString() ?? null } : null,
            },
            candles: ctx.candles.slice(-1000),
            exit: exitSnap,
          } as any,
          updatedAt: new Date(),
        }).where(eq(cases.id, ctx.caseId));
      } catch {}
      ctx.closed = true;
      return { closed: true, score: ctx.lastScore, status: expected };
    }
    default:
      return { error: `unknown tool ${name}` };
  }
}

export { HUMAN as TOOL_HUMAN_LABELS };
