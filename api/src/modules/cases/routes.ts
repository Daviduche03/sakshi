import { Router } from 'express';
import { UUID_RE, fail } from '../../core/http/respond.js';
import { investigateCase, openCase } from '../agent/index.js';
import { traceTransaction, walletProfile } from '../tracer/service.js';
import { saveTraceRun } from '../tracer/repository.js';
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
    const subjectType = typeof req.body?.subjectType === 'string'
      ? req.body.subjectType
      : (typeof req.body?.mint === 'string' ? 'token' : '');
    const subjectId = typeof req.body?.subjectId === 'string'
      ? req.body.subjectId.trim()
      : (typeof req.body?.mint === 'string' ? req.body.mint.trim() : '');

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
