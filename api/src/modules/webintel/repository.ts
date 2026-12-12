import { and, asc, eq } from 'drizzle-orm';
import { db } from '../../core/db/client.js';
import { webEvidence } from '../../core/db/schema.js';
import type { WebResult } from './types.js';

export async function evidenceUrlExists(caseId: string, url: string): Promise<boolean> {
  const [row] = await db
    .select({ id: webEvidence.id })
    .from(webEvidence)
    .where(and(eq(webEvidence.caseId, caseId), eq(webEvidence.url, url)))
    .limit(1);
  return Boolean(row);
}

export async function insertWebEvidence(args: {
  caseId: string;
  query: string;
  result: WebResult;
}): Promise<void> {
  const md = args.result.markdown;
  await db.insert(webEvidence).values({
    caseId: args.caseId,
    url: args.result.url,
    title: args.result.title,
    tier: args.result.tier,
    query: args.query,
    // Cap stored markdown — summaries/AI use the head; raw search payload
    // is kept in `raw` for reprocessing without refetch.
    contentMarkdown: md ? md.slice(0, 20_000) : args.result.description,
    raw: args.result as any,
  });
}

export async function listWebEvidence(caseId: string, limit = 20) {
  return db
    .select()
    .from(webEvidence)
    .where(eq(webEvidence.caseId, caseId))
    .orderBy(asc(webEvidence.fetchedAt))
    .limit(limit);
}
