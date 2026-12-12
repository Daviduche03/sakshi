import { desc, eq, inArray } from 'drizzle-orm';
import { db } from '../../core/db/client.js';
import { actorIdentities, cases, tokens, trades as tradesTable, walletActivity, wallets } from '../../core/db/schema.js';
import { hasAiKey } from '../../core/config.js';
import { explainEntitiesAi } from '../agent/ai.js';
import { listWebEvidence } from '../webintel/repository.js';
import { replaceActorsForCase } from './repository.js';
import type { ActorIdentityRow } from './types.js';

const short = (a: string) => (a.length > 14 ? `${a.slice(0, 6)}…${a.slice(-4)}` : a);
const fmtUsd = (n: number | null) => (n === null ? 'unknown amount' : `$${Math.round(Math.abs(n)).toLocaleString()}`);
const fmtDate = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

interface EntityBuild {
  wallet: string; // row key (funder for clusters, wallet itself otherwise)
  kind: string;
  members: string[];
  facts: Record<string, unknown>;
  template: string;
}

/**
 * Actor resolution + plain-English explanations.
 * Descriptive sentence templates are generated deterministically from
 * verified facts (always available). When an AI key exists, one batch
 * AI call rewrites/adds explanations and may attach a reported name —
 * only when a stored web source explicitly links that wallet.
 */
export async function identifyActorsForCase(caseId: string): Promise<ActorIdentityRow[]> {
  const [caseRow] = await db.select().from(cases).where(eq(cases.id, caseId));
  if (!caseRow) throw new Error(`case ${caseId} not found`);

  const entities: EntityBuild[] = [];
  const push = (e: EntityBuild) => {
    const prev = entities.find((x) => x.wallet === e.wallet);
    if (prev) {
      prev.members = [...new Set([...prev.members, ...e.members])];
      prev.kind = `${prev.kind}+${e.kind}`;
      prev.facts = { ...prev.facts, ...e.facts };
    } else entities.push(e);
  };

  if (caseRow.subjectType === 'transaction') {
    const gainers: any[] = (caseRow.payload as any)?.solGainers ?? [];
    for (const g of gainers.slice(0, 3)) {
      const sol = Number(g.solDelta).toFixed(2);
      push({
        wallet: g.address,
        kind: 'top-extractor',
        members: [g.address],
        facts: { gainedSol: sol, role: 'largest gainer in traced transaction' },
        template: `${short(g.address)} received +${sol} SOL in this transaction — the largest gain recorded in it.`,
      });
    }
  } else if (caseRow.subjectType === 'wallet') {
    const p: any = caseRow.payload ?? {};
    push({
      wallet: caseRow.subjectId,
      kind: 'subject-wallet',
      members: [caseRow.subjectId],
      facts: { solBalance: p.solBalance ?? null, firstFunder: p.funding?.fundedBy ?? null },
      template: `This wallet (${short(caseRow.subjectId)}) currently holds ${p.solBalance != null ? `${Number(p.solBalance).toFixed(2)} SOL` : 'an unknown SOL balance'}.`,
    });
  } else {
    const mint = caseRow.tokenMint ?? caseRow.subjectId;
    const acts = await db.select().from(walletActivity).where(eq(walletActivity.tokenMint, mint));
    const addrs = [...new Set(acts.map((a) => a.wallet))];
    const frows = addrs.length ? await db.select().from(wallets).where(inArray(wallets.address, addrs)) : [];
    const byAddr = new Map(frows.map((r) => [r.address, r]));
    const [tok] = await db.select({ poolAddress: tokens.poolAddress }).from(tokens).where(eq(tokens.mint, mint));

    // First-buy times from stored trades (top pool).
    const firstBuy = new Map<string, Date>();
    if (tok) {
      const trows = await db.select({ wallet: tradesTable.wallet, blockTime: tradesTable.blockTime, kind: tradesTable.kind })
        .from(tradesTable).where(eq(tradesTable.poolAddress, tok.poolAddress)).orderBy(tradesTable.blockTime);
      for (const t of trows) if (t.kind === 'buy' && !firstBuy.has(t.wallet)) firstBuy.set(t.wallet, t.blockTime);
    }
    const fundingSentence = (w: string): string => {
      const f = byAddr.get(w);
      if (!f?.fundedBy) return 'We don\'t know who first funded it yet.';
      return `It was first funded by ${short(f.fundedBy)}${fmtDate(f.fundedAt) ? ` on ${fmtDate(f.fundedAt)}` : ''}.`;
    };

    // Funder clusters (>=2 wallets sharing an immediate funder)
    const byFunder = new Map<string, string[]>();
    for (const a of addrs) {
      const f = byAddr.get(a)?.fundedBy;
      if (f) byFunder.set(f, [...(byFunder.get(f) ?? []), a]);
    }
    for (const [funder, ws] of [...byFunder.entries()].sort((a, b) => b[1].length - a[1].length)) {
      if (ws.length < 2) continue;
      const pctSum = ws.reduce((s, w) => {
        const h = acts.find((a) => a.wallet === w && a.role === 'top_holder');
        return s + (h?.pctSupply ? Number(h.pctSupply) : 0);
      }, 0);
      push({
        wallet: funder,
        kind: 'funder-cluster',
        members: ws,
        facts: { wallets: ws.length, sharedFunder: funder, combinedPctSupply: pctSum ? Number(pctSum.toFixed(1)) : null },
        template: `${ws.length} wallets in this case were all first funded by the same wallet (${short(funder)}),${pctSum ? ` together holding about ${pctSum.toFixed(1)}% of the supply` : ''}. Wallets sharing a funder may be controlled by the same person — that needs human review, it is not proof.`,
      });
    }

    // Top holders (non-pool, non-LP)
    const holders = acts
      .filter((a) => a.role === 'top_holder' && a.pctSupply && a.wallet !== tok?.poolAddress && !/^LP$/i.test(((a.raw as any)?.label ?? '') as string))
      .sort((a, b) => Number(b.pctSupply) - Number(a.pctSupply))
      .slice(0, 5);
    for (const h of holders) {
      const pct = Number(h.pctSupply);
      const val = (h.raw as any)?.value ? Number((h.raw as any).value) : null;
      const fb = firstBuy.get(h.wallet);
      push({
        wallet: h.wallet,
        kind: 'holder',
        members: [h.wallet],
        facts: { pctSupply: pct, valueUsd: val, firstBuyAt: fb?.toISOString() ?? null, firstFunder: byAddr.get(h.wallet)?.fundedBy ?? null },
        template: `${short(h.wallet)} holds ${pct.toFixed(1)}% of all coins${val ? ` (about ${fmtUsd(val)})` : ''}. ${fundingSentence(h.wallet)}${fb ? ` It first bought on ${fmtDate(fb)}.` : ''}`,
      });
    }

    // Top traders by realized PnL
    const traders = acts
      .filter((a) => a.role === 'top_trader' && a.realizedPnlUsd !== null)
      .sort((a, b) => Number(b.realizedPnlUsd) - Number(a.realizedPnlUsd))
      .slice(0, 5);
    for (const tr of traders) {
      const pnl = Number(tr.realizedPnlUsd);
      const fb = firstBuy.get(tr.wallet);
      push({
        wallet: tr.wallet,
        kind: 'trader',
        members: [tr.wallet],
        facts: {
          realizedPnlUsd: pnl,
          totalBuyUsd: tr.totalBuyUsd ? Number(tr.totalBuyUsd) : null,
          totalSellUsd: tr.totalSellUsd ? Number(tr.totalSellUsd) : null,
          firstBuyAt: fb?.toISOString() ?? null,
          firstFunder: byAddr.get(tr.wallet)?.fundedBy ?? null,
        },
        template: `${short(tr.wallet)} made the most trading profit here (${pnl >= 0 ? '+' : '−'}${fmtUsd(pnl)}). It spent ${fmtUsd(tr.totalBuyUsd ? Number(tr.totalBuyUsd) : null)} buying and took ${fmtUsd(tr.totalSellUsd ? Number(tr.totalSellUsd) : null)} selling${fb ? `, starting on ${fmtDate(fb)}` : ''}. ${fundingSentence(tr.wallet)}`,
      });
    }
  }

  const evRows = await listWebEvidence(caseId, 30);
  const mentionsFor = (w: string) => evRows
    .filter((e) => (e.contentMarkdown ?? '').includes(w) || (e.title ?? '').includes(w) || e.url.includes(w))
    .slice(0, 3)
    .map((e) => ({ url: e.url, title: e.title, tier: e.tier, excerpt: (e.contentMarkdown ?? '').slice(0, 1200) }));

  let aiByWallet = new Map<string, { identityName: string | null; explanation: string; sourceUrls: string[] }>();
  if (hasAiKey() && entities.length) {
    try {
      aiByWallet = await explainEntitiesAi({
        entities: entities.map((e) => ({
          wallet: e.wallet,
          kind: e.kind,
          facts: { ...e.facts, members: e.members.slice(0, 8) },
          mentions: mentionsFor(e.wallet),
        })),
      }) as any;
    } catch (e) {
      console.warn('[actors] AI explanation failed, templates only:', e instanceof Error ? e.message : e);
    }
  }

  const byUrl = new Map(evRows.map((e) => [e.url, e]));
  const rows: ActorIdentityRow[] = entities.slice(0, 12).map((e) => {
    const ai: any = aiByWallet.get(e.wallet);
    const reported = Boolean(ai?.identityName && ai?.sourceUrls?.length);
    return {
      wallet: e.wallet,
      displayName: reported ? ai.identityName : e.template,
      labelKind: reported ? 'reported' : 'descriptive',
      confidence: reported ? 'medium' : 'high',
      sources: reported ? ai.sourceUrls.map((u: string) => ({ url: u, title: byUrl.get(u)?.title ?? null, tier: byUrl.get(u)?.tier ?? 'web' })) : [],
      note: e.template,
      explanation: ai?.explanation ?? e.template,
    } as ActorIdentityRow;
  });

  await replaceActorsForCase(caseId, rows);
  return rows;
}

export { actorIdentities };
