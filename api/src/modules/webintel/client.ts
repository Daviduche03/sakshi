import { config, hasFirecrawlKey } from '../../core/config.js';
import type { SourceTier, WebResult } from './types.js';

/**
 * Firecrawl v2 client — the single web-gathering path (search + scrape
 * combined: POST /v2/search with scrapeOptions returns full markdown).
 * Big-credit account: we scrape at search time and store raw markdown.
 */

const PRIMARY_HOSTS = [
  'bubblemaps.io',
  'chainalysis.com',
  'trmlabs.com',
  'elliptic.co',
  'soliduslabs.com',
  'bitquery.io',
];
const REPORTING_HOSTS = [
  'reuters.com',
  'bloomberg.com',
  'forbes.com',
  'coindesk.com',
  'theblock.co',
  'decrypt.co',
  'cnbc.com',
  'bbc.com',
  'cointelegraph.com',
];
const SOCIAL_HOSTS = ['x.com', 'twitter.com', 'youtube.com'];

export function tierForUrl(url: string): SourceTier {
  let host = '';
  try {
    host = new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return 'web';
  }
  const match = (list: string[]) => list.some((h) => host === h || host.endsWith(`.${h}`));
  if (match(PRIMARY_HOSTS)) return 'primary';
  if (match(REPORTING_HOSTS)) return 'reporting';
  if (match(SOCIAL_HOSTS)) return 'social';
  return 'web';
}

export async function firecrawlSearch(
  query: string,
  opts: { limit?: number } = {},
): Promise<WebResult[]> {
  if (!hasFirecrawlKey()) {
    throw new Error('FIRECRAWL_API_KEY not set in repo-root .env');
  }
  const url = `${config.firecrawlBaseUrl.replace(/\/+$/, '')}/search`;
  let lastErr: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 90_000);
      const res = await fetch(url, {
        method: 'POST',
        signal: ctrl.signal,
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${config.firecrawlApiKey}`,
        },
        body: JSON.stringify({
          query,
          limit: opts.limit ?? 5,
          sources: [{ type: 'web' }, { type: 'news' }],
          scrapeOptions: {
            formats: ['markdown'],
            onlyMainContent: true,
          },
        }),
      }).finally(() => clearTimeout(timer));
      if (res.status === 429 || res.status >= 500) {
        throw new Error(`Firecrawl ${res.status}: ${(await res.text()).slice(0, 300)}`);
      }
      if (!res.ok) throw new Error(`Firecrawl ${res.status}: ${(await res.text()).slice(0, 400)}`);
      const json: any = await res.json();
      if (json?.success === false) throw new Error(`Firecrawl: ${json.error ?? 'search failed'}`);
      const out: WebResult[] = [];
      for (const item of json?.data?.web ?? []) {
        if (!item?.url) continue;
        out.push({
          url: String(item.url),
          title: item.title ?? null,
          description: item.description ?? null,
          markdown: item.markdown ?? null,
          source: 'web',
          tier: tierForUrl(String(item.url)),
        });
      }
      for (const item of json?.data?.news ?? []) {
        if (!item?.url) continue;
        out.push({
          url: String(item.url),
          title: item.title ?? null,
          description: item.snippet ?? null,
          markdown: item.markdown ?? null,
          source: 'news',
          tier: tierForUrl(String(item.url)),
        });
      }
      return out;
    } catch (e) {
      lastErr = e;
      const msg = e instanceof Error ? e.message : String(e);
      if (!/429|5\d\d|abort|timed out/i.test(msg) || attempt === 2) throw e;
      await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
    }
  }
  throw lastErr;
}
