export type ChatRole = 'user' | 'assistant';

export interface ChatMessage {
  role: ChatRole;
  content: string;
}

export interface ChatRequestInput {
  caseId?: string | null;
  messages: ChatMessage[];
}

export interface ReasoningEntry {
  tool: string;
  summary: string;
}

export const WIDGET_TYPES = [
  'case',
  'token-chart',
  'price-changes',
  'actor',
  'findings',
  'holders',
  'exit',
] as const;
export type WidgetType = (typeof WIDGET_TYPES)[number];

export const TAB_WHITELIST = [
  'findings',
  'holders',
  'traders',
  'graph',
  'actors',
  'exit',
  'trades',
  'trace',
] as const;
export type ChatTab = (typeof TAB_WHITELIST)[number];

export const NAVIGATE_PREFIXES = ['/', '/cases', '/actors', '/watcher', '/saved'] as const;

export interface CaseWidgetData {
  caseId: string;
  symbol: string | null;
  subjectType: string;
  kind: string;
  status: string;
  score: number;
  severityLabel: string | null;
  headline: string | null;
  summary: string | null;
}

export interface TokenChartCandle {
  t: number;
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
}

export interface TokenChartWidgetData {
  symbol: string | null;
  priceUsd: number | null;
  candles: TokenChartCandle[];
}

export interface PriceChangesWidgetData {
  symbol: string | null;
  m5: number | null;
  h1: number | null;
  h6: number | null;
  h24: number | null;
}

export interface ActorSource {
  title: string | null;
  url: string;
  tier: string;
}

export interface ActorWidgetData {
  wallet: string;
  displayName: string | null;
  labelKind: string;
  confidence: string;
  explanation: string | null;
  sources: ActorSource[];
}

export interface FindingItem {
  code: string;
  kind: string;
  severity: string;
  confidence: string;
  message: string;
}

export interface FindingsWidgetData {
  caseId: string;
  items: FindingItem[];
}

export interface HolderItem {
  wallet: string;
  pctSupply: number | null;
  valueUsd: number | null;
  displayName: string | null;
  explanation: string | null;
}

export interface HoldersWidgetData {
  symbol: string | null;
  items: HolderItem[];
}

export interface ExitSampleItem {
  sizeUsd: number;
  outUsd: number | null;
  priceImpactPct: number | null;
}

export interface ExitWidgetData {
  symbol: string | null;
  modeled: boolean;
  reason: string | null;
  reserveUsd: number | null;
  peakReserveUsd: number | null;
  samples: ExitSampleItem[];
}

export type ChatWidget =
  | { type: 'case'; data: CaseWidgetData }
  | { type: 'token-chart'; data: TokenChartWidgetData }
  | { type: 'price-changes'; data: PriceChangesWidgetData }
  | { type: 'actor'; data: ActorWidgetData }
  | { type: 'findings'; data: FindingsWidgetData }
  | { type: 'holders'; data: HoldersWidgetData }
  | { type: 'exit'; data: ExitWidgetData };

export type ChatAction =
  | { type: 'openCase'; caseId: string; tab?: ChatTab }
  | { type: 'switchTab'; tab: ChatTab }
  | { type: 'navigate'; path: string };

export interface ChatResponse {
  reply: string;
  reasoning: ReasoningEntry[];
  widgets: ChatWidget[];
  actions: ChatAction[];
}

/** One SSE frame of POST /api/chat (`event: <event>\ndata: <json>\n\n`). */
export type ChatStreamEvent =
  | { event: 'reasoning'; data: ReasoningEntry }
  | { event: 'delta'; data: { text: string } }
  | { event: 'widgets'; data: { widgets: ChatWidget[] } }
  | { event: 'actions'; data: { actions: ChatAction[] } }
  | { event: 'done'; data: { reply: string } }
  | { event: 'error'; data: { error: string } };

export type ChatStreamEmit = (evt: ChatStreamEvent) => void | Promise<void>;

// ── Service internals (formerly service.ts) ────────────────────────────────

export interface PreparedChat {
  caseId: string | null;
  messages: ChatMessage[];
}
