import { Router } from 'express';
import { UUID_RE, fail } from '../../core/http/respond.js';
import { investigateCase, openCase } from '../agent/index.js';
import { traceTransaction, walletProfile } from '../tracer/service.js';
import { completeTraceCase, createPendingTraceCase, failTraceCase } from '../tracer/repository.js';
import { collectWebIntel } from '../webintel/service.js';
import { identifyActorsForCase } from '../actors/service.js';
import { embedCaseById } from '../embeddings/service.js';
import { narrateTrace } from '../agent/ai.js';
import { rpcCall } from '../tracer/flow.js';
import { firecrawlSearch } from '../webintel/client.js';
import { searchCasesByText } from '../embeddings/service.js';
import { config, hasAiKey, hasGeminiKey } from '../../core/config.js';
import { hasFirecrawlKey } from '../../core/config.js';
import { db } from '../../core/db/client.js';
import { actorIdentities, cases as casesTable, savedCases, tokens } from '../../core/db/schema.js';
import { and, desc, eq, ilike, inArray, or, sql } from 'drizzle-orm';
import { getCaseDetail, getCaseTrace, listCases } from './service.js';
import { listActors } from '../actors/index.js';
import { findCaseById } from './repository.js';

export const casesRouter = Router();

casesRouter.get('/cases', async (req, res) => {
  try {
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const minScore = req.query.minScore ? Number(req.query.minScore) : undefined;
    const out = await listCases({
      status,
      minScore: minScore !== undefined && !Number.isNaN(minScore) ? minScore : undefined,
    });
    res.json({ cases: out });
  } catch (e) {
    fail(res, e);
  }
});

casesRouter.get('/cases/:id', async (req, res) => {
  try {
    if (!UUID_RE.test(req.params.id)) {
      return res.status(404).json({ error: 'case not found' });
    }
    const detail = await getCaseDetail(req.params.id);
    if (!detail) return res.status(404).json({ error: 'case not found' });
    res.json(detail);
  } catch (e) {
    fail(res, e);
  }
});

casesRouter.get('/cases/:id/trace', async (req, res) => {
  try {
    if (!UUID_RE.test(req.params.id)) {
      return res.status(404).json({ error: 'case not found' });
    }
    const trace = await getCaseTrace(req.params.id);
    if (!trace) return res.status(404).json({ error: 'case not found' });
    res.json(trace);
  } catch (e) {
    fail(res, e);
  }
});

casesRouter.get('/actors', async (req, res) => {
  try {
    const limit = Math.min(50, Math.max(1, Number(req.query.limit ?? 10) || 10));
    const offset = Math.max(0, Number(req.query.offset ?? 0) || 0);
    // Paginate by wallet (a wallet's rows never split across pages):
    // distinct wallets ordered reported-first, then most recently active.
    const walletRows = await db
      .select({
        wallet: actorIdentities.wallet,
        hasReported: sql<number>`max(case when ${actorIdentities.labelKind} = 'reported' then 1 else 0 end)`,
        lastAt: sql<number>`max(${actorIdentities.createdAt})`,
      })
      .from(actorIdentities)
      .groupBy(actorIdentities.wallet)
      .orderBy(
        sql`max(case when ${actorIdentities.labelKind} = 'reported' then 1 else 0 end) desc`,
        sql`max(${actorIdentities.createdAt}) desc`,
      )
      .limit(limit)
      .offset(offset);
    const [tot] = await db.select({
      wallets: sql<number>`count(distinct ${actorIdentities.wallet})`,
      reported: sql<number>`count(distinct case when ${actorIdentities.labelKind} = 'reported' and ${actorIdentities.displayName} is not null then ${actorIdentities.wallet} end)`,
      cases: sql<number>`count(distinct ${actorIdentities.caseId})`,
    }).from(actorIdentities);
    const wallets = walletRows.map((w) => w.wallet);
    const rows = wallets.length
      ? await db
          .select({
            wallet: actorIdentities.wallet,
            displayName: actorIdentities.displayName,
            labelKind: actorIdentities.labelKind,
            confidence: actorIdentities.confidence,
            explanation: actorIdentities.explanation,
            note: actorIdentities.note,
            caseId: actorIdentities.caseId,
            caseHeadline: casesTable.headline,
            subjectType: casesTable.subjectType,
            tokenSymbol: tokens.symbol,
          })
          .from(actorIdentities)
          .innerJoin(casesTable, eq(actorIdentities.caseId, casesTable.id))
          .leftJoin(tokens, eq(casesTable.tokenMint, tokens.mint))
          .where(inArray(actorIdentities.wallet, wallets))
          .orderBy(
            sql`case when ${actorIdentities.labelKind} = 'reported' then 0 else 1 end`,
            desc(actorIdentities.createdAt),
          )
      : [];
    res.json({
      actors: rows.map((r) => ({
        ...r,
        tokenSymbol: r.subjectType === 'token' ? r.tokenSymbol : null,
      })),
      total: tot?.wallets ?? 0,
      limit,
      offset,
      totals: {
        wallets: tot?.wallets ?? 0,
        reported: tot?.reported ?? 0,
        cases: tot?.cases ?? 0,
      },
    });
  } catch (e) {
    fail(res, e);
  }
});

casesRouter.get('/cases/:id/actors', async (req, res) => {
  try {
    if (!UUID_RE.test(req.params.id)) return res.status(404).json({ error: 'case not found' });
    const row = await findCaseById(req.params.id);
    if (!row) return res.status(404).json({ error: 'case not found' });
    res.json({ caseId: row.id, actors: await listActors(row.id) });
  } catch (e) {
    fail(res, e);
  }
});

// Per-user saved cases (bookmarks). authGuard has already authenticated
// the request and set req.user for every non-public path.
casesRouter.get('/me/saved', async (req, res) => {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    const rows = await db.select({ caseId: savedCases.caseId, savedAt: savedCases.createdAt })
      .from(savedCases)
      .where(eq(savedCases.userId, userId))
      .orderBy(desc(savedCases.createdAt));
    res.json({ savedCases: rows });
  } catch (e) {
    fail(res, e);
  }
});

casesRouter.post('/me/saved', async (req, res) => {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    const caseId = typeof req.body?.caseId === 'string' ? req.body.caseId : '';
    if (!UUID_RE.test(caseId)) return res.status(404).json({ error: 'case not found' });
    const [existing] = await db.select({ id: casesTable.id }).from(casesTable).where(eq(casesTable.id, caseId));
    if (!existing) return res.status(404).json({ error: 'case not found' });
    await db.insert(savedCases).values({ userId, caseId }).onConflictDoNothing();
    res.status(201).json({ saved: true, caseId });
  } catch (e) {
    fail(res, e);
  }
});

casesRouter.delete('/me/saved/:caseId', async (req, res) => {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    const caseId = req.params.caseId;
    await db.delete(savedCases).where(and(eq(savedCases.userId, userId), eq(savedCases.caseId, caseId)));
    res.json({ saved: false, caseId });
  } catch (e) {
    fail(res, e);
  }
});

casesRouter.get('/cases/:id/stream', async (req, res) => {
  try {
    if (!UUID_RE.test(req.params.id)) return res.status(404).json({ error: 'case not found' });
    const row = await findCaseById(req.params.id);
    if (!row) return res.status(404).json({ error: 'case not found' });
    res.writeHead(200, {
      'content-type': 'text/event-stream',
      'cache-control': 'no-cache',
      connection: 'keep-alive',
    });
    const send = (e: unknown) => res.write(`data: ${JSON.stringify(e)}\n\n`);
    send({ type: 'status', status: row.status, score: row.score, headline: row.headline });
    if (row.status !== 'investigating') {
      send({ type: 'done', caseId: row.id, status: row.status, score: row.score });
      res.end();
      return;
    }
    const { subscribeCaseEvents } = await import('../agent/events.js');
    const unsub = subscribeCaseEvents(row.id, send);
    const heartbeat = setInterval(() => res.write(': ping\n\n'), 15_000);
    req.on('close', () => {
      unsub();
      clearInterval(heartbeat);
    });
  } catch (e) {
    fail(res, e);
  }
});

casesRouter.post('/cases', async (req, res) => {
  try {
    // Free-text resolution: semantic match first, then exact text match,
    // then validated web resolution. Never regex-grab an unvalidated id.
    const textInput = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    if (textInput && !req.body?.subjectId && !req.body?.mint) {
      if (hasGeminiKey()) {
        try {
          const matches = await searchCasesByText(textInput, 1);
          if (matches[0] && matches[0].score >= 0.5) {
            return res.status(200).json({
              caseId: matches[0].caseId, matched: true, status: 'existing',
              matchKind: 'semantic', matchScore: Math.round(matches[0].score * 1000) / 1000,
            });
          }
        } catch (e) {
          console.warn('[cases] semantic search failed, falling back:', e instanceof Error ? e.message : e);
        }
      }
      const pattern = `%${textInput}%`;
      const found = await db.select({ id: casesTable.id }).from(casesTable)
        .leftJoin(tokens, eq(casesTable.tokenMint, tokens.mint))
        .where(or(ilike(casesTable.headline, pattern), ilike(casesTable.subjectId, pattern), ilike(tokens.symbol, pattern), ilike(tokens.name, pattern)))
        .orderBy(desc(casesTable.updatedAt)).limit(1);
      if (found[0]) {
        return res.status(200).json({ caseId: found[0].id, matched: true, status: 'existing', matchKind: 'text' });
      }
      let resolved: string | null = null;
      if (hasFirecrawlKey()) {
        try {
          const results = await firecrawlSearch(textInput, { limit: 5 });
          const blob = results.map((r) => `${r.title ?? ''} ${r.url} ${r.description ?? ''} ${(r.markdown ?? '').slice(0, 2000)}`).join(' ');
          const candidates = [...blob.matchAll(/\b[1-9A-HJ-NP-Za-km-z]{32,88}\b/g)].map((m) => m[0]);
          for (const cand of [...new Set(candidates)].slice(0, 5)) {
            try {
              if (cand.length >= 64) {
                const tx = await rpcCall('getTransaction', [cand, { encoding: 'jsonParsed', maxSupportedTransactionVersion: 0 }]);
                if (tx) { resolved = cand; break; }
              } else {
                const info = await rpcCall<any>('getAccountInfo', [cand, { encoding: 'jsonParsed' }]);
                if (info?.value) { resolved = cand; break; }
              }
            } catch {}
          }
        } catch {}
      }
      if (!resolved) {
        return res.status(422).json({ error: 'Could not resolve that to an existing case or a verified token, wallet, or transaction. Paste an exact mint, wallet address, or transaction signature.' });
      }
      req.body = { subjectId: resolved };
    }

    let subjectType = typeof req.body?.subjectType === 'string'
      ? req.body.subjectType
      : (typeof req.body?.mint === 'string' ? 'token' : '');
    const subjectId = typeof req.body?.subjectId === 'string'
      ? req.body.subjectId.trim()
      : (typeof req.body?.mint === 'string' ? req.body.mint.trim() : '');

    // Auto-detect when only a bare id was given: long base58 = signature;
    // 32-44 char address = mint if the account is a mint, else wallet.
    if (!subjectType && subjectId) {
      if (subjectId.length >= 64) {
        subjectType = 'transaction';
      } else {
        subjectType = 'wallet';
        try {
          const info = await rpcCall<any>('getAccountInfo', [subjectId, { encoding: 'jsonParsed' }]);
          if (info?.value?.data?.parsed?.type === 'mint') subjectType = 'token';
        } catch {}
      }
    }

    if (subjectType === 'token') {
      if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(subjectId)) {
        return res.status(400).json({ error: 'invalid Solana mint address' });
      }
      const opened = await openCase(subjectId, 'user');
      // Kick off in the background: the caller gets 202 immediately and
      // watches the case fill in (status investigating -> flagged/closed).
      void investigateCase(opened.caseId).catch(async (e) => {
        console.error('[cases] background investigation failed:', e);
        await db.update(casesTable).set({
          status: 'failed', headline: 'Investigation failed',
          summary: (e instanceof Error ? e.message : String(e)).slice(0, 500),
          updatedAt: new Date(),
        }).where(eq(casesTable.id, opened.caseId)).catch(() => {});
      });
      return res.status(202).json({ ...opened, status: 'investigating', background: true });
    }
    if (subjectType === 'transaction' || subjectType === 'wallet') {
      const valid = subjectType === 'wallet'
        ? /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(subjectId)
        : /^[1-9A-HJ-NP-Za-km-z]{32,88}$/.test(subjectId);
      if (!valid) return res.status(400).json({ error: `invalid Solana ${subjectType} id` });
      const pending = await createPendingTraceCase({ kind: subjectType, input: subjectId });
      void (async () => {
        try {
          const report: any = subjectType === 'wallet'
            ? await walletProfile(subjectId)
            : await traceTransaction(subjectId);
          if (subjectType === 'transaction' && hasAiKey()) {
            try {
              const n = await narrateTrace({
                signature: report.signature, blockTime: report.blockTime,
                totalSolExtracted: report.summary.totalSolExtracted,
                topExtractor: report.summary.topExtractor, topSource: report.summary.topSource,
                solGainers: report.solGainers.slice(0, 10), solLosers: report.solLosers.slice(0, 10),
                tokenMovers: report.tokenMovers.slice(0, 10),
                forwardHops: report.forwardHops.slice(0, 10), forwardErrors: report.forwardErrors.slice(0, 5),
              });
              report.narrative = { ...n, model: config.aiModel, generatedAt: new Date().toISOString() };
            } catch {}
          }
          const title = subjectType === 'wallet'
            ? `${subjectId.slice(0, 6)}…${subjectId.slice(-4)}`
            : report.summary?.topExtractor
              ? `${Number(report.summary.totalSolExtracted).toFixed(2)} SOL extracted · top ${report.summary.topExtractor.address.slice(0, 6)}… (+${Number(report.summary.topExtractor.solDelta).toFixed(2)})`
              : 'Transaction trace';
          const severityLabel = subjectType === 'transaction' && report.summary
            ? `${Number(report.summary.totalSolExtracted).toFixed(2)} SOL extracted` : null;
          await completeTraceCase(pending.id, { title, severityLabel, report });
          try {
            const top = report.summary?.topExtractor?.address;
            await collectWebIntel({ caseId: pending.id, queries: subjectType === 'wallet' ? [`"${subjectId}" Solana wallet`] : [top ? `"${top}" Solana wallet` : '', `"${subjectId}" Solana`].filter(Boolean), perQueryLimit: 3, maxTotal: 6 });
          } catch {}
          try { await identifyActorsForCase(pending.id); } catch {}
          try { await embedCaseById(pending.id); } catch {}
        } catch (e) {
          console.error('[cases] background trace failed:', e);
          await failTraceCase(pending.id, e instanceof Error ? e.message : String(e)).catch(() => {});
        }
      })();
      return res.status(202).json({ caseId: pending.id, subjectType, subjectId, kind: pending.kind, status: 'investigating', background: true });
    }
    return res.status(400).json({ error: 'expected {mint} or {subjectType: token|transaction|wallet, subjectId}' });
  } catch (e) {
    fail(res, e);
  }
});
