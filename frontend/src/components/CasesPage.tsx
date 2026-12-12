import { useEffect, useMemo, useState } from 'react';
import { SearchIcon } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { fmtTime, short } from '@/lib/api';

type CaseKind = 'Rug' | 'Theft' | 'Actor';

interface UnifiedCase {
  id: string;
  kind: CaseKind;
  subject: string;
  subjectDetail?: string;
  headline: string;
  scoreLabel: string;
  scoreValue: number | null;
  status: string;
  openedBy: string;
  openedAt: string;
  findingsCount: number | null;
  codes: string[];
}

interface CaseRow {
  id: string;
  status: string;
  score: number;
  headline: string | null;
  openedBy: string;
  openedAt: string;
  findingCount: number;
  codes: string[];
  token: { symbol: string | null; mint: string };
}

interface TraceRow {
  id: string;
  kind: string;
  input: string;
  title: string | null;
  createdAt: string;
}

const FILTERS: ('All' | CaseKind)[] = ['All', 'Rug', 'Theft', 'Actor'];

function scoreClass(score: number | null): string {
  if (score === null) return 'text-foreground';
  if (score >= 70) return 'text-red-400';
  if (score >= 40) return 'text-amber-400';
  return 'text-muted-foreground';
}

export default function CasesPage() {
  const [cases, setCases] = useState<CaseRow[]>([]);
  const [traces, setTraces] = useState<TraceRow[]>([]);
  const [filter, setFilter] = useState<'All' | CaseKind>('All');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const [cRes, tRes] = await Promise.all([
          fetch('/api/cases').then((r) => (r.ok ? r.json() : null)).catch(() => null),
          fetch('/api/traces').then((r) => (r.ok ? r.json() : null)).catch(() => null),
        ]);
        if (!alive) return;
        if (cRes?.cases) setCases(cRes.cases);
        if (tRes?.traces) setTraces(tRes.traces);
      } catch {}
    };
    load();
    return () => { alive = false; };
  }, []);

  const all: UnifiedCase[] = useMemo(() => {
    const rugCases: UnifiedCase[] = cases.map((c) => ({
      id: c.id,
      kind: 'Rug',
      subject: c.token.symbol ?? short(c.token.mint),
      subjectDetail: short(c.token.mint),
      headline: c.headline ?? c.status.replaceAll('_', ' '),
      scoreLabel: `${c.score}`,
      scoreValue: c.score,
      status: c.status.replaceAll('_', ' '),
      openedBy: c.openedBy === 'agent' ? 'agent' : 'you',
      openedAt: c.openedAt,
      findingsCount: c.findingCount,
      codes: c.codes ?? [],
    }));
    const traceCases: UnifiedCase[] = traces.map((tr) => ({
      id: tr.id,
      kind: tr.kind === 'wallet' ? 'Actor' : 'Theft',
      subject: short(tr.input),
      headline: tr.title ?? (tr.kind === 'wallet' ? 'Wallet profile' : 'Transaction trace'),
      scoreLabel: tr.kind === 'wallet' ? 'profile' : 'trace',
      scoreValue: null,
      status: 'closed',
      openedBy: 'you',
      openedAt: tr.createdAt,
      findingsCount: null,
      codes: [],
    }));
    return [...rugCases, ...traceCases].sort((a, b) => +new Date(b.openedAt) - +new Date(a.openedAt));
  }, [cases, traces]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return all.filter((c) => {
      if (filter !== 'All' && c.kind !== filter) return false;
      if (!q) return true;
      return [c.subject, c.headline, c.kind, c.status].join(' ').toLowerCase().includes(q);
    });
  }, [all, filter, search]);

  const flagged = cases.filter((c) => c.status === 'flagged').length;

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pt-8 pb-10">
      <div className="flex flex-wrap items-center gap-3">
        <div>
          <h1 className="text-xl font-semibold">Cases</h1>
          <p className="text-sm text-muted-foreground">
            {all.length} investigation{all.length === 1 ? '' : 's'} · {flagged} flagged · rug, theft, and actor cases in one place
          </p>
        </div>
        <div className="relative ml-auto w-full max-w-xs">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search cases…"
            aria-label="Search cases"
            className="h-9 rounded-full bg-sidebar pr-3 pl-9"
          />
        </div>
      </div>

      <div className="mt-5 flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <Button
            key={f}
            size="sm"
            variant={filter === f ? 'default' : 'outline'}
            className="rounded-full"
            onClick={() => setFilter(f)}
          >
            {f}
          </Button>
        ))}
      </div>

      <div className="mt-4 overflow-hidden rounded-xl bg-sidebar ring-1 ring-sidebar-border">
        <div className="flex items-center gap-3 px-4 py-2.5 text-xs text-muted-foreground">
          <span className="w-16 shrink-0">Type</span>
          <span className="min-w-0 flex-1">Case</span>
          <span className="w-48 shrink-0">Signals</span>
          <span className="w-20 shrink-0 text-right">Findings</span>
          <span className="w-40 shrink-0 text-right">Score / Status</span>
          <span className="w-36 shrink-0 text-right">Opened</span>
        </div>
        {filtered.map((c) => (
          <button
            key={`${c.kind}-${c.id}`}
            onClick={() => setSelectedId(c.id)}
            className={`flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-sidebar-accent ${selectedId === c.id ? 'bg-sidebar-accent' : ''}`}
          >
            <span className="w-16 shrink-0">
              <Badge variant={c.kind === 'Rug' ? 'outline' : c.kind === 'Theft' ? 'secondary' : 'ghost'}>{c.kind}</Badge>
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-baseline gap-2">
                <span className="truncate text-sm font-medium">{c.subject}</span>
                {c.subjectDetail && <span className="shrink-0 text-xs text-muted-foreground">{c.subjectDetail}</span>}
              </span>
              <span className="block truncate text-sm text-muted-foreground">{c.headline}</span>
            </span>
            <span className="w-48 shrink-0 truncate text-xs text-muted-foreground" title={c.codes.join(', ')}>
              {c.codes.length ? c.codes.join(' · ') : '—'}
            </span>
            <span className="w-20 shrink-0 text-right text-sm text-muted-foreground">
              {c.findingsCount ?? '—'}
            </span>
            <span className="w-40 shrink-0 text-right">
              <span className={`text-sm font-semibold ${scoreClass(c.scoreValue)}`}>{c.scoreLabel}</span>{' '}
              <span className="text-sm text-muted-foreground">· {c.status}</span>
              {c.findingsCount !== null && (
                <span className="block text-xs text-muted-foreground">{c.findingsCount} findings · by {c.openedBy}</span>
              )}
            </span>
            <span className="w-36 shrink-0 text-right text-sm text-muted-foreground">{fmtTime(c.openedAt)}</span>
          </button>
        ))}
        {filtered.length === 0 && (
          <div className="px-4 py-6 text-sm text-muted-foreground">
            No cases match — run an investigation from the Overview input.
          </div>
        )}
      </div>
    </div>
  );
}
