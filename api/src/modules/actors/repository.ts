import { asc, eq } from 'drizzle-orm';
import { db } from '../../core/db/client.js';
import { actorIdentities } from '../../core/db/schema.js';
import type { ActorIdentityRow } from './types.js';

export async function replaceActorsForCase(caseId: string, rows: ActorIdentityRow[]): Promise<void> {
  await db.delete(actorIdentities).where(eq(actorIdentities.caseId, caseId));
  if (!rows.length) return;
  await db.insert(actorIdentities).values(
    rows.map((r) => ({
      caseId,
      wallet: r.wallet,
      displayName: r.displayName,
      labelKind: r.labelKind,
      confidence: r.confidence,
      sources: r.sources as any,
      note: r.note,
      explanation: (r as any).explanation ?? null,
    })),
  );
}

export async function listActors(caseId: string) {
  return db
    .select()
    .from(actorIdentities)
    .where(eq(actorIdentities.caseId, caseId))
    .orderBy(asc(actorIdentities.createdAt));
}
