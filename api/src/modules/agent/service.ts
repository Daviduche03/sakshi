import type { OpenCaseResult } from './types.js';
export type { OpenCaseResult } from './types.js';

import { and, asc, desc, eq, gte, inArray, sql } from 'drizzle-orm';
import { db } from '../../core/db/client.js';
import {
  agentToolCalls, cases, evidence as evidenceTable, findings, poolSnapshots,
  tokens, trades as tradesTable, walletActivity, wallets,
} from '../../core/db/schema.js';
import { config, hasAiKey, hasGeminiKey } from '../../core/config.js';
import { embedCaseById } from '../embeddings/service.js';
import { generateCaseExplanations } from './explain.js';
import { publishCaseEvent } from './events.js';
import {
  getOhlcv, getPoolTrades, getToken, getTopHolders, getTopTraders, num,
  type PoolInfo,
} from '../providers/coingecko.js';
import { getWalletFundingRpc } from '../providers/funding.js';
import { exitForMint } from '../providers/exit.js';
import { summarizeCase } from './ai.js';
import { hasFirecrawlKey } from '../../core/config.js';
import { collectWebIntel, webEvidenceForCase } from '../webintel/service.js';
import { identifyActorsForCase } from '../actors/service.js';
import { runSignals, scoreHits, solscanAcct, type SignalHit } from './signals.js';

/**
 * Agent runtime. Code counts and matches; findings can only be recorded
 * through recordFinding(), which rejects any finding with zero evidence.
 * One "tool call" = one orchestration step below (budget: <=15 per run);
 * wallet funding is traced for at most 10 wallets in a single batch call.
 * Case headline/summary are deterministic templates over finding ids —
 * no claim is written that the data does not hold.
 */

class Budget {
  count = 0;
  constructor(private caseId: string, private max: number) {}
  async run<T>(tool: string, input: unknown, fn: () => Promise<T>): Promise<T> {
    if (this.count >= this.max) {
      throw new Error(`tool budget exceeded (${this.max}) before ${tool}`);
    }
    this.count++;
    const started = Date.now();
    try {
      const output = await fn();
      await db.insert(agentToolCalls).values({
        caseId: this.caseId, tool, input: input as any,
        output: summarizeOutput(output), ms: Date.now() - started,
      });
      publishCaseEvent(this.caseId, { type: 'tool-output-available', toolName: tool, output: summarizeOutput(output) });
      return output;
    } catch (e) {
      await db.insert(agentToolCalls).values({
        caseId: this.caseId, tool, input: input as any, output: null,
        ms: Date.now() - started,
        error: e instanceof Error ? e.message : String(e),
      });
      publishCaseEvent(this.caseId, { type: 'tool-error', toolName: tool, error: e instanceof Error ? e.message : String(e) });
      throw e;
    }
  }
}

function summarizeOutput(output: unknown): any {
  // Keep trace rows readable without dumping raw provider payloads (raw is in DB).
  if (Array.isArray(output)) return { count: output.length, sample: output.slice(0, 3) };
  if (output && typeof output === 'object') {
    const o = output as Record<string, unknown>;
    const slim: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(o)) {
      if (k === 'raw' || k === 'itemRaw') continue;
      slim[k] = Array.isArray(v) ? { count: v.length, sample: (v as any[]).slice(0, 3) } : v;
    }
    return slim;
  }
  return output ?? null;
}

export function topPool(pools: PoolInfo[]): PoolInfo | null {
  return [...pools].sort((a, b) => (b.reserveUsd ?? 0) - (a.reserveUsd ?? 0))[0] ?? null;
}

export async function upsertToken(mint: string, tok: Awaited<ReturnType<typeof getToken>>) {
  const pool = topPool(tok.pools);
  if (!pool?.poolAddress) throw new Error(`no pool found for token ${mint}`);
  await db.insert(tokens).values({
    mint, symbol: tok.symbol, name: tok.name,
    poolAddress: pool.poolAddress, poolCreatedAt: pool.poolCreatedAt,
    raw: tok.raw as any,
  }).onConflictDoUpdate({
    target: tokens.mint,
    set: { symbol: tok.symbol, name: tok.name, poolAddress: pool.poolAddress, poolCreatedAt: pool.poolCreatedAt, raw: tok.raw as any },
  });
  return pool;
}

export async function insertSnapshot(pool: PoolInfo) {
  await db.insert(poolSnapshots).values({
    poolAddress: pool.poolAddress,
    reserveUsd: pool.reserveUsd?.toString() ?? null,
    priceUsd: pool.priceUsd?.toString() ?? null,
    volume24hUsd: pool.volume24hUsd?.toString() ?? null,
    buys24h: pool.buys24h, sells24h: pool.sells24h,
    baseTokenBalance: pool.baseTokenBalance?.toString() ?? null,
    quoteTokenBalance: pool.quoteTokenBalance?.toString() ?? null,
    quoteTokenPriceUsd: pool.quoteTokenPriceUsd?.toString() ?? null,
    dex: pool.dex, raw: pool.raw as any,
  });
}


export async function openCase(mint: string, openedBy: 'agent' | 'user' = 'agent'): Promise<OpenCaseResult> {
  const tok = await getToken(mint);
  const pool = await upsertToken(mint, tok);
  await insertSnapshot(pool);
  const active = await db.select().from(cases)
    .where(and(eq(cases.tokenMint, mint), inArray(cases.status, ['investigating', 'flagged'])))
    .orderBy(desc(cases.openedAt)).limit(1);
  if (active[0]) return { caseId: active[0].id, tokenMint: mint, poolAddress: pool.poolAddress };
  const [row] = await db.insert(cases).values({
    tokenMint: mint, subjectType: 'token', subjectId: mint, kind: 'rug', openedBy,
  }).returning({ id: cases.id });
  return { caseId: row.id, tokenMint: mint, poolAddress: pool.poolAddress };
}

export const HUMAN: Record<string, string> = {
  SHARED_FUNDER: 'shared wallet funding',
  COORDINATED_EXIT: 'coordinated selling',
  EARLY_BUNDLE: 'early coordinated buys',
  LIQUIDITY_DRAIN: 'liquidity drain',
  CONCENTRATION: 'concentrated holders',
  PNL_SKEW: 'clustered profits',
  PROFIT_CONCENTRATION: 'concentrated early profits',
  SINGLE_WHALE_EXIT: 'single-wallet exit',
  SLOW_DRIP_EXIT: 'slow-drip exit',
  FRESH_FUNDED: 'freshly funded wallets',
  WASH_PATTERN: 'wash trading pattern',
  FANOUT_FUNDER: 'shared-service funding',
};

export async function investigateCase(caseId: string) {
  // Agent decision loop (model steers, code computes) when enabled;
  // any loop failure before findings are recorded falls back here.
  if (hasAiKey() && process.env.AI_AGENT_LOOP === '1') {
    try {
      const { runAgentLoop } = await import('./loop.js');
      return await runAgentLoop(caseId);
    } catch (e) {
      console.warn('[agent] decision loop failed, falling back to deterministic pipeline:', e instanceof Error ? e.message : e);
    }
  }
  return investigateDeterministic(caseId);
}

async function investigateDeterministic(caseId: string) {
  const [caseRow] = await db.select().from(cases).where(eq(cases.id, caseId));
  if (!caseRow) throw new Error(`case ${caseId} not found`);
  if (caseRow.subjectType !== 'token') throw new Error('investigateCase only supports token (rug) cases; transaction/wallet subjects are traced via the transaction/wallet tracing endpoints');
  const mint = caseRow.tokenMint ?? caseRow.subjectId;
  const budget = new Budget(caseId, config.maxToolCallsPerRun);
  await db.update(cases).set({ status: 'investigating', updatedAt: new Date() }).where(eq(cases.id, caseId));

  // --- Collect ---
  const tok = await budget.run('getToken', { mint }, () => getToken(mint));
  const pool = await upsertToken(mint, tok);
  await insertSnapshot(pool);
  const poolAddress = pool.poolAddress;
  const poolCreatedAt = pool.poolCreatedAt;

  const { trades: fetched } = await budget.run('getPoolTrades', { poolAddress }, () =>
    getPoolTrades(poolAddress, { maxPages: 3 }));
  if (fetched.length) {
    for (let i = 0; i < fetched.length; i += 200) {
      const chunk = fetched.slice(i, i + 200);
      await db.insert(tradesTable).values(chunk.map((t) => ({
        id: t.id, poolAddress, txHash: t.txHash, wallet: t.wallet, kind: t.kind,
        volumeUsd: t.volumeUsd?.toString() ?? null, blockTime: t.blockTime,
        isAnomalous: t.isAnomalous, raw: t.raw as any,
      }))).onConflictDoUpdate({
        target: tradesTable.id,
        set: { txHash: sql`excluded.tx_hash`, wallet: sql`excluded.wallet`, kind: sql`excluded.kind`, volumeUsd: sql`excluded.volume_usd`, blockTime: sql`excluded.block_time`, raw: sql`excluded.raw` },
      });
    }
  }
  const allTrades = await db.select().from(tradesTable)
    .where(eq(tradesTable.poolAddress, poolAddress)).orderBy(asc(tradesTable.blockTime));

  // Holders / traders (Beta, Analyst+) — failures degrade gracefully, logged.
  let holders: Awaited<ReturnType<typeof getTopHolders>>['holders'] = [];
  let traders: Awaited<ReturnType<typeof getTopTraders>>['traders'] = [];
  try {
    const r = await budget.run('getTopHolders', { mint }, () => getTopHolders(mint));
    holders = r.holders;
  } catch (e) { console.warn('[agent] top holders failed:', (e as Error).message); }
  try {
    const r = await budget.run('getTopTraders', { mint }, () => getTopTraders(mint));
    traders = r.traders;
  } catch (e) { console.warn('[agent] top traders failed:', (e as Error).message); }

  let candles: Awaited<ReturnType<typeof getOhlcv>>['candles'] = [];
  try {
    const r = await budget.run('getOhlcv', { poolAddress, timeframe: 'minute' }, () =>
      getOhlcv(poolAddress, 'minute', 1));
    candles = r.candles;
  } catch (e) { console.warn('[agent] ohlcv failed:', (e as Error).message); }

  // --- Compute: early buyers + wallet activity ---
  const firstBuy = new Map<string, Date>();
  for (const t of allTrades) {
    if (t.kind === 'buy' && !firstBuy.has(t.wallet)) firstBuy.set(t.wallet, t.blockTime);
  }
  const earlyBuyers = poolCreatedAt
    ? [...firstBuy.entries()]
        .filter(([, bt]) => +bt >= +poolCreatedAt && +bt - +poolCreatedAt <= 10_000)
        .map(([w]) => w)
    : [];

  await db.delete(walletActivity).where(eq(walletActivity.tokenMint, mint));
  const activityRows: (typeof walletActivity.$inferInsert)[] = [];
  for (const w of earlyBuyers) {
    activityRows.push({ tokenMint: mint, wallet: w, role: 'early_buyer', raw: { firstBuyAt: firstBuy.get(w) } as any });
  }
  for (const h of holders) {
    activityRows.push({ tokenMint: mint, wallet: h.address, role: 'top_holder', pctSupply: h.pctSupply?.toString() ?? null, realizedPnlUsd: h.realizedPnlUsd?.toString() ?? null, raw: h.raw as any });
  }
  for (const t of traders) {
    activityRows.push({ tokenMint: mint, wallet: t.address, role: 'top_trader', pctSupply: null, realizedPnlUsd: t.realizedPnlUsd?.toString() ?? null, totalBuyUsd: t.totalBuyUsd?.toString() ?? null, totalSellUsd: t.totalSellUsd?.toString() ?? null, raw: t.raw as any });
  }
  // registry rows (funding cache lives here)
  const registry = [...new Set(activityRows.map((r) => r.wallet))];
  for (const w of registry) {
    await db.insert(wallets).values({ address: w }).onConflictDoNothing();
  }
  for (let i = 0; i < activityRows.length; i += 200) {
    await db.insert(walletActivity).values(activityRows.slice(i, i + 200));
  }

  // --- Trace funding: <=10 wallets, one hop, RPC fallback, permanent cache ---
  const candidates = [...new Set([
    ...earlyBuyers,
    ...holders.slice(0, 5).map((h) => h.address),
    ...[...traders].sort((a, b) => (b.realizedPnlUsd ?? 0) - (a.realizedPnlUsd ?? 0)).slice(0, 5).map((t) => t.address),
  ])].slice(0, config.maxWalletsTraced);

  const fundingResults = await budget.run('getWalletFunding', { wallets: candidates, source: 'solana_rpc' }, async () => {
    const out: Record<string, unknown> = {};
    for (const w of candidates) {
      const [row] = await db.select().from(wallets).where(eq(wallets.address, w));
      if (row?.fundingRaw) { out[w] = { cached: true, fundedBy: row.fundedBy }; continue; } // cache permanent
      try {
        const f = await getWalletFundingRpc(w);
        await db.insert(wallets).values({
          address: w, fundedBy: f.fundedBy,
          fundedAmountSol: f.fundedAmountSol?.toString() ?? null,
          fundedAt: f.fundedAt, fundingRaw: f.raw as any,
        }).onConflictDoUpdate({
          target: wallets.address,
          set: { fundedBy: f.fundedBy, fundedAmountSol: f.fundedAmountSol?.toString() ?? null, fundedAt: f.fundedAt, fundingRaw: f.raw as any },
        });
        out[w] = { fundedBy: f.fundedBy, fundedAt: f.fundedAt, truncated: f.truncated };
      } catch (e) {
        out[w] = { error: e instanceof Error ? e.message : String(e) };
      }
    }
    return out;
  });

  const fundingRows = await db.select().from(wallets).where(inArray(wallets.address, candidates));
  const funding = new Map(fundingRows.map((r) => [r.address, {
    fundedBy: r.fundedBy, funderLabel: r.funderLabel, fundedAt: r.fundedAt,
    fundedAmountSol: r.fundedAmountSol ? Number(r.fundedAmountSol) : null,
  }]));
  // Frequent funders (likely shared services) across the whole DB
  const freqRows = await db.select({ fundedBy: wallets.fundedBy, n: sql<number>`count(*)::int` })
    .from(wallets).where(sql`${wallets.fundedBy} is not null`)
    .groupBy(wallets.fundedBy).having(sql`count(*) >= 15`);
  const frequentFunders = new Set(freqRows.map((r) => r.fundedBy as string));

  const snaps = await db.select().from(poolSnapshots)
    .where(eq(poolSnapshots.poolAddress, poolAddress)).orderBy(asc(poolSnapshots.takenAt));

  // --- Signals + record (evidence required) ---
  // Exclude every known pool (top pool + other pools) and LP-labelled pool
  // accounts — live probe (Dec 2026) showed other pools appear in top_holders
  // with label "LP" while owner wallets are System-Program accounts.
  const poolAddrSet = new Set(tok.pools.map((p) => p.poolAddress));
  const holdersNonPool = holders.filter(
    (h) => h.address !== poolAddress && !poolAddrSet.has(h.address) && !/^LP$/i.test(h.label ?? ''),
  );
  const hits = await budget.run('runSignals', { mint, trades: allTrades.length, holders: holders.length, traders: traders.length }, async () =>
    runSignals({
      mint, poolAddress, poolCreatedAt,
      trades: allTrades.map((t) => ({ wallet: t.wallet, kind: t.kind, volumeUsd: num(t.volumeUsd), blockTime: t.blockTime, txHash: t.txHash })),
      holders: holdersNonPool.map((h) => ({ wallet: h.address, pctSupply: h.pctSupply, valueUsd: h.valueUsd, label: h.label })),
      traders: traders.map((t) => ({ wallet: t.address, realizedPnlUsd: t.realizedPnlUsd, totalBuyUsd: t.totalBuyUsd })),
      funding, dex: pool.dex,
      snapshots: snaps.map((s) => ({ takenAt: s.takenAt, reserveUsd: num(s.reserveUsd), priceUsd: num(s.priceUsd) })),
      candles, frequentFunders, earlyBuyers,
    }));

  // Re-run replaces prior findings so re-checks never duplicate.
  await db.delete(findings).where(eq(findings.caseId, caseId)); // evidence cascades

  const recorded: { code: string; findingIds: string[] }[] = [];
  const inferredConfidence = hits.length >= 3 ? 'medium' : 'low';
  for (const hit of hits) {
    const ids = await recordFindingWithEvidence(caseId, hit, inferredConfidence);
    if (ids.length) recorded.push({ code: hit.code, findingIds: ids });
  }
  await budget.run('recordFinding', { caseId }, async () => ({ recorded: recorded.length, codes: recorded.map((r) => r.code) }));

  // Web intelligence (Firecrawl search+scrape): stored as evidence rows,
  // fed to the AI summary as attributed reporting only. Skipped cleanly
  // without a key.
  let webEvidenceList: { title: string | null; url: string; tier: string }[] = [];
  let webSkippedReason: string | null = null;
  if (hasFirecrawlKey()) {
    const sym = tok.symbol ?? '';
    const clusterFunder = hits
      .find((h) => h.code === 'SHARED_FUNDER')?.evidence
      .find((e) => e.type === 'funding')?.snapshot as any;
    const topHolderAddr = holdersNonPool[0]?.address;
    const queries = [
      `"${mint}" Solana`,
      sym ? `${sym} token Solana rug dump` : '',
      topHolderAddr ? `"${topHolderAddr}"` : '',
      clusterFunder?.fundedBy ? `"${clusterFunder.fundedBy}" Solana wallet` : '',
    ].filter(Boolean);
    try {
      await budget.run('webSearch', { caseId, queries }, async () =>
        collectWebIntel({ caseId, queries, perQueryLimit: 4, maxTotal: 10 }));
      webEvidenceList = await webEvidenceForCase(caseId, 5);
    } catch (e) {
      console.warn('[agent] webSearch failed (continuing):', e instanceof Error ? e.message : e);
    }
  } else {
    webSkippedReason = 'web intelligence unavailable (no FIRECRAWL_API_KEY)';
  }

  try {
    await budget.run('identifyActors', { caseId }, async () => identifyActorsForCase(caseId));
  } catch (e) {
    console.warn('[agent] identifyActors failed (continuing):', e instanceof Error ? e.message : e);
  }

  const score = scoreHits(hits);
  const codes = [...new Set(hits.map((h) => h.code))];
  let headline = hits.length
    ? `${tok.symbol ?? mint.slice(0, 4)}: ${codes.slice(0, 3).map((c) => HUMAN[c] ?? c).join(' · ')}`
    : 'No pattern found';
  let summary = hits.length
    ? `${tok.symbol ?? 'Token'} scored ${score}/100. Signals triggered: ${codes.join(', ')}. ` +
      `Top observation — ${hits[0].observed} These are automated, evidence-linked observations that need human review; findings describe wallets and transactions, never people.`
    : `No rug-style pattern reached the signal thresholds for ${tok.symbol ?? mint}. Logged as investigated with no pattern found.`;

  // AI explaining layer: the model narrates ONLY what code/records found.
  // Validated output replaces the template; any failure keeps the template
  // (and the failed aiSummarize call stays visible in the trace).
  if (hits.length && hasAiKey()) {
    const missingData: string[] = [];
    if (!holders.length) missingData.push('top holders unavailable from CoinGecko for this token');
    if (!traders.length) missingData.push('top traders unavailable from CoinGecko for this token');
    if (!candles.length) missingData.push('OHLCV candles unavailable');
    const fundErrors = Object.values(fundingResults).filter((v: any) => v?.error).length;
    if (fundErrors) missingData.push(`funding trace failed for ${fundErrors} wallet(s) (RPC errors, retried next run)`);
    if (webSkippedReason) missingData.push(webSkippedReason);
    const aiFindings = hits.flatMap((hit) => {
      const rec = recorded.find((r) => r.code === hit.code);
      if (!rec) return [];
      const refs = hit.evidence.slice(0, 8).map((e) => ({ type: e.type, ref: e.ref }));
      return [
        { id: rec.findingIds[0], code: hit.code, kind: 'observed' as const, message: hit.observed, evidenceRefs: refs },
        { id: rec.findingIds[1], code: hit.code, kind: 'inferred' as const, message: hit.inference, evidenceRefs: refs },
      ].filter((f) => f.id);
    });
    try {
      const ai = await budget.run('aiSummarize', { caseId, model: config.aiModel, findings: aiFindings.length }, async () =>
        summarizeCase({ symbol: tok.symbol, mint, score, findings: aiFindings, missingData, webEvidence: webEvidenceList }),
      );
      headline = ai.headline;
      summary = ai.summary +
        (ai.uncertainties.length ? ` Uncertainties: ${ai.uncertainties.join('; ')}.` : '');
    } catch (e) {
      console.warn('[agent] aiSummarize failed, keeping template summary:', e instanceof Error ? e.message : e);
    }
  }

  if (hasGeminiKey()) {
    try {
      await budget.run('embedCase', { caseId }, async () => ({ embedded: await embedCaseById(caseId) }));
    } catch (e) {
      console.warn('[agent] embedCase failed (continuing):', e instanceof Error ? e.message : e);
    }
  }

  if (hasAiKey()) {
    try {
      await budget.run('explainCase', { caseId }, async () => generateCaseExplanations(caseId));
    } catch (e) {
      console.warn('[agent] explainCase failed (continuing):', e instanceof Error ? e.message : e);
    }
  }

  await budget.run('closeCase', { caseId, score }, async () => ({ status: score >= config.feedThreshold ? 'flagged' : 'closed_no_pattern' }));
  await db.update(cases).set({
    status: score >= config.feedThreshold ? 'flagged' : 'closed_no_pattern',
    score, headline, summary, updatedAt: new Date(),
  }).where(eq(cases.id, caseId));

  // Freeze investigation-time data on the case: stats, candles, exit.
  // Detail views render this snapshot instead of refetching live values
  // that drift (price/mcap/reserve at revisit != at investigation).
  try {
    const attrs: any = (tok.raw as any)?.data?.attributes ?? {};
    const peakReserve = snaps.length ? Math.max(...snaps.map((s) => num(s.reserveUsd) ?? 0)) : null;
    let exitSnap: unknown = null;
    try { exitSnap = await exitForMint(mint, peakReserve); } catch {}
    await db.update(cases).set({
      payload: {
        v: 1,
        snapshotAt: new Date().toISOString(),
        stats: {
          priceUsd: num(attrs.price_usd),
          marketCapUsd: num(attrs.market_cap_usd),
          fdvUsd: num(attrs.fdv_usd),
          totalSupply: attrs.total_supply ?? null,
          pool: {
            address: pool.poolAddress, dex: pool.dex,
            reserveUsd: pool.reserveUsd, createdAt: pool.poolCreatedAt?.toISOString() ?? null,
          },
        },
        candles: candles.slice(-1000),
        exit: exitSnap,
      } as any,
      updatedAt: new Date(),
    }).where(eq(cases.id, caseId));
  } catch (e) {
    console.warn('[agent] snapshot persist failed (continuing):', e instanceof Error ? e.message : e);
  }

  publishCaseEvent(caseId, { type: 'done', caseId, status: 'completed', score });
  return { caseId, score, codes, hits: hits.length, toolCalls: budget.count, funding: fundingResults };
}

/** Hard rule: a finding with zero evidence rows is rejected. */
export async function recordFindingWithEvidence(
  caseId: string,
  hit: SignalHit,
  inferredConfidence: string,
): Promise<string[]> {
  if (!hit.evidence?.length) {
    throw new Error(`recordFinding rejected ${hit.code}: zero evidence rows`);
  }
  const ids: string[] = [];
  const rows = [
    { kind: 'observed' as const, message: hit.observed, inference: null as string | null, confidence: 'high' },
    { kind: 'inferred' as const, message: hit.inference, inference: null as string | null, confidence: inferredConfidence },
  ];
  for (const r of rows) {
    const [f] = await db.insert(findings).values({
      caseId, code: hit.code, kind: r.kind, severity: hit.severity,
      confidence: r.confidence, message: r.message, inference: r.inference,
    }).returning({ id: findings.id });
    for (const ev of hit.evidence) {
      await db.insert(evidenceTable).values({
        findingId: f.id, type: ev.type, ref: ev.ref, url: ev.url ?? null,
        snapshot: (ev.snapshot ?? null) as any,
      });
    }
    ids.push(f.id);
  }
  return ids;
}

export async function recheckFlagged(limit = 3) {
  const rows = await db.select().from(cases)
    .where(eq(cases.status, 'flagged')).orderBy(desc(cases.updatedAt)).limit(limit);
  const out: string[] = [];
  for (const r of rows) {
    try { await investigateCase(r.id); out.push(r.id); }
    catch (e) { console.warn('[recheck] failed', r.id, (e as Error).message); }
  }
  return out;
}
