import { Router } from 'express';
import { UUID_RE, fail } from '../../core/http/respond.js';
import { investigateCase, openCase } from '../agent/index.js';
import { getCaseDetail, getCaseTrace, listCases } from './service.js';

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

casesRouter.post('/cases', async (req, res) => {
  try {
    const mint = typeof req.body?.mint === 'string' ? req.body.mint.trim() : '';
    if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint)) {
      return res.status(400).json({ error: 'invalid Solana mint address' });
    }
    const opened = await openCase(mint, 'user');
    const result = await investigateCase(opened.caseId);
    res.status(201).json({ ...opened, ...result });
  } catch (e) {
    fail(res, e);
  }
});
