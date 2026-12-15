/**
 * Shared frontend types — single source of truth.
 *
 * api.ts / chat.ts / chatActions.ts / auth.tsx / router.ts re-export
 * these names for compatibility; new code should import from here.
 * Component-local view models (e.g. CasesPage's row shape) stay local.
 */

// ── API response shapes (formerly frontend/src/lib/api.ts) ────────────────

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
  topTokenBalances: { mint: string; amountUi: number; symbol?: string | null; name?: string | null; priceUsd?: number | null; valueUsd?: number | null }[];
  dbLinks: { fundedByMe: string[]; siblingsViaFunder: string[]; cases: { caseId: string; tokenMint: string; symbol: string | null; score: number; status: string; roles: string[] }[] };
  recentSignatures: { signature: string; blockTime: string | null; err: boolean; kind?: string | null; solDeltaSol?: number | null; counterparty?: string | null }[];
  generatedAt: string;
}

export interface TraceRunSummary { id: string; kind: string; input: string; title: string | null; createdAt: string }

export interface ActorEntry {
  wallet: string; displayName: string | null; labelKind: string; confidence: string;
  explanation: string | null; note: string | null;
  caseId: string; caseHeadline: string | null; subjectType: string; tokenSymbol: string | null;
}

export interface WatcherRunResult {
  seen: number; newTokens: string[]; snapshots: number;
  triaged: { mint: string; symbol: string | null; reserveUsd: number | null; score: number }[];
  casesOpened: string[]; rechecked: string[]; at: string;
}

export interface HealthStatus {
  ok: boolean; db: boolean; coingeckoKey: boolean;
  ai: { enabled: boolean; model: string | null };
  webIntel: { firecrawl: boolean };
  at?: string;
}

// ── Case store shape (formerly lib/store.ts) ──────────────────────────────

export interface UnifiedCase {
  id: string;
  subjectType: string;
  subjectId: string;
  kind: string;
  status: string;
  score: number;
  severityLabel: string | null;
  headline: string | null;
  summary: string | null;
  openedBy: string;
  openedAt: string;
  updatedAt: string;
  codes: string[];
  findingCount: number | null;
  token: {
    mint: string;
    symbol: string | null;
    name: string | null;
    poolAddress: string;
    poolCreatedAt: string | null;
  } | null;
}

// ── Chat (formerly lib/chat.ts + lib/chatActions.ts) ──────────────────────

export type ChatWidgetType =
  | 'case'
  | 'token-chart'
  | 'price-changes'
  | 'actor'
  | 'findings'
  | 'holders'
  | 'exit';

export interface ChatWidget {
  type: ChatWidgetType;
  data?: any;
  [key: string]: any;
}

export type ChatAction =
  | { type: 'openCase'; caseId: string; tab?: string }
  | { type: 'switchTab'; tab: string }
  | { type: 'navigate'; path: string };

export interface ChatReasoningStep {
  tool: string;
  summary: string;
}

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  reasoning?: ChatReasoningStep[];
  widgets?: ChatWidget[];
  actions?: ChatAction[];
  /** Raw mid-stream error message; the panel renders it as a muted note. */
  errorNote?: string;
}

export interface ChatResponse {
  reply: string;
  reasoning: ChatReasoningStep[];
  widgets: ChatWidget[];
  actions: ChatAction[];
}

export interface ChatStreamHandlers {
  onReasoning?: (step: ChatReasoningStep) => void;
  onDelta?: (text: string) => void;
  onWidgets?: (widgets: ChatWidget[]) => void;
  onActions?: (actions: ChatAction[]) => void;
}

// ── Chat widget payloads (formerly components/chat/*) ─────────────────────

export interface ActorWidgetData {
  wallet: string;
  displayName: string | null;
  labelKind: string;
  confidence: string | null;
  explanation: string | null;
  sources: { title: string | null; url: string | null; tier: string | null }[];
}

export interface CaseWidgetData {
  caseId: string;
  symbol?: string | null;
  subjectId?: string | null;
  subjectType?: string | null;
  kind?: string | null;
  status?: string | null;
  score?: number | null;
  severityLabel?: string | null;
  headline?: string | null;
  summary?: string | null;
}

export interface ExitWidgetData {
  symbol: string | null;
  modeled: boolean;
  reason: string | null;
  reserveUsd: number | null;
  peakReserveUsd: number | null;
  samples: { sizeUsd: number; outUsd: number | null; priceImpactPct: number | null }[];
}

export interface FindingsWidgetData {
  caseId: string;
  items: {
    code: string | null;
    kind: string | null;
    severity: string | null;
    confidence: string | null;
    message: string | null;
  }[];
}

export interface HoldersWidgetData {
  symbol: string | null;
  items: {
    wallet: string;
    pctSupply: number | null;
    valueUsd: number | null;
    displayName: string | null;
    explanation: string | null;
  }[];
}

export interface PriceChangesWidgetData {
  symbol?: string | null;
  m5?: number | null;
  h1?: number | null;
  h6?: number | null;
  h24?: number | null;
}

export interface TokenChartCandle {
  t: number;
  o: number;
  h: number;
  l: number;
  c: number;
  v?: number;
}

export interface TokenChartWidgetData {
  symbol?: string | null;
  priceUsd?: number | null;
  candles?: TokenChartCandle[] | null;
}

// ── Auth (formerly lib/auth.tsx) ──────────────────────────────────────────

export interface AuthUser {
  id: string;
  username: string;
  createdAt?: string;
}

export interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  login: (username: string, password: string) => Promise<AuthUser>;
  register: (username: string, password: string) => Promise<AuthUser>;
  logout: () => Promise<void>;
}

// ── Routing (formerly lib/router.ts, app-sidebar.tsx) ─────────────────────

export interface RouteState {
  path: string;
  params: Record<string, string>;
  query: URLSearchParams;
}

export type SidebarView = 'overview' | 'cases' | 'traces' | 'actors' | 'watcher' | 'saved' | 'case';

// ── Shared table rows (formerly per-component locals in CaseDetailPage/CaseActors/CaseHoldersTab/CaseTraders) 

/** Actor row as returned in case detail / actors responses (superset of the former per-component locals). */
export type ActorRow = {
  wallet: string;
  displayName: string | null;
  labelKind: string;
  confidence: string;
  sources: { url: string; title: string | null; tier: string }[];
  note: string | null;
  explanation?: string | null;
};

/** Holder row (superset of the former CaseActors/CaseHoldersTab locals). */
export type HolderRow = {
  wallet: string;
  pctSupply: number | null;
  valueUsd: number | null;
  label?: string | null;
  displayName?: string | null;
  explanation?: string | null;
};

/** Trader row (superset of the former CaseActors/CaseTraders locals). */
export type TraderRow = {
  wallet: string;
  realizedPnlUsd: number | null;
  totalBuyUsd: number | null;
  totalSellUsd: number | null;
  displayName?: string | null;
  explanation?: string | null;
};

/** Paginated cross-case actor index response (GET /api/actors). */
export interface ActorsResponse {
  actors: ActorEntry[];
  total: number;
  limit: number;
  offset: number;
  totals: { wallets: number; reported: number; cases: number };
}
