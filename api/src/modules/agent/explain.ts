import { eq } from 'drizzle-orm';
import { db } from '../../core/db/client.js';
import { actorIdentities, cases, findings as findingsTable, tokens, walletActivity, webEvidence } from '../../core/db/schema.js';
import { hasAiKey } from '../../core/config.js';
import { explainCaseAi, type CaseExplanations } from './ai.js';
import { getTradeStats, listSnapshotSeries } from '../cases/repository.js';
import { exitForMint } from '../providers/exit.js';
import { num } from '../providers/coingecko.js';

/**
 * Generates the plain-English explanations for every case section
 * (verdict, findings, holders, traders, graph, exit, trades) from a
 * digest of verified DB facts only. Stored on cases.explanations.
 * Returns null without an AI key (UI falls back to deterministic text).
 */
export async function generateCaseExplanations(caseId: string): Promise<CaseExplanations | null> {
  if (!hasAiKey()) return null;
  const [row] = await db.select().from(cases).where(eq(cases.id, caseId));
  if (!row) throw new Error(`case ${caseId} not found`);

  const findingRows = await db.select().from(findingsTable).where(eq(findingsTable.caseId, caseId));
  const actorRows = await db.select().from(actorIdentities).where(eq(actorIdentities.caseId, caseId));
  const webRows = await db.select({ title: webEvidence.title, url: webEvidence.url, tier: webEvidence.tier })
    .from(webEvidence).where(eq(webEvidence.caseId, caseId)).limit(6);

  const digest: Record<string, unknown> = {
    kind: row.kind,
    subjectType: row.subjectType,
    subjectId: row.subjectId,
    status: row.status,
    score: row.score,
    headline: row.headline,
    severityLabel: row.severityLabel,
    findings: findingRows.map((f) => ({ code: f.code, kind: f.kind, message: f.message, confidence: f.confidence })),
    actors: actorRows.map((a) => ({
      wallet: a.wallet,
      label: a.displayName,
      labelKind: a.labelKind,
      explanation: a.explanation,
    })),
    webEvidence: webRows.map((w) => ({ title: w.title, url: w.url, tier: w.tier })),
    dataGaps: [] as string[],
  };

  if (row.subjectType === 'token') {
    const mint = row.tokenMint ?? row.subjectId;
    const [tok] = await db.select().from(tokens).where(eq(tokens.mint, mint));
    const acts = await db.select().from(walletActivity).where(eq(walletActivity.tokenMint, mint));
    digest.token = tok ? { symbol: tok.symbol, name: tok.name, poolAddress: tok.poolAddress, poolCreatedAt: tok.poolCreatedAt } : null;
    digest.topHolders = acts
      .filter((a) => a.role === 'top_holder')
      .sort((a, b) => Number(b.pctSupply ?? 0) - Number(a.pctSupply ?? 0))
      .slice(0, 5)
      .map((a) => ({ wallet: a.wallet, pctSupply: num(a.pctSupply), valueUsd: num((a.raw as any)?.value), label: (a.raw as any)?.label ?? null }));
    digest.topTraders = acts
      .filter((a) => a.role === 'top_trader')
      .sort((a, b) => Number(b.realizedPnlUsd ?? 0) - Number(a.realizedPnlUsd ?? 0))
      .slice(0, 5)
      .map((a) => ({ wallet: a.wallet, realizedPnlUsd: num(a.realizedPnlUsd), totalBuyUsd: num(a.totalBuyUsd), totalSellUsd: num(a.totalSellUsd) }));
    digest.earlyBuyersCount = acts.filter((a) => a.role === 'early_buyer').length;
    if (tok) {
      digest.tradeStats = await getTradeStats(tok.poolAddress);
      const snaps = await listSnapshotSeries(tok.poolAddress);
      if (snaps.length) {
        const peak = Math.max(...snaps.map((s) => num(s.reserveUsd) ?? 0));
        digest.reserve = {
          latestUsd: num(snaps[snaps.length - 1].reserveUsd),
          peakUsd: peak,
          snapshots: snaps.length,
        };
      }
      try {
        const ex = await exitForMint(mint, digest.reserve ? (digest.reserve as any).peakUsd : null);
        digest.exitSamples = ex.exposure.samples.map((s) => ({ sizeUsd: s.sizeUsd, outUsd: s.outUsd, priceImpactPct: s.priceImpactPct }));
        digest.exitModeled = ex.exposure.modeled;
        if (!ex.exposure.modeled) digest.dataGaps = [...(digest.dataGaps as string[]), `exit exposure not modeled (${ex.exposure.reason ?? 'non-constant-product pool'})`];
      } catch {
        digest.dataGaps = [...(digest.dataGaps as string[]), 'exit exposure unavailable'];
      }
    }
    if (!(digest.topHolders as unknown[]).length) (digest.dataGaps as string[]).push('top holders unavailable');
    if (!(digest.topTraders as unknown[]).length) (digest.dataGaps as string[]).push('top traders unavailable');
  } else if (row.subjectType === 'transaction') {
    const p: any = row.payload ?? {};
    digest.flow = {
      totalSolExtracted: p.summary?.totalSolExtracted ?? null,
      topExtractor: p.summary?.topExtractor ?? null,
      topSource: p.summary?.topSource ?? null,
      forwardHops: (p.forwardHops ?? []).length,
      tokenMintsMoved: p.summary?.tokenMintsMoved ?? [],
    };
  } else {
    const p: any = row.payload ?? {};
    digest.profile = {
      solBalance: p.solBalance ?? null,
      firstFunder: p.funding?.fundedBy ?? null,
      topTokens: (p.topTokenBalances ?? []).slice(0, 5),
    };
  }

  const ai = await explainCaseAi(digest);
  // Validate finding codes against digest (drop invented codes).
  const validCodes = new Set(findingRows.map((f) => f.code));
  ai.findings = ai.findings.filter((f) => validCodes.has(f.code));
  await db.update(cases).set({ explanations: ai as any, updatedAt: new Date() }).where(eq(cases.id, caseId));
  return ai;
}

