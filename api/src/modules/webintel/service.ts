import { hasFirecrawlKey } from '../../core/config.js';
import { firecrawlSearch } from './client.js';
import { evidenceUrlExists, insertWebEvidence, listWebEvidence } from './repository.js';
import type { CollectResult } from './types.js';

/**
 * Gather web evidence for a case via Firecrawl search+scrape.
 * No key → skipped result (never throws for missing config; callers log
 * the skip in missingData so summaries stay honest about coverage).
 * Per-query failures are recorded and collection continues.
 */
export async function collectWebIntel(args: {
  caseId: string;
  queries: string[];
  perQueryLimit?: number;
  maxTotal?: number;
}): Promise<CollectResult> {
  const queries = args.queries.filter((q) => q.trim()).slice(0, 4);
  if (!hasFirecrawlKey()) {
    return { skipped: true, reason: 'FIRECRAWL_API_KEY not set', added: 0, urls: [], queries };
  }
  const maxTotal = args.maxTotal ?? 10;
  const perQuery = args.perQueryLimit ?? 4;
  const addedUrls: string[] = [];
  const seen = new Set<string>();

  for (const query of queries) {
    if (addedUrls.length >= maxTotal) break;
    let results;
    try {
      results = await firecrawlSearch(query, { limit: perQuery });
    } catch (e) {
      console.warn(`[webintel] search failed for "${query}":`, e instanceof Error ? e.message : e);
      continue;
    }
    for (const r of results) {
      if (addedUrls.length >= maxTotal) break;
      if (seen.has(r.url)) continue;
      seen.add(r.url);
      if (await evidenceUrlExists(args.caseId, r.url)) continue;
      await insertWebEvidence({ caseId: args.caseId, query, result: r });
      addedUrls.push(r.url);
    }
  }
  return { skipped: false, added: addedUrls.length, urls: addedUrls, queries };
}

export async function webEvidenceForCase(caseId: string, limit = 5) {
  const rows = await listWebEvidence(caseId, limit);
  return rows.map((r) => ({ title: r.title, url: r.url, tier: r.tier }));
}
