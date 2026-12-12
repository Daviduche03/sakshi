import { create } from 'zustand';

/**
 * Single client-side data store (Zustand). The unified cases list is
 * fetched ONCE here (in-flight deduped + 15s freshness) and shared by
 * the sidebar recent list, overview cards/rows, and the Cases page —
 * replacing the previous per-component fetches of the same endpoint.
 */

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

interface CaseStore {
  cases: UnifiedCase[];
  loadedAt: number | null;
  inflight: Promise<void> | null;
  loadCases: (force?: boolean) => Promise<void>;
  upsertCase: (c: UnifiedCase) => void;
}

const FRESH_MS = 15_000;

export const useCaseStore = create<CaseStore>((set, get) => ({
  cases: [],
  loadedAt: null,
  inflight: null,

  loadCases: async (force = false) => {
    const s = get();
    if (s.inflight) return s.inflight;
    if (!force && s.loadedAt && Date.now() - s.loadedAt < FRESH_MS) return;
    const p = (async () => {
      try {
        const res = await fetch('/api/cases');
        if (!res.ok) return;
        const json = await res.json();
        if (Array.isArray(json.cases)) {
          set({ cases: json.cases, loadedAt: Date.now() });
        }
      } catch {
        // mark attempted so loading skeletons stop; keep previous data
        set({ loadedAt: Date.now() });
      } finally {
        set({ inflight: null });
      }
    })();
    set({ inflight: p });
    return p;
  },

  upsertCase: (c) => {
    const cases = get().cases;
    const idx = cases.findIndex((x) => x.id === c.id);
    const next = idx >= 0 ? cases.map((x) => (x.id === c.id ? c : x)) : [c, ...cases];
    set({ cases: next, loadedAt: Date.now() });
  },
}));
