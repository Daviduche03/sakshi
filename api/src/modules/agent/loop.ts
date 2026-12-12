import { desc, eq } from 'drizzle-orm';
import { db } from '../../core/db/client.js';
import { agentToolCalls, cases, findings as findingsTable, tokens } from '../../core/db/schema.js';
import { config, hasAiKey, hasFirecrawlKey, hasGeminiKey } from '../../core/config.js';
import { chatWithTools, summarizeCase } from './ai.js';
import { dispatchTool, newToolCtx, TOOL_DEFS, type ToolCtx } from './tools.js';
import { recordFindingWithEvidence, HUMAN } from './service.js';
import { scoreHits } from './signals.js';
import { collectWebIntel, webEvidenceForCase } from '../webintel/service.js';
import { identifyActorsForCase } from '../actors/service.js';
import { embedCaseById } from '../embeddings/service.js';
import { generateCaseExplanations } from './explain.js';
import { publishCaseEvent } from './events.js';

/**
 * Agent decision loop: Muse Ember chooses which tools to call (within
 * code-enforced budgets); deterministic code executes and computes.
 * Every call is logged to agent_tool_calls (same trace the UI shows).
 * Post-close enrichments (web intel, actors, embed, AI summary) run as
 * logged steps here too, mirroring the deterministic pipeline.
 */

const MAX_CALLS = 15;
const DEADLINE_MS = 6 * 60_000;

async function logCall(caseId: string, tool: string, input: unknown, output: unknown, ms: number, error?: string) {
  await db.insert(agentToolCalls).values({
    caseId, tool, input: input as any,
    output: (output ?? null) as any,
    ms, error: error ?? null,
  }).catch(() => {});
}

const SYSTEM = `You are TRACE's investigation agent for ONE Solana token case.
Goal: decide whether this token shows rug-style patterns, from evidence only.
You drive the investigation by calling tools. Code computes every number; you never invent figures, wallets, or findings.
Rules:
- Start with getToken. Then gather trades/holders/traders/OHLCV as needed - skip what the data already answers.
- Trace funding selectively: at most 10 wallets total. Prefer getWalletFundingBatch (one call for many wallets) over repeated single traces. Prioritize early buyers and top holders that look linked.
- After tracing wallets, call runSignals AGAIN before closing - funding often reveals clusters that change the score. Never close on signals computed before your funding traces.
- Always call runSignals before recording or closing. Record findings only via recordFinding with codes runSignals returned.
- Close with closeCase. Verdict MUST match the score (score>=40 -> flagged, else closed_no_pattern). The tool will reject a mismatch.
- Calls remaining are in your budget context. When in doubt, gather one more piece of evidence rather than guessing.`;

export async function runAgentLoop(caseId: string) {
  const [caseRow] = await db.select().from(cases).where(eq(cases.id, caseId));
  if (!caseRow) throw new Error(`case ${caseId} not found`);
  if (caseRow.subjectType !== 'token') throw new Error('agent loop only supports token cases');
  const mint = caseRow.tokenMint ?? caseRow.subjectId;

  await db.update(cases).set({ status: 'investigating', updatedAt: new Date() }).where(eq(cases.id, caseId));
  await logCall(caseId, 'agentLoopStart', { model: config.aiModel, maxCalls: MAX_CALLS }, { model: config.aiModel }, 0);

  const ctx = newToolCtx(caseId, mint);
  const messages: any[] = [
    { role: 'system', content: SYSTEM },
    {
      role: 'user',
      content: JSON.stringify({
        task: 'Investigate this token now. Start by calling getToken.',
        caseId, mint, walletTraceBudget: 10, callBudget: MAX_CALLS,
      }),
    },
  ];

  const deadline = Date.now() + DEADLINE_MS;
  let calls = 0;
  while (!ctx.closed && calls < MAX_CALLS && Date.now() < deadline) {
    const { content, toolCalls } = await chatWithTools(messages, TOOL_DEFS);
    if (!toolCalls.length) {
      messages.push({ role: 'assistant', content: content ?? '' });
      messages.push({ role: 'system', content: `Budget: ${MAX_CALLS - calls} calls remain. You must call a tool next - ${ctx.lastScore !== null ? 'record findings / closeCase' : 'start with getToken'}.` });
      continue;
    }
    messages.push({
      role: 'assistant',
      content: content ?? null,
      tool_calls: toolCalls.map((tc) => ({
        id: tc.id, type: 'function',
        function: { name: tc.name, arguments: JSON.stringify(tc.args) },
      })),
    });
    for (const tc of toolCalls) {
      if (calls >= MAX_CALLS || ctx.closed) break;
      calls++;
      publishCaseEvent(caseId, { type: 'tool-input-available', toolCallId: tc.id, toolName: tc.name, input: tc.args });
      const started = Date.now();
      let result: any;
      try {
        result = await dispatchTool(tc.name, tc.args, ctx);
        await logCall(caseId, tc.name, tc.args, result, Date.now() - started);
        publishCaseEvent(caseId, { type: 'tool-output-available', toolCallId: tc.id, toolName: tc.name, output: result });
      } catch (e) {
        result = { error: e instanceof Error ? e.message : String(e) };
        await logCall(caseId, tc.name, tc.args, null, Date.now() - started, result.error);
        publishCaseEvent(caseId, { type: 'tool-error', toolCallId: tc.id, toolName: tc.name, error: result.error });
      }
      messages.push({ role: 'tool', tool_call_id: tc.id, content: JSON.stringify(result).slice(0, 6000) });
    }
  }

  if (!ctx.closed && ctx.signalsStale) {
    // Safety net: never finalize on signals computed before funding traces.
    try {
      const started = Date.now();
      const r = await dispatchTool('runSignals', {}, ctx);
      await logCall(caseId, 'runSignalsAuto', {}, r, Date.now() - started);
    } catch {}
  }
  if (!ctx.closed) {
    if (ctx.hits && ctx.lastScore !== null) {
      // Budget/timeout finalization: record everything pending, close by score.
      const inferredConfidence = ctx.hits.length >= 3 ? 'medium' : 'low';
      for (let i = 0; i < ctx.hits.length; i++) {
        if (ctx.recordedHitIdx.has(i)) continue;
        const ids = await recordFindingWithEvidence(caseId, ctx.hits[i], inferredConfidence).catch(() => []);
        if (ids.length) ctx.recordedHitIdx.add(i);
      }
      const codes = [...new Set(ctx.hits.map((h) => h.code))];
      await db.update(cases).set({
        status: (ctx.lastScore >= (config.feedThreshold) ? 'flagged' : 'closed_no_pattern') as any,
        score: ctx.lastScore,
        headline: codes.length ? `${mint.slice(0, 4)}…: ${codes.slice(0, 3).map((c) => HUMAN[c] ?? c).join(' · ')}` : 'No pattern found',
        summary: `Score ${ctx.lastScore}/100 via agent loop (budget finalize). Signals: ${codes.join(', ') || 'none'}.`,
        updatedAt: new Date(),
      }).where(eq(cases.id, caseId));
      ctx.closed = true;
    } else {
      throw new Error('agent loop ended before runSignals (fallback to deterministic pipeline)');
    }
  }

  // Post-close enrichments (logged steps, mirroring deterministic pipeline).
  const codes = [...new Set((ctx.hits ?? []).map((h) => h.code))];
  const score = ctx.lastScore ?? 0;

  let webList: { title: string | null; url: string; tier: string }[] = [];
  if (hasFirecrawlKey()) {
    const started = Date.now();
    try {
      const [tok] = await db.select({ symbol: tokens.symbol }).from(tokens).where(eq(tokens.mint, mint));
      const sym = tok?.symbol ?? '';
      const r = await collectWebIntel({
        caseId,
        queries: [`"${mint}" Solana`, sym ? `${sym} token Solana rug dump` : ''].filter(Boolean),
        perQueryLimit: 4, maxTotal: 10,
      });
      webList = await webEvidenceForCase(caseId, 5);
      await logCall(caseId, 'webSearch', { caseId }, r, Date.now() - started);
    } catch (e) {
      await logCall(caseId, 'webSearch', { caseId }, null, Date.now() - started, e instanceof Error ? e.message : String(e));
    }
  }
  {
    const started = Date.now();
    try {
      const actors = await identifyActorsForCase(caseId);
      await logCall(caseId, 'identifyActors', { caseId }, { actors: actors.length }, Date.now() - started);
    } catch (e) {
      await logCall(caseId, 'identifyActors', { caseId }, null, Date.now() - started, e instanceof Error ? e.message : String(e));
    }
  }
  if (hasGeminiKey()) {
    const started = Date.now();
    try {
      const ok = await embedCaseById(caseId);
      await logCall(caseId, 'embedCase', { caseId }, { embedded: ok }, Date.now() - started);
    } catch (e) {
      await logCall(caseId, 'embedCase', { caseId }, null, Date.now() - started, e instanceof Error ? e.message : String(e));
    }
  }
  if (hasAiKey()) {
    const started = Date.now();
    try {
      const ex = await generateCaseExplanations(caseId);
      await logCall(caseId, 'explainCase', { caseId }, ex, Date.now() - started);
    } catch (e) {
      await logCall(caseId, 'explainCase', { caseId }, null, Date.now() - started, e instanceof Error ? e.message : String(e));
    }
  }
  if (hasAiKey() && codes.length) {
    const started = Date.now();
    try {
      const frows = await db.select().from(findingsTable).where(eq(findingsTable.caseId, caseId)).orderBy(desc(findingsTable.createdAt));
      const aiFindings = [...frows].reverse().map((f) => ({
        id: f.id, code: f.code, kind: f.kind, message: f.message,
        evidenceRefs: [] as { type: string; ref: string }[],
      }));
      const ai = await summarizeCase({
        symbol: null, mint, score, findings: aiFindings,
        missingData: [], webEvidence: webList,
      });
      await db.update(cases).set({
        headline: ai.headline,
        summary: ai.summary + (ai.uncertainties.length ? ` Uncertainties: ${ai.uncertainties.join('; ')}.` : ''),
        updatedAt: new Date(),
      }).where(eq(cases.id, caseId));
      await logCall(caseId, 'aiSummarize', { caseId, model: config.aiModel }, ai, Date.now() - started);
    } catch (e) {
      await logCall(caseId, 'aiSummarize', { caseId, model: config.aiModel }, null, Date.now() - started, e instanceof Error ? e.message : String(e));
    }
  }

  publishCaseEvent(caseId, { type: 'done', caseId, status: 'completed', score });
  return { caseId, score, codes, hits: ctx.hits?.length ?? 0, toolCalls: calls, funding: {} };
}
