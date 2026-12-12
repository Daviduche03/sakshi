import { Router } from 'express';
import { UUID_RE, fail } from '../../core/http/respond.js';
import { investigateCase, openCase } from '../agent/index.js';
import { traceTransaction, walletProfile } from '../tracer/service.js';
import { saveTraceRun } from '../tracer/repository.js';
import { rpcCall } from '../tracer/flow.js';
import { firecrawlSearch } from '../webintel/client.js';
import { searchCasesByText } from '../embeddings/service.js';
import { hasGeminiKey } from '../../core/config.js';
import { hasFirecrawlKey } from '../../core/config.js';
import { db } from '../../core/db/client.js';
import { cases as casesTable, tokens } from '../../core/db/schema.js';
import { desc, eq, ilike, or } from 'drizzle-orm';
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
      const like = `%${textInput}%`;
      const found = await db.select({ id: casesTable.id }).from(casesTable)
        .leftJoin(tokens, eq(casesTable.tokenMint, tokens.mint))
        .where(or(ilike(casesTable.headline, like), ilike(casesTable.subjectId, like), ilike(tokens.symbol, like), ilike(tokens.name, like)))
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
      const result = await investigateCase(opened.caseId);
      return res.status(201).json({ ...opened, ...result });
    }
    if (subjectType === 'transaction' || subjectType === 'wallet') {
      const valid = subjectType === 'wallet'
        ? /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(subjectId)
        : /^[1-9A-HJ-NP-Za-km-z]{32,88}$/.test(subjectId);
      if (!valid) return res.status(400).json({ error: `invalid Solana ${subjectType} id` });
      const report = subjectType === 'wallet'
        ? await walletProfile(subjectId)
        : await traceTransaction(subjectId);
      const title = subjectType === 'wallet'
        ? `${subjectId.slice(0, 6)}… wallet profile`
        : (report as any).summary?.topExtractor
          ? `${Number((report as any).summary.totalSolExtracted).toFixed(2)} SOL extracted · top ${(report as any).summary.topExtractor.address.slice(0, 6)}… (+${Number((report as any).summary.topExtractor.solDelta).toFixed(2)})`
          : 'Transaction trace';
      const saved = await saveTraceRun({ kind: subjectType, input: subjectId, title, report });
      return res.status(201).json({ caseId: saved.id, subjectType, subjectId, kind: saved.kind, status: saved.status, report });
    }
    return res.status(400).json({ error: 'expected {mint} or {subjectType: token|transaction|wallet, subjectId}' });
  } catch (e) {
    fail(res, e);
  }
});
