import type { CaseEvent } from './types.js';
export type { CaseEvent } from './types.js';

/**
 * In-process pub/sub for case investigation events (SSE).
 * Publishers: agent loop + deterministic pipeline tool executions.
 * Subscribers: GET /api/cases/:id/stream.
 * Event shapes mirror the AI SDK data-stream protocol:
 *   {type:'tool-input-available', seq, toolName, input}
 *   {type:'tool-output-available', seq, toolName, output}
 *   {type:'tool-error', seq, toolName, error}
 *   {type:'status', status, score, headline}
 *   {type:'done', caseId, status, score}
 */


type Listener = (e: CaseEvent) => void;

const listeners = new Map<string, Set<Listener>>();
const counters = new Map<string, number>();

export function publishCaseEvent(caseId: string, event: Omit<CaseEvent, 'seq'>): void {
  const seq = (counters.get(caseId) ?? 0) + 1;
  counters.set(caseId, seq);
  const full = { ...event, seq } as CaseEvent;
  const subs = listeners.get(caseId);
  if (!subs?.size) return;
  for (const fn of subs) {
    try { fn(full); } catch {}
  }
}

export function subscribeCaseEvents(caseId: string, fn: Listener): () => void {
  let set = listeners.get(caseId);
  if (!set) {
    set = new Set();
    listeners.set(caseId, set);
  }
  set.add(fn);
  return () => {
    set!.delete(fn);
    if (!set!.size) listeners.delete(caseId);
  };
}
