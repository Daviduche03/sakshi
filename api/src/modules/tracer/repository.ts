import { and, desc, eq, ne } from 'drizzle-orm';
import { db } from '../../core/db/client.js';
import { cases } from '../../core/db/schema.js';

/**
 * Traces are cases: a transaction subject becomes a Theft case, a wallet
 * subject an Actor case. The full report lives in `payload`; headline is
 * the list-facing title. (trace_runs was migrated into cases and dropped.)
 */
export async function saveTraceRun(args: {
  kind: string; // transaction | wallet (subject types)
  input: string;
  title: string | null;
  report: unknown;
}) {
  const isWallet = args.kind === 'wallet';
  const report: any = args.report as any;
  const severityLabel = isWallet
    ? null
    : report?.summary?.totalSolExtracted !== undefined
      ? `${Number(report.summary.totalSolExtracted).toFixed(2)} SOL extracted`
      : null;
  const [row] = await db
    .insert(cases)
    .values({
      subjectType: args.kind,
      subjectId: args.input,
      kind: isWallet ? 'actor' : 'theft',
      status: 'completed',
      score: 0,
      severityLabel,
      headline: args.title,
      payload: args.report as any,
      openedBy: 'user',
    })
    .returning();
  return row;
}

export async function createPendingTraceCase(args: { kind: string; input: string }) {
  const isWallet = args.kind === 'wallet';
  // Dedupe: re-tracing the same subject refreshes the existing case
  // (route completes it again) instead of spamming new rows.
  const [existing] = await db.select().from(cases)
    .where(and(eq(cases.subjectType, args.kind), eq(cases.subjectId, args.input), ne(cases.status, 'failed')))
    .orderBy(desc(cases.updatedAt))
    .limit(1);
  if (existing) return existing;
  const [row] = await db.insert(cases).values({
    subjectType: args.kind,
    subjectId: args.input,
    kind: isWallet ? 'actor' : 'theft',
    status: 'investigating',
    score: 0,
    headline: 'Tracing…',
    openedBy: 'user',
  }).returning();
  return row;
}

export async function completeTraceCase(id: string, args: { title: string; severityLabel: string | null; report: unknown }) {
  await db.update(cases).set({
    status: 'completed',
    headline: args.title,
    severityLabel: args.severityLabel,
    payload: args.report as any,
    updatedAt: new Date(),
  }).where(eq(cases.id, id));
}

export async function failTraceCase(id: string, errorMsg: string) {
  await db.update(cases).set({
    status: 'failed',
    headline: 'Trace failed',
    summary: errorMsg.slice(0, 500),
    updatedAt: new Date(),
  }).where(eq(cases.id, id));
}

export async function listTraceRuns(limit = 50) {
  const rows = await db
    .select({
      id: cases.id,
      subjectType: cases.subjectType,
      subjectId: cases.subjectId,
      headline: cases.headline,
      openedAt: cases.openedAt,
    })
    .from(cases)
    .where(ne(cases.subjectType, 'token'))
    .orderBy(desc(cases.openedAt))
    .limit(limit);
  return rows.map((r) => ({
    id: r.id,
    kind: r.subjectType === 'wallet' ? 'wallet' : 'transaction',
    input: r.subjectId,
    title: r.headline,
    createdAt: r.openedAt,
  }));
}

export async function getTraceRun(id: string) {
  const [row] = await db.select().from(cases).where(eq(cases.id, id));
  if (!row || row.subjectType === 'token') return null;
  return {
    id: row.id,
    kind: row.subjectType,
    input: row.subjectId,
    title: row.headline,
    report: row.payload,
    createdAt: row.openedAt,
  };
}
