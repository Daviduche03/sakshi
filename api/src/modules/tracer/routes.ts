import { Router } from 'express';
import { UUID_RE, fail } from '../../core/http/respond.js';
import { getTraceRun, listTraceRuns, saveTraceRun } from './repository.js';
import { traceTransaction, walletProfile } from './service.js';

export const tracerRouter = Router();

const B58 = /^[1-9A-HJ-NP-Za-km-z]{32,88}$/;

tracerRouter.post('/trace/transaction', async (req, res) => {
  try {
    const signature = typeof req.body?.signature === 'string' ? req.body.signature.trim() : '';
    if (!B58.test(signature)) {
      return res.status(400).json({ error: 'invalid Solana transaction signature' });
    }
    const report = await traceTransaction(signature);
    const saved = await saveTraceRun({
      kind: 'transaction',
      input: signature,
      title: report.summary.topExtractor
        ? `${report.summary.totalSolExtracted.toFixed(2)} SOL extracted · top ${report.summary.topExtractor.address.slice(0, 6)}… (+${report.summary.topExtractor.solDelta.toFixed(2)})`
        : `${report.summary.totalSolExtracted.toFixed(2)} SOL moved`,
      report,
    });
    res.status(201).json({ id: saved.id, createdAt: saved.createdAt, report, attribution: 'Data by Coingecko API' });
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
    res.status(201).json({ id: saved.id, createdAt: saved.createdAt, report, attribution: 'Data by Coingecko API' });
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
