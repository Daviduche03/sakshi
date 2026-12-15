import { eq, inArray } from 'drizzle-orm';
import { db } from '../../core/db/client.js';
import { walletActivity, wallets } from '../../core/db/schema.js';
import { getOhlcv, num } from '../providers/coingecko.js';
import { exitForMint } from '../providers/exit.js';
import {
  countFindings,
  findingCodes,
  findCaseById,
  findTokenByMint,
  listCasesWithTokens,
  getTradeStats,
  listActivityByRole,
  listFindingsWithEvidence,
  listRecentTrades,
  listSnapshotSeries,
  listTrace,
} from './repository.js';
import { listActors } from '../actors/repository.js';
import type { CaseListItem } from './types.js';

export async function buildGraph(mint: string, poolAddress: string) {
  const acts = await db.select().from(walletActivity).where(eq(walletActivity.tokenMint, mint));
  const byWallet = new Map<string, { roles: Set<string>; pctSupply: number | null; realizedPnlUsd: number | null }>();
  for (const a of acts) {
    // The pool/LP position is not a person: CoinGecko labels it "LP" and
    // it usually tops the holder list. Drawing it as a whale defeats the
    // whole point of the funding map.
    const rawLabel = (a.raw as any)?.label;
    if (a.wallet === poolAddress) continue;
    if (typeof rawLabel === 'string' && /^LP$/i.test(rawLabel)) continue;
    const cur = byWallet.get(a.wallet) ?? { roles: new Set(), pctSupply: null, realizedPnlUsd: null };
    cur.roles.add(a.role);
    if (a.role === 'top_holder') cur.pctSupply = num(a.pctSupply);
    if (a.realizedPnlUsd !== null) cur.realizedPnlUsd = num(a.realizedPnlUsd);
    byWallet.set(a.wallet, cur);
  }
  const addrs = [...byWallet.keys()];
  const frows = addrs.length
    ? await db.select().from(wallets).where(inArray(wallets.address, addrs))
    : [];
  const fundingBy = new Map(frows.map((r) => [r.address, r]));
  const nodes: any[] = [];
  const edges: any[] = [];
  const funders = new Set<string>();
  for (const [w, info] of byWallet) {
    nodes.push({
      id: w, address: w, role: [...info.roles].join('+') || 'wallet',
      pctSupply: info.pctSupply, realizedPnlUsd: info.realizedPnlUsd,
      fundedBy: fundingBy.get(w)?.fundedBy ?? null,
      label: 'wallet',
    });
    const fb = fundingBy.get(w)?.fundedBy;
    if (fb) { funders.add(fb); edges.push({ from: fb, to: w, fundedAt: fundingBy.get(w)?.fundedAt ?? null }); }
  }
  for (const f of funders) {
    if (!byWallet.has(f)) nodes.push({ id: f, address: f, role: 'funder', pctSupply: null, realizedPnlUsd: null, fundedBy: null, label: 'funder' });
  }
  const clustersMap = new Map<string, { wallets: string[]; supplyPct: number }>();
  for (const e of edges) {
    const cur = clustersMap.get(e.from) ?? { wallets: [], supplyPct: 0 };
    cur.wallets.push(e.to);
    cur.supplyPct += byWallet.get(e.to)?.pctSupply ?? 0;
    clustersMap.set(e.from, cur);
  }
  return {
    nodes, edges,
    clusters: [...clustersMap.entries()].map(([funder, c]) => ({
      funder, wallets: c.wallets.length, supplyPct: Number(c.supplyPct.toFixed(2)),
      size: c.wallets.length >= 3,
    })),
    poolAddress,
    note: 'Edges are immediate first SOL funder (one hop). A shared funder is not proof of a shared owner.',
  };
}

export async function listCases(opts: {
  status?: string;
  minScore?: number;
} = {}): Promise<CaseListItem[]> {
  let rows = await listCasesWithTokens(500);
  if (opts.status) rows = rows.filter((r) => r.c.status === opts.status);
  if (opts.minScore !== undefined) rows = rows.filter((r) => r.c.score >= (opts.minScore as number));
  const out: CaseListItem[] = [];
  for (const r of rows) {
    const codes = await findingCodes(r.c.id);
    out.push({
      id: r.c.id, subjectType: r.c.subjectType, subjectId: r.c.subjectId, kind: r.c.kind,
      status: r.c.status, score: r.c.score, severityLabel: r.c.severityLabel,
      headline: r.c.headline, summary: r.c.summary, openedBy: r.c.openedBy,
      openedAt: r.c.openedAt, updatedAt: r.c.updatedAt,
      token: r.t ? {
        mint: r.t.mint, symbol: r.t.symbol, name: r.t.name,
        poolAddress: r.t.poolAddress, poolCreatedAt: r.t.poolCreatedAt,
      } : null,
      codes,
      findingCount: r.c.subjectType === 'token' ? await countFindings(r.c.id) : null,
    });
  }
  return out;
}

export async function getCaseDetail(caseId: string) {
  const row = await findCaseById(caseId);
  if (!row) return null;
  if (row.subjectType !== 'token') {
    // Theft/Actor case: the trace report/profile is the payload.
    return {
      case: row, token: null, payload: row.payload, findings: [],
      graph: null, timeline: [], timelineError: null,
      snapshots: [], peakReserveUsd: null, exit: null, exitError: null, earlyWindow: null,
      holders: [], traders: [], recentTrades: [], tradeStats: { buys: 0, sells: 0, volumeUsd: 0 },
      attribution: 'Data by Coingecko API',
    };
  }
  const tok = await findTokenByMint(row.tokenMint ?? row.subjectId);
  if (!tok) return null;
  const withEvidence = await listFindingsWithEvidence(row.id);
  const snaps = await listSnapshotSeries(tok.poolAddress);
  const peak = snaps.length ? Math.max(...snaps.map((s) => num(s.reserveUsd) ?? 0)) : null;
  const stored: any = (row as any).payload ?? null;
  let timeline: unknown[] = [];
  let timelineError: string | null = null;
  if (stored?.candles?.length) {
    timeline = stored.candles;
  } else {
    try {
      const r = await getOhlcv(tok.poolAddress, 'minute', 1);
      timeline = r.candles;
    } catch (e) {
      timelineError = e instanceof Error ? e.message : String(e);
    }
  }
  let exit: unknown = stored?.exit ?? null;
  let exitError: string | null = null;
  if (!exit) {
    try {
      exit = await exitForMint(row.tokenMint ?? row.subjectId, peak);
    } catch (e) {
      exitError = e instanceof Error ? e.message : String(e);
    }
  }
  const stats = stored?.stats ?? null;
  const snapshotAt = stored?.snapshotAt ?? null;
  const graph = await buildGraph(row.tokenMint ?? row.subjectId, tok.poolAddress);
  const [holderRows, traderRows, recentTradeRows, tradeStats] = await Promise.all([
    listActivityByRole(row.tokenMint ?? row.subjectId, 'top_holder'),
    listActivityByRole(row.tokenMint ?? row.subjectId, 'top_trader'),
    listRecentTrades(tok.poolAddress, 50),
    getTradeStats(tok.poolAddress),
  ]);
  const actorRows = await listActors(caseId).catch(() => [] as any[]);
  const explainByWallet = new Map((actorRows as any[]).map((a) => [a.wallet, a]));
  const holders = holderRows.map((r: any) => ({
    wallet: r.wallet,
    pctSupply: num(r.pctSupply),
    valueUsd: num(r.raw?.value),
    label: r.raw?.label ?? null,
    realizedPnlUsd: num(r.realizedPnlUsd),
    explanation: explainByWallet.get(r.wallet)?.explanation ?? null,
    displayName: explainByWallet.get(r.wallet)?.labelKind === 'reported' ? explainByWallet.get(r.wallet).displayName : null,
  }));
  const traders = traderRows
    .map((r: any) => ({
      wallet: r.wallet,
      realizedPnlUsd: num(r.realizedPnlUsd),
      totalBuyUsd: num(r.totalBuyUsd),
      totalSellUsd: num(r.totalSellUsd),
      explanation: explainByWallet.get(r.wallet)?.explanation ?? null,
      displayName: explainByWallet.get(r.wallet)?.labelKind === 'reported' ? explainByWallet.get(r.wallet).displayName : null,
    }))
    .sort((a, b) => (b.realizedPnlUsd ?? 0) - (a.realizedPnlUsd ?? 0))
    .slice(0, 15);
  const recentTrades = recentTradeRows.map((r: any) => ({
    txHash: r.txHash, wallet: r.wallet, kind: r.kind,
    volumeUsd: num(r.volumeUsd), blockTime: r.blockTime, isAnomalous: r.isAnomalous,
  }));
  const earlyWindow = tok.poolCreatedAt
    ? {
        start: tok.poolCreatedAt,
        end: new Date(+tok.poolCreatedAt + 10_000),
        wallets: [...new Set(withEvidence.flatMap((f: any) =>
          f.code === 'EARLY_BUNDLE' ? f.evidence.map((e: any) => e.ref) : []))],
      }
    : null;
  return {
    case: row, token: tok, findings: withEvidence, graph, timeline, timelineError,
    snapshots: snaps, peakReserveUsd: peak, exit, exitError, earlyWindow,
    holders, traders, recentTrades, tradeStats, stats, snapshotAt,
    attribution: 'Data by Coingecko API',
  };
}

export async function getCaseTrace(caseId: string) {
  const row = await findCaseById(caseId);
  if (!row) return null;
  const rows = await listTrace(row.id);
  return { caseId: row.id, status: row.status, toolCalls: rows };
}


