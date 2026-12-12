import { eq, inArray } from 'drizzle-orm';
import { db } from '../../core/db/client.js';
import { cases, tokens, walletActivity, wallets } from '../../core/db/schema.js';
import { hasAiKey } from '../../core/config.js';
import { identifyActorsAi } from '../agent/ai.js';
import { listWebEvidence } from '../webintel/repository.js';
import { replaceActorsForCase } from './repository.js';
import type { ActorCluster, ActorIdentityRow } from './types.js';

const short = (a: string) => (a.length > 14 ? `${a.slice(0, 6)}…${a.slice(-4)}` : a);

/**
 * Actor identity resolution for one case.
 * Descriptive labels always (deterministic, from on-chain behavior).
 * Reported names only when web evidence explicitly links them — applied
 * via the AI assignment step with source urls validated against the
 * evidence actually stored for this case. No key/source = no name.
 */
export async function buildClustersForCase(caseRow: any): Promise<ActorCluster[]> {
  if (caseRow.subjectType === 'transaction') {
    const gainers: any[] = caseRow.payload?.solGainers ?? [];
    return gainers.slice(0, 3).map((g) => ({
      ref: g.address,
      kind: 'top-extractor' as const,
      wallets: [g.address],
      statsLabel: `Top extractor · +${Number(g.solDelta).toFixed(2)} SOL in the traced transaction`,
    }));
  }
  if (caseRow.subjectType === 'wallet') {
    return [{
      ref: caseRow.subjectId,
      kind: 'subject-wallet',
      wallets: [caseRow.subjectId],
      statsLabel: `Wallet ${short(caseRow.subjectId)}`,
    }];
  }
  // Token (rug) case: funder clusters + largest holder from DB activity.
  const mint = caseRow.tokenMint ?? caseRow.subjectId;
  const acts = await db.select().from(walletActivity).where(eq(walletActivity.tokenMint, mint));
  const addrs = [...new Set(acts.map((a) => a.wallet))];
  const frows = addrs.length ? await db.select().from(wallets).where(inArray(wallets.address, addrs)) : [];
  const fundingBy = new Map(frows.map((r) => [r.address, r.fundedBy]));
  const byFunder = new Map<string, string[]>();
  for (const a of addrs) {
    const f = fundingBy.get(a);
    if (f) byFunder.set(f, [...(byFunder.get(f) ?? []), a]);
  }
  const clusters: ActorCluster[] = [];
  for (const [funder, ws] of [...byFunder.entries()].sort((a, b) => b[1].length - a[1].length)) {
    if (ws.length < 2) continue;
    clusters.push({
      ref: funder,
      kind: 'funder-cluster',
      wallets: ws,
      statsLabel: `Cluster · ${ws.length} wallets · shared funder ${short(funder)}`,
    });
  }
  const tokRow = caseRow.tokenMint
    ? (await db.select({ poolAddress: tokens.poolAddress }).from(tokens).where(eq(tokens.mint, caseRow.tokenMint)))[0]
    : null;
  const holderRows = acts
    .filter((a) => a.role === 'top_holder' && a.pctSupply
      && a.wallet !== tokRow?.poolAddress
      && !/^LP$/i.test(((a.raw as any)?.label ?? '') as string))
    .sort((a, b) => Number(b.pctSupply) - Number(a.pctSupply));
  const top = holderRows[0];
  if (top && Number(top.pctSupply) >= 5) {
    clusters.push({
      ref: top.wallet,
      kind: 'largest-holder',
      wallets: [top.wallet],
      statsLabel: `Largest holder · ${Number(top.pctSupply).toFixed(1)}% of supply`,
    });
  }
  return clusters.slice(0, 8);
}

export async function identifyActorsForCase(caseId: string): Promise<ActorIdentityRow[]> {
  const [caseRow] = await db.select().from(cases).where(eq(cases.id, caseId));
  if (!caseRow) throw new Error(`case ${caseId} not found`);
  const clusters = await buildClustersForCase(caseRow);
  if (!clusters.length) {
    await replaceActorsForCase(caseId, []);
    return [];
  }

  const evidence = await listWebEvidence(caseId, 10);
  let assignments = new Map<string, Awaited<ReturnType<typeof identifyActorsAi>> extends Map<string, infer V> ? V : never>();
  if (hasAiKey() && evidence.length) {
    try {
      assignments = await identifyActorsAi({
        clusters: clusters.map((c) => ({ ref: c.ref, kind: c.kind, wallets: c.wallets, statsLabel: c.statsLabel })),
        webEvidence: evidence.map((e) => ({
          url: e.url,
          title: e.title,
          tier: e.tier,
          excerpt: (e.contentMarkdown ?? '').slice(0, 1500),
        })),
      } as any);
    } catch (e) {
      console.warn('[actors] AI identification failed, descriptive labels only:', e instanceof Error ? e.message : e);
    }
  }

  const byUrl = new Map(evidence.map((e) => [e.url, e]));
  const rows: ActorIdentityRow[] = clusters.map((c) => {
    const a: any = assignments.get(c.ref);
    if (a?.displayName) {
      return {
        wallet: c.ref,
        displayName: a.displayName,
        labelKind: 'reported' as const,
        confidence: a.confidence,
        sources: a.sourceUrls.map((u: string) => ({
          url: u,
          title: byUrl.get(u)?.title ?? null,
          tier: byUrl.get(u)?.tier ?? 'web',
        })),
        note: a.note ?? c.statsLabel,
      };
    }
    return {
      wallet: c.ref,
      displayName: c.statsLabel,
      labelKind: 'descriptive' as const,
      confidence: 'high' as const,
      sources: [],
      note: null,
    };
  });

  await replaceActorsForCase(caseId, rows);
  return rows;
}
