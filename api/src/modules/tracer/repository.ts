import { desc, eq } from 'drizzle-orm';
import { db } from '../../core/db/client.js';
import { traceRuns } from '../../core/db/schema.js';

export async function saveTraceRun(args: {
  kind: string;
  input: string;
  title: string | null;
  report: unknown;
}) {
  const [row] = await db
    .insert(traceRuns)
    .values({
      kind: args.kind,
      input: args.input,
      title: args.title,
      report: args.report as any,
    })
    .returning();
  return row;
}

export async function listTraceRuns(limit = 50) {
  return db
    .select({
      id: traceRuns.id,
      kind: traceRuns.kind,
      input: traceRuns.input,
      title: traceRuns.title,
      createdAt: traceRuns.createdAt,
    })
    .from(traceRuns)
    .orderBy(desc(traceRuns.createdAt))
    .limit(limit);
}

export async function getTraceRun(id: string) {
  const [row] = await db.select().from(traceRuns).where(eq(traceRuns.id, id));
  return row ?? null;
}
