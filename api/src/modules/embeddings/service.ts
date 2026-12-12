import { eq, isNotNull } from 'drizzle-orm';
import { db } from '../../core/db/client.js';
import { actorIdentities, cases, findings, tokens, webEvidence } from '../../core/db/schema.js';
import { hasGeminiKey } from '../../core/config.js';
import { cosine, embedText, embedTexts } from './client.js';
import type { SemanticMatch } from './types.js';

/**
 * Semantic case memory: every case gets an embedding of its narrative
 * text (subject, verdict, findings, actor labels, web evidence titles).
 * Free-text queries embed and cosine-match against stored cases, so
 * "the wallet that dumped the Black Bull token" finds the ANSEM case
 * by meaning — no substring or regex guessing involved.
 */

export async function buildCaseEmbeddingText(caseRow: any): Promise<string> {
  const parts: string[] = [];
  parts.push(`${caseRow.kind} case (${caseRow.subjectType}): ${caseRow.subjectId}`);
  if (caseRow.headline) parts.push(caseRow.headline);
  if (caseRow.summary) parts.push(caseRow.summary);
  if (caseRow.severityLabel) parts.push(caseRow.severityLabel);

  const [tok] = caseRow.tokenMint
    ? await db.select({ symbol: tokens.symbol, name: tokens.name }).from(tokens).where(eq(tokens.mint, caseRow.tokenMint))
    : [];
  if (tok) parts.push(`Token ${tok.symbol ?? ''} ${tok.name ?? ''}`.trim());

  const frows = await db.select({ message: findings.message, code: findings.code }).from(findings).where(eq(findings.caseId, caseRow.id));
  for (const f of frows) parts.push(`${f.code}: ${f.message}`);

  const arows = await db.select({ displayName: actorIdentities.displayName, note: actorIdentities.note })
    .from(actorIdentities).where(eq(actorIdentities.caseId, caseRow.id));
  for (const a of arows) {
    if (a.displayName) parts.push(`Actor: ${a.displayName}${a.note ? ` — ${a.note}` : ''}`);
  }

  const wrows = await db.select({ title: webEvidence.title }).from(webEvidence).where(eq(webEvidence.caseId, caseRow.id));
  for (const w of wrows.slice(0, 10)) if (w.title) parts.push(`Reported: ${w.title}`);

  // Theft/actor payloads: include extracted figures in plain words.
  const p: any = caseRow.payload;
  if (p?.summary?.totalSolExtracted !== undefined) {
    parts.push(`${p.summary.totalSolExtracted} SOL extracted in traced transaction ${caseRow.subjectId}`);
  }
  if (p?.address) parts.push(`Wallet ${p.address} profile`);

  return parts.join('\n').slice(0, 6000);
}

export async function embedCaseById(caseId: string): Promise<boolean> {
  if (!hasGeminiKey()) return false;
  const [row] = await db.select().from(cases).where(eq(cases.id, caseId));
  if (!row) return false;
  const text = await buildCaseEmbeddingText(row);
  if (!text.trim()) return false;
  const vec = await embedText(text);
  await db.update(cases).set({ embedding: vec as any, embeddingText: text }).where(eq(cases.id, caseId));
  return true;
}

export async function backfillEmbeddings(): Promise<{ embedded: number; skipped: number; failed: number }> {
  if (!hasGeminiKey()) return { embedded: 0, skipped: 0, failed: 0 };
  const rows = await db.select().from(cases);
  let embedded = 0;
  let skipped = 0;
  let failed = 0;
  for (const row of rows) {
    if (row.embedding) { skipped++; continue; }
    try {
      const ok = await embedCaseById(row.id);
      if (ok) embedded++; else skipped++;
    } catch (e) {
      failed++;
      console.warn(`[embeddings] backfill failed for ${row.id}:`, e instanceof Error ? e.message : e);
    }
  }
  return { embedded, skipped, failed };
}

export async function searchCasesByText(query: string, limit = 5): Promise<SemanticMatch[]> {
  if (!hasGeminiKey()) return [];
  const qvec = await embedText(query);
  const rows = await db.select({
    id: cases.id, subjectType: cases.subjectType, subjectId: cases.subjectId,
    kind: cases.kind, status: cases.status, score: cases.score,
    headline: cases.headline, embedding: cases.embedding,
  }).from(cases).where(isNotNull(cases.embedding));

  const scored = rows.map((r) => ({
    caseId: r.id,
    score: cosine(qvec, (r.embedding as number[]) ?? []),
    kind: r.kind,
    subjectType: r.subjectType,
    subjectId: r.subjectId,
    headline: r.headline,
    status: r.status,
    caseScore: r.score,
  }));
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit);
}
