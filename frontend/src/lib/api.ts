const BASE = (import.meta.env.VITE_API_URL as string | undefined) ?? '';
import type { FeedCase, Evidence, Finding, GraphNode, GraphData, Candle, ExitData, CaseDetail, ToolCall, ClassifiedAccount, TxTraceReport, WalletProfileReport, TraceRunSummary, ActorEntry, WatcherRunResult, HealthStatus, ActorsResponse } from './types';
export type { FeedCase, Evidence, Finding, GraphNode, GraphData, Candle, ExitData, CaseDetail, ToolCall, ClassifiedAccount, TxTraceReport, WalletProfileReport, TraceRunSummary, ActorEntry, WatcherRunResult, HealthStatus, ActorsResponse } from './types';


async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    headers: { 'content-type': 'application/json' },
    ...init,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((json as any).error ?? `request failed (${res.status})`);
  return json as T;
}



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
  openWalletCase: (address: string) =>
    req<{ caseId: string }>('/api/cases', { method: 'POST', body: JSON.stringify({ subjectType: 'wallet', subjectId: address }) }),
  health: () => req<{ ok: boolean; db: boolean; coingeckoKey: boolean }>('/api/health'),
};

export const getActors = (limit = 10, offset = 0) =>
  req<ActorsResponse>(`/api/actors?limit=${limit}&offset=${offset}`);

export const runWatcherCycle = () => req<WatcherRunResult>('/api/watcher/run', { method: 'POST', body: '{}' });

export const getHealth = () => req<HealthStatus>('/api/health');

export const short = (a: string) => (a && a.length > 14 ? `${a.slice(0, 6)}…${a.slice(-4)}` : a ?? '');
export const fmtUsd = (n: number | null | undefined) =>
  n === null || n === undefined || Number.isNaN(n) ? '—' : '$' + n.toLocaleString(undefined, { maximumFractionDigits: n >= 100 ? 0 : 2 });
export const fmtTime = (s: string | null | undefined) => (s ? new Date(s).toLocaleString() : '—');
