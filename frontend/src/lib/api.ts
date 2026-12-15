const BASE = (import.meta.env.VITE_API_URL as string | undefined) ?? '';

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    headers: { 'content-type': 'application/json' },
    ...init,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((json as any).error ?? `request failed (${res.status})`);
  return json as T;
}

export interface FeedCase {
  id: string; status: string; score: number; headline: string | null;
  summary: string | null; openedBy: string; openedAt: string; updatedAt: string;
  token: { mint: string; symbol: string | null; name: string | null; poolAddress: string; poolCreatedAt: string | null };
  codes: string[]; findingCount: number;
}
export interface Evidence { id: string; type: string; ref: string; url: string | null; snapshot: any }
export interface Finding {
  id: string; code: string; kind: 'observed' | 'inferred'; severity: string;
  confidence: string; message: string; inference: string | null; createdAt: string;
  evidence: Evidence[];
}
export interface GraphNode { id: string; address: string; role: string; pctSupply: number | null; realizedPnlUsd: number | null; fundedBy: string | null; label: string }
export interface GraphData {
  nodes: GraphNode[];
  edges: { from: string; to: string; fundedAt: string | null }[];
  clusters: { funder: string; wallets: number; supplyPct: number; size: boolean }[];
  poolAddress: string; note: string;
}
export interface Candle { timestamp: number; open: number; high: number; low: number; close: number; volume: number }
export interface ExitData {
  exposure: {
    modeled: boolean; reason?: string; dex: string | null; feePct: number;
    poolAddress: string | null; reserveUsd: number | null; priceUsd: number | null;
    samples: { sizeUsd: number; tokensSold: number | null; outUsd: number | null; priceImpactPct: number | null }[];
    curve: { shareOfPoolPct: number; outUsd: number | null }[];
  };
  peakReserveUsd: number | null; reserveDropPct: number | null; symbol: string | null;
}
export interface CaseDetail {
  case: { id: string; tokenMint: string; status: string; score: number; headline: string | null; summary: string | null; openedBy: string; openedAt: string; updatedAt: string; explanations?: { verdict: string | null; findings: { code: string; explanation: string }[]; holders: string | null; traders: string | null; graph: string | null; exit: string | null; trades: string | null } | null };
  token: { mint: string; symbol: string | null; name: string | null; poolAddress: string; poolCreatedAt: string | null };
  findings: Finding[]; graph: GraphData; timeline: Candle[]; timelineError: string | null;
  peakReserveUsd: number | null; exit: ExitData | null; exitError: string | null;
  snapshots: { takenAt: string; reserveUsd: string | null; priceUsd?: string | null; volume24hUsd?: string | null }[];
  holders?: { wallet: string; pctSupply: number | null; valueUsd: number | null; label: string | null; realizedPnlUsd: number | null; explanation?: string | null; displayName?: string | null }[];
  traders?: { wallet: string; realizedPnlUsd: number | null; totalBuyUsd: number | null; totalSellUsd: number | null; explanation?: string | null; displayName?: string | null }[];
  recentTrades?: { txHash: string; wallet: string; kind: string; volumeUsd: number | null; blockTime: string; isAnomalous: boolean }[];
  tradeStats?: { buys: number; sells: number; volumeUsd: number };
  earlyWindow: { start: string; end: string; wallets: string[] } | null;
  attribution: string;
}
export interface ToolCall { id: string; tool: string; input: any; output: any; ms: number | null; error: string | null; createdAt: string }

export interface ClassifiedAccount { address: string; kind: string; ownerProgram: string | null; tokenOwner: string | null; tokenMint: string | null }
export interface TxTraceReport {
  kind: 'transaction'; signature: string; slot: number | null; blockTime: string | null; feePayer: string | null;
  summary: { totalSolExtracted: number; topExtractor: { address: string; solDelta: number } | null; topSource: { address: string; solDelta: number } | null; tokenMintsMoved: string[] };
  solGainers: { address: string; solDelta: number; endpoint: ClassifiedAccount | null }[];
  solLosers: { address: string; solDelta: number; endpoint: ClassifiedAccount | null }[];
  tokenMovers: { mint: string; from: string; to: string; deltaUi: number }[];
  parsedTransfers: { kind: string; source: string; destination: string; amountSol?: number; amountUi?: number; mint?: string }[];
  forwardHops: { fromWallet: string; signature: string; blockTime: string | null; edges: { to: string; endpoint: ClassifiedAccount | null; solAmount: number | null; tokenAmount: number | null; mint: string | null }[]; error?: string }[];
  forwardErrors: string[]; method: string; generatedAt: string;
}
export interface WalletProfileReport {
  kind: 'wallet'; address: string; existsOnChain: boolean; solBalance: number | null;
  funding: { fundedBy: string | null; fundedAt: string | null; amountSol: number | null; truncated: boolean; source: string } | null;
  topTokenBalances: { mint: string; amountUi: number }[];
  dbLinks: { fundedByMe: string[]; siblingsViaFunder: string[]; cases: { caseId: string; tokenMint: string; symbol: string | null; score: number; status: string; roles: string[] }[] };
  recentSignatures: { signature: string; blockTime: string | null; err: boolean }[];
  generatedAt: string;
}
export interface TraceRunSummary { id: string; kind: string; input: string; title: string | null; createdAt: string }

export const api = {
  cases: () => req<{ cases: FeedCase[] }>('/api/cases'),
  caseDetail: (id: string) => req<CaseDetail>(`/api/cases/${id}`),
  trace: (id: string) => req<{ caseId: string; status: string; toolCalls: ToolCall[] }>(`/api/cases/${id}/trace`),
  openCase: (mint: string) => req<any>('/api/cases', { method: 'POST', body: JSON.stringify({ mint }) }),
  openCaseUnified: (payload: { subjectType?: string; subjectId?: string; text?: string }) =>
    req<any>('/api/cases', { method: 'POST', body: JSON.stringify(payload) }),
  exit: (mint: string) => req<ExitData & { mint: string }>(`/api/exit?mint=${encodeURIComponent(mint)}`),
  runWatcher: () => req<any>('/api/watcher/run', { method: 'POST', body: '{}' }),
  traceTransaction: (signature: string) => req<{ id: string; report: TxTraceReport }>('/api/trace/transaction', { method: 'POST', body: JSON.stringify({ signature }) }),
  traceWallet: (address: string) => req<{ id: string; report: WalletProfileReport }>('/api/trace/wallet', { method: 'POST', body: JSON.stringify({ address }) }),
  traces: () => req<{ traces: TraceRunSummary[] }>('/api/traces'),
  traceById: (id: string) => req<{ id: string; kind: string; input: string; title: string | null; report: TxTraceReport | WalletProfileReport; createdAt: string }>(`/api/trace/${id}`),
  health: () => req<{ ok: boolean; db: boolean; coingeckoKey: boolean }>('/api/health'),
};

export interface ActorEntry {
  wallet: string; displayName: string | null; labelKind: string; confidence: string;
  explanation: string | null; note: string | null;
  caseId: string; caseHeadline: string | null; subjectType: string; tokenSymbol: string | null;
}
export const getActors = () => req<{ actors: ActorEntry[] }>('/api/actors');

export interface WatcherRunResult {
  seen: number; newTokens: string[]; snapshots: number;
  triaged: { mint: string; symbol: string | null; reserveUsd: number | null; score: number }[];
  casesOpened: string[]; rechecked: string[]; at: string;
}
export const runWatcherCycle = () => req<WatcherRunResult>('/api/watcher/run', { method: 'POST', body: '{}' });

export interface HealthStatus {
  ok: boolean; db: boolean; coingeckoKey: boolean;
  ai: { enabled: boolean; model: string | null };
  webIntel: { firecrawl: boolean };
  at?: string;
}
export const getHealth = () => req<HealthStatus>('/api/health');

export const short = (a: string) => (a && a.length > 14 ? `${a.slice(0, 6)}…${a.slice(-4)}` : a ?? '');
export const fmtUsd = (n: number | null | undefined) =>
  n === null || n === undefined || Number.isNaN(n) ? '—' : '$' + n.toLocaleString(undefined, { maximumFractionDigits: n >= 100 ? 0 : 2 });
export const fmtTime = (s: string | null | undefined) => (s ? new Date(s).toLocaleString() : '—');
