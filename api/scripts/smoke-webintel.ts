process.env.FIRECRAWL_API_KEY = 'fc-test-not-real';

(globalThis as any).fetch = async (url: string, init: any) => {
  if (!String(url).includes('/search')) throw new Error(`unexpected fetch ${url}`);
  if (!init.headers?.authorization?.startsWith('Bearer ')) throw new Error('missing auth header');
  return {
    ok: true,
    status: 200,
    json: async () => ({
      success: true,
      creditsUsed: 3,
      data: {
        web: [
          { url: 'https://blog.bubblemaps.io/example-rug', title: 'Bubblemaps: example rug', description: 'cluster analysis', markdown: '# Bubblemaps analysis\n40% bundled at launch.' },
          { url: 'https://randomblog.example/post', title: 'Random blog', description: 'opinion', markdown: 'hello' },
        ],
        news: [
          { url: 'https://x.com/someone/status/123', title: 'post', snippet: 'just launched' },
        ],
      },
    }),
    text: async () => '',
  } as any;
};

const { collectWebIntel } = await import('../src/modules/webintel/service.js');
const { tierForUrl } = await import('../src/modules/webintel/client.js');
const { db, pool } = await import('../src/core/db/client.js');
const { cases, webEvidence } = await import('../src/core/db/schema.js');
const { eq, and } = await import('drizzle-orm');

console.log('tiers:', tierForUrl('https://blog.bubblemaps.io/x'), tierForUrl('https://www.coindesk.com/y'), tierForUrl('https://x.com/a/status/1'), tierForUrl('https://example.com/z'));

const [aCase] = await db.select({ id: cases.id }).from(cases).limit(1);
if (!aCase) throw new Error('no case in DB to attach smoke web evidence to');
const Q = 'smoke-webintel ANSEM';
const res = await collectWebIntel({ caseId: aCase.id, queries: [Q], perQueryLimit: 4, maxTotal: 10 });
console.log('collect:', res);
if (res.added < 2) { console.error('FAIL added < 2'); process.exit(1); }

const rows = await db.select().from(webEvidence).where(and(eq(webEvidence.caseId, aCase.id), eq(webEvidence.query, Q)));
console.log('stored rows:', rows.map((r) => `${r.tier} ${r.url}`));
if (!rows.some((r) => r.tier === 'primary')) { console.error('FAIL no primary tier row'); process.exit(1); }
if (!rows.some((r) => r.tier === 'social')) { console.error('FAIL no social tier row'); process.exit(1); }

await db.delete(webEvidence).where(and(eq(webEvidence.caseId, aCase.id), eq(webEvidence.query, Q)));
console.log('PASS webintel smoke (stubbed Firecrawl, DB insert verified, cleaned up)');
await pool.end();
