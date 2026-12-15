import type { getOhlcv } from '../providers/coingecko.js';

export { SIGNAL_WEIGHTS } from './signals.js';

// ── Signal types (formerly signals.ts) ─────────────────────────────────────

export interface EvidenceRef {
  type: string; // trade | wallet | pool | trader | funding
  ref: string;
  url?: string;
  snapshot?: unknown;
}

export interface SignalHit {
  code: string;
  severity: 'info' | 'warning' | 'critical';
  observed: string;
  inference: string;
  evidence: EvidenceRef[];
}

export interface SignalInput {
  mint: string;
  poolAddress: string;
  poolCreatedAt: Date | null;
  trades: {
    wallet: string; kind: string; volumeUsd: number | null;
    blockTime: Date; txHash: string; id?: string;
  }[];
  holders: { wallet: string; pctSupply: number | null; valueUsd?: number | null; label?: string | null }[]; // non-pool, sorted desc
  traders: { wallet: string; realizedPnlUsd: number | null; totalBuyUsd?: number | null }[];
  funding: Map<string, { fundedBy: string | null; funderLabel?: string | null; fundedAt: Date | null; fundedAmountSol?: number | null }>;
  snapshots: { takenAt: Date; reserveUsd: number | null; priceUsd?: number | null }[];
  /** Top-pool DEX id (pool-type guard for LIQUIDITY_DRAIN inference). */
  dex?: string | null;
  candles: { timestamp: number; close: number }[];
  /** Funders funding >=15 wallets in our DB overall — likely a shared service. */
  frequentFunders?: Set<string>;
  earlyBuyers?: string[];
}

// ── AI layer types (formerly ai.ts) ──────────────────────────────────────

export interface FindingForAi {
  id: string;
  code: string;
  kind: 'observed' | 'inferred';
  message: string;
  evidenceRefs: { type: string; ref: string }[];
}

export interface CaseSummaryAi {
  headline: string;
  summary: string;
  findingOrder: string[];
  uncertainties: string[];
}

export interface TraceNarrativeAi {
  title: string;
  narrative: string;
  keyQuestions: string[];
}

export interface ToolCallRequest {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

export interface ActorAssignment {
  displayName: string;
  confidence: 'high' | 'medium' | 'low';
  sourceUrls: string[];
  note: string | null;
}

export interface EntityExplanation {
  identityName: string | null;
  explanation: string;
  sourceUrls: string[];
}

export interface CaseExplanations {
  verdict: string | null;
  findings: { code: string; explanation: string }[];
  holders: string | null;
  traders: string | null;
  graph: string | null;
  exit: string | null;
  trades: string | null;
}

// ── Tool/event/service types (formerly tools.ts / events.ts / service.ts) ──

export interface ToolCtx {
  caseId: string;
  mint: string;
  walletsTraced: Set<string>;
  candles: Awaited<ReturnType<typeof getOhlcv>>['candles'];
  hits: SignalHit[] | null;
  lastScore: number | null;
  recordedHitIdx: Set<number>;
  recordedCount: number;
  closed: boolean;
  fundingFailures: number;
  signalsStale: boolean;
  tokRaw: any;
  pool: any;
}

export interface CaseEvent {
  type: string;
  seq: number;
  [key: string]: unknown;
}

export interface OpenCaseResult { caseId: string; tokenMint: string; poolAddress: string }
