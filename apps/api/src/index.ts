import express from 'express';
import cors from 'cors';
import { asc, desc, eq, gte } from 'drizzle-orm';
import { config, hasCoingeckoKey } from './config.js';
import { db, pool } from './db/client.js';
import {
  agentToolCalls, cases, evidence as evidenceTable, findings,
  poolSnapshots, tokens,
} from './db/schema.js';
import { buildGraph, investigateCase, openCase } from './lib/agent.js';
import { exitForMint } from './lib/exit.js';
import { runWatcherCycle } from './lib/watcher.js';
import { getOhlcv, num } from './lib/coingecko.js';

const app = express();
app.use(cors());
app.use(express.json());

function fail(res: express.Response, e: unknown, status = 500) {
  const msg = e instanceof Error ? e.message : String(e);
  console.error('[api]', msg);
  const s = /COINGECKO_API_KEY|no pool found|not found/i.test(msg) ? 502 : status;
  res.status(s).json({ error: msg });
}

app.get('/api/health', async (_req, res) => {
  let dbOk = false;
  try { await pool.query('select 1'); dbOk = true; } catch {}
  res.json({ ok: true, db: dbOk, coingeckoKey: hasCoingeckoKey(), at: new Date().toISOString() });
});

// Feed
app.get('/api/cases', async (req, res) => {
  try {
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const minScore = req.query.minScore ? Number(req.query.minScore) : undefined;
    let rows = await db.select({ c: cases, t: tokens }).from(cases)
      .innerJoin(tokens, eq(cases.tokenMint, tokens.mint))
      .orderBy(desc(cases.openedAt)).limit(100);
    if (status) rows = rows.filter((r) => r.c.status === status);
    if (minScore !== undefined && !Number.isNaN(minScore)) rows = rows.filter((r) => r.c.score >= minScore);
    const out = [];
    for (const r of rows) {
      const f = await db.select({ code: findings.code }).from(findings).where(eq(findings.caseId, r.c.id));
      out.push({
        id: r.c.id, status: r.c.status, score: r.c.score, headline: r.c.headline,
        summary: r.c.summary, openedBy: r.c.openedBy, openedAt: r.c.openedAt, updatedAt: r.c.updatedAt,
        token: { mint: r.t.mint, symbol: r.t.symbol, name: r.t.name, poolAddress: r.t.poolAddress, poolCreatedAt: r.t.poolCreatedAt },
        codes: [...new Set(f.map((x) => x.code))], findingCount: f.length,
      });
    }
    res.json({ cases: out });
  } catch (e) { fail(res, e); }
});

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

app.get('/api/cases/:id', async (req, res) => {
  try {
    if (!UUID_RE.test(req.params.id)) return res.status(404).json({ error: 'case not found' });
    const [row] = await db.select().from(cases).where(eq(cases.id, req.params.id));
    if (!row) return res.status(404).json({ error: 'case not found' });
    const [tok] = await db.select().from(tokens).where(eq(tokens.mint, row.tokenMint));
    const fRows = await db.select().from(findings).where(eq(findings.caseId, row.id)).orderBy(asc(findings.createdAt));
    const withEvidence = [];
    for (const f of fRows) {
      const ev = await db.select().from(evidenceTable).where(eq(evidenceTable.findingId, f.id));
      withEvidence.push({ ...f, evidence: ev });
    }
    const snaps = await db.select().from(poolSnapshots)
      .where(eq(poolSnapshots.poolAddress, tok.poolAddress)).orderBy(asc(poolSnapshots.takenAt));
    const peak = snaps.length ? Math.max(...snaps.map((s) => num(s.reserveUsd) ?? 0)) : null;
    let timeline: unknown[] = []; let timelineError: string | null = null;
    try {
      const r = await getOhlcv(tok.poolAddress, 'minute', 1);
      timeline = r.candles;
    } catch (e) { timelineError = e instanceof Error ? e.message : String(e); }

    let exit: unknown = null; let exitError: string | null = null;
    try { exit = await exitForMint(row.tokenMint, peak); }
    catch (e) { exitError = e instanceof Error ? e.message : String(e); }

    const graph = await buildGraph(row.tokenMint, tok.poolAddress);
    const earlyWindow = tok.poolCreatedAt ? {
      start: tok.poolCreatedAt,
      end: new Date(+tok.poolCreatedAt + 10_000),
      wallets: [...new Set(withEvidence.flatMap((f) => f.code === 'EARLY_BUNDLE' ? f.evidence.map((e) => e.ref) : []))],
    } : null;

    res.json({
      case: row, token: tok, findings: withEvidence, graph, timeline, timelineError,
      snapshots: snaps, peakReserveUsd: peak, exit, exitError, earlyWindow,
      attribution: 'Data by Coingecko API',
    });
  } catch (e) { fail(res, e); }
});

app.get('/api/cases/:id/trace', async (req, res) => {
  try {
    if (!UUID_RE.test(req.params.id)) return res.status(404).json({ error: 'case not found' });
    const [row] = await db.select().from(cases).where(eq(cases.id, req.params.id));
    if (!row) return res.status(404).json({ error: 'case not found' });
    const rows = await db.select().from(agentToolCalls)
      .where(eq(agentToolCalls.caseId, row.id)).orderBy(asc(agentToolCalls.createdAt));
    res.json({ caseId: row.id, status: row.status, toolCalls: rows });
  } catch (e) { fail(res, e); }
});

app.post('/api/cases', async (req, res) => {
  try {
    const mint = typeof req.body?.mint === 'string' ? req.body.mint.trim() : '';
    if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint)) {
      return res.status(400).json({ error: 'invalid Solana mint address' });
    }
    const opened = await openCase(mint, 'user');
    const result = await investigateCase(opened.caseId);
    res.status(201).json({ ...opened, ...result });
  } catch (e) { fail(res, e); }
});

app.get('/api/exit', async (req, res) => {
  try {
    const mint = typeof req.query.mint === 'string' ? req.query.mint : '';
    if (!mint) return res.status(400).json({ error: 'mint query param required' });
    const [tok] = await db.select().from(tokens).where(eq(tokens.mint, mint));
    let peak: number | null = null;
    if (tok) {
      const snaps = await db.select().from(poolSnapshots)
        .where(eq(poolSnapshots.poolAddress, tok.poolAddress)).orderBy(asc(poolSnapshots.takenAt));
      if (snaps.length) peak = Math.max(...snaps.map((s) => num(s.reserveUsd) ?? 0));
    }
    const r = await exitForMint(mint, peak);
    res.json({ mint, ...r, attribution: 'Data by Coingecko API' });
  } catch (e) { fail(res, e); }
});

app.post('/api/watcher/run', async (req, res) => {
  try {
    const topN = Number(req.body?.investigateTopN ?? 3);
    const result = await runWatcherCycle({ investigateTopN: Number.isFinite(topN) ? topN : 3 });
    res.json(result);
  } catch (e) { fail(res, e); }
});

app.listen(config.apiPort, () => {
  console.log(`[trace-api] listening on :${config.apiPort} (coingeckoKey=${hasCoingeckoKey()})`);
  if (process.env.ENABLE_WATCHER === '1' && hasCoingeckoKey()) {
    console.log('[trace-api] watcher enabled (ENABLE_WATCHER=1)');
    setInterval(() => {
      runWatcherCycle({ investigateTopN: 3 }).catch((e) => console.error('[watcher]', e));
    }, config.watchIntervalMs);
  }
});
