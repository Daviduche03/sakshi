import { Router } from 'express';
import { UUID_RE, fail } from '../../core/http/respond.js';
import { getTraceRun, listTraceRuns, saveTraceRun } from './repository.js';
import { config, hasAiKey } from '../../core/config.js';
import { narrateTrace } from '../agent/ai.js';
import { traceTransaction, walletProfile } from './service.js';
import { collectWebIntel } from '../webintel/service.js';
import { identifyActorsForCase } from '../actors/service.js';
import { embedCaseById } from '../embeddings/service.js';

export const tracerRouter = Router();

const B58 = /^[1-9A-HJ-NP-Za-km-z]{32,88}$/;

tracerRouter.post('/trace/transaction', async (req, res) => {
  try {
    const signature = typeof req.body?.signature === 'string' ? req.body.signature.trim() : '';
    if (!B58.test(signature)) {
      return res.status(400).json({ error: 'invalid Solana transaction signature' });
    }
    const report = await traceTransaction(signature);
    if (hasAiKey()) {
      try {
        const n = await narrateTrace({
          signature: report.signature,
          blockTime: report.blockTime,
          totalSolExtracted: report.summary.totalSolExtracted,
          topExtractor: report.summary.topExtractor,
          topSource: report.summary.topSource,
          solGainers: report.solGainers.slice(0, 10),
          solLosers: report.solLosers.slice(0, 10),
          tokenMovers: report.tokenMovers.slice(0, 10),
          forwardHops: report.forwardHops.slice(0, 10),
          forwardErrors: report.forwardErrors.slice(0, 5),
        });
        report.narrative = { ...n, model: config.aiModel, generatedAt: new Date().toISOString() };
      } catch (e) {
        console.warn('[tracer] AI narrative failed, report saved without it:', e instanceof Error ? e.message : e);
        report.narrative = null;
      }
    }
    const saved = await saveTraceRun({
      kind: 'transaction',
      input: signature,
      title: report.summary.topExtractor
        ? `${report.summary.totalSolExtracted.toFixed(2)} SOL extracted · top ${report.summary.topExtractor.address.slice(0, 6)}… (+${report.summary.topExtractor.solDelta.toFixed(2)})`
        : `${report.summary.totalSolExtracted.toFixed(2)} SOL moved`,
      report,
    });
    try {
      const top = (report as any).summary?.topExtractor?.address;
      await collectWebIntel({ caseId: saved.id, queries: [top ? `"${top}" Solana wallet` : '', `"${signature}" Solana`].filter(Boolean), perQueryLimit: 3, maxTotal: 6 });
    } catch (e) { console.warn('[tracer] web intel failed (continuing):', e instanceof Error ? e.message : e); }
    try { await identifyActorsForCase(saved.id); } catch (e) { console.warn('[tracer] identifyActors failed (continuing):', e instanceof Error ? e.message : e); }
    try { await embedCaseById(saved.id); } catch (e) { console.warn('[tracer] embedCase failed (continuing):', e instanceof Error ? e.message : e); }
    res.status(201).json({ id: saved.id, createdAt: saved.openedAt, report, attribution: 'Data by Coingecko API' });
  } catch (e) {
    fail(res, e);
  }
});

tracerRouter.post('/trace/wallet', async (req, res) => {
  try {
    const address = typeof req.body?.address === 'string' ? req.body.address.trim() : '';
    if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(address)) {
      return res.status(400).json({ error: 'invalid Solana wallet address' });
    }
    const report = await walletProfile(address);
    const saved = await saveTraceRun({
      kind: 'wallet',
      input: address,
      title: `${address.slice(0, 6)}… · ${report.dbLinks.cases.length} case(s) · ${report.dbLinks.siblingsViaFunder.length + report.dbLinks.fundedByMe.length} linked wallet(s) in DB`,
      report,
    });
    try {
      await collectWebIntel({ caseId: saved.id, queries: [`"${address}" Solana wallet`], perQueryLimit: 3, maxTotal: 6 });
    } catch (e) { console.warn('[tracer] web intel failed (continuing):', e instanceof Error ? e.message : e); }
    try { await identifyActorsForCase(saved.id); } catch (e) { console.warn('[tracer] identifyActors failed (continuing):', e instanceof Error ? e.message : e); }
    try { await embedCaseById(saved.id); } catch (e) { console.warn('[tracer] embedCase failed (continuing):', e instanceof Error ? e.message : e); }
    res.status(201).json({ id: saved.id, createdAt: saved.openedAt, report, attribution: 'Data by Coingecko API' });
  } catch (e) {
    fail(res, e);
  }
});

tracerRouter.get('/traces', async (_req, res) => {
  try {
    res.json({ traces: await listTraceRuns(50) });
  } catch (e) {
    fail(res, e);
  }
});

tracerRouter.get('/trace/:id', async (req, res) => {
  try {
    if (!UUID_RE.test(req.params.id)) return res.status(404).json({ error: 'trace not found' });
    const row = await getTraceRun(req.params.id);
    if (!row) return res.status(404).json({ error: 'trace not found' });
    res.json(row);
  } catch (e) {
    fail(res, e);
  }
});
