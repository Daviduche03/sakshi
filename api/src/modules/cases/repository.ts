import { and, asc, desc, eq, sql } from 'drizzle-orm';
import { db } from '../../core/db/client.js';
import {
  agentToolCalls,
  cases,
  evidence as evidenceTable,
  findings,
  poolSnapshots,
  tokens,
  trades as tradesTable,
  walletActivity,
} from '../../core/db/schema.js';

export async function listCasesWithTokens(limit = 100) {
  return db
    .select({ c: cases, t: tokens })
    .from(cases)
    .leftJoin(tokens, eq(cases.tokenMint, tokens.mint))
    .orderBy(desc(cases.openedAt))
    .limit(limit);
}

export async function findCaseById(id: string) {
  const [row] = await db.select().from(cases).where(eq(cases.id, id));
  return row ?? null;
}

export async function findTokenByMint(mint: string) {
  const [row] = await db.select().from(tokens).where(eq(tokens.mint, mint));
  return row ?? null;
}

export async function listFindingsWithEvidence(caseId: string) {
  const fRows = await db
    .select()
    .from(findings)
    .where(eq(findings.caseId, caseId))
    .orderBy(asc(findings.createdAt));
  const out = [];
  for (const f of fRows) {
    const ev = await db
      .select()
      .from(evidenceTable)
      .where(eq(evidenceTable.findingId, f.id));
    out.push({ ...f, evidence: ev });
  }
  return out;
}

export async function listSnapshotSeries(poolAddress: string) {
  return db
    .select()
    .from(poolSnapshots)
    .where(eq(poolSnapshots.poolAddress, poolAddress))
    .orderBy(asc(poolSnapshots.takenAt));
}

export async function findingCodes(caseId: string): Promise<string[]> {
  const f = await db
    .select({ code: findings.code })
    .from(findings)
    .where(eq(findings.caseId, caseId));
  return [...new Set(f.map((x) => x.code))];
}

export async function countFindings(caseId: string): Promise<number> {
  const f = await db
    .select({ id: findings.id })
    .from(findings)
    .where(eq(findings.caseId, caseId));
  return f.length;
}

export async function listTrace(caseId: string) {
  return db
    .select()
    .from(agentToolCalls)
    .where(eq(agentToolCalls.caseId, caseId))
    .orderBy(asc(agentToolCalls.createdAt));
}

export async function listActivityByRole(tokenMint: string, role: string) {
  return db.select().from(walletActivity)
    .where(and(eq(walletActivity.tokenMint, tokenMint), eq(walletActivity.role, role)))
    .orderBy(desc(walletActivity.pctSupply))
    .limit(60);
}

export async function listRecentTrades(poolAddress: string, limit = 50) {
  return db.select().from(tradesTable)
    .where(eq(tradesTable.poolAddress, poolAddress))
    .orderBy(desc(tradesTable.blockTime))
    .limit(limit);
}

export async function getTradeStats(poolAddress: string) {
  const [row] = await db.select({
    buys: sql<number>`count(*) filter (where ${tradesTable.kind} = 'buy')::int`,
    sells: sql<number>`count(*) filter (where ${tradesTable.kind} = 'sell')::int`,
    volumeUsd: sql<number>`coalesce(sum(abs(${tradesTable.volumeUsd}::numeric)) filter (where ${tradesTable.volumeUsd} is not null), 0)::float8`,
  }).from(tradesTable).where(eq(tradesTable.poolAddress, poolAddress));
  return { buys: row?.buys ?? 0, sells: row?.sells ?? 0, volumeUsd: row?.volumeUsd ?? 0 };
}
