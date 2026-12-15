import { useEffect, useMemo, useState } from 'react';
import { BookmarkIcon, ChevronLeftIcon, ChevronRightIcon, SearchIcon } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { fmtTime, short } from '@/lib/api';
import { useCaseStore } from '@/lib/store';
import { fetchSavedIds, saveCase, unsaveCase } from '@/lib/bookmarks';
import { Skeleton } from '@/components/ui/skeleton';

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


const FILTERS: ('All' | CaseKind)[] = ['All', 'Rug', 'Theft'];

function scoreClass(score: number | null): string {
  if (score === null) return 'text-foreground';
  if (score >= 70) return 'text-red-400';
  if (score >= 40) return 'text-amber-400';
  return 'text-muted-foreground';
}

export default function CasesPage({ onOpenCase }: { onOpenCase: (id: string) => void }) {
  const cases = useCaseStore((s) => s.cases);
  const loading = useCaseStore((s) => s.loadedAt === null);
  const loadCases = useCaseStore((s) => s.loadCases);
  const [filter, setFilter] = useState<'All' | CaseKind>('All');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const [savedIds, setSavedIds] = useState<string[]>([]);

  useEffect(() => { loadCases(); }, [loadCases]);
  useEffect(() => { setPage(0); }, [filter, search]);
  useEffect(() => {
    let alive = true;
    fetchSavedIds().then((ids) => { if (alive) setSavedIds(ids); }).catch(() => {});
    return () => { alive = false; };
  }, []);

  function toggleSaved(id: string) {
    const was = savedIds.includes(id);
    setSavedIds((prev) => (was ? prev.filter((x) => x !== id) : [id, ...prev]));
    const p = was ? unsaveCase(id) : saveCase(id);
    p.catch(() => setSavedIds((prev) => (was ? [id, ...prev] : prev.filter((x) => x !== id))));
  }

  const all: UnifiedCase[] = useMemo(() => cases.filter((c) => c.kind !== 'actor').map((c) => ({
      id: c.id,
      kind: c.kind === 'theft' ? 'Theft' : c.kind === 'actor' ? 'Actor' : 'Rug',
      subject: c.token?.symbol ?? short(c.subjectId),
      subjectDetail: c.token ? short(c.token.mint) : undefined,
      headline: c.headline ?? c.status.replaceAll('_', ' '),
      scoreLabel: c.subjectType === 'token' ? `${c.score}` : (c.severityLabel ?? (c.kind === 'theft' ? 'trace' : 'profile')),
      scoreValue: c.subjectType === 'token' ? c.score : null,
      status: c.status.replaceAll('_', ' '),
      openedBy: c.openedBy === 'agent' ? 'agent' : 'you',
      openedAt: c.openedAt,
      findingsCount: c.findingCount,
      codes: c.codes ?? [],
    })), [cases]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return all.filter((c) => {
      if (filter !== 'All' && c.kind !== filter) return false;
      if (!q) return true;
      return [c.subject, c.headline, c.kind, c.status].join(' ').toLowerCase().includes(q);
    });
  }, [all, filter, search]);

  const flagged = cases.filter((c) => c.status === 'flagged').length;

  const PAGE_SIZE = 10;
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);
  const paged = filtered.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);

  return (
    <div className="mx-auto flex h-[calc(100svh-5rem)] w-full max-w-5xl flex-col px-4 pt-8 pb-4">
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

      <div className="mt-4 flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl bg-sidebar ring-1 ring-sidebar-border">
        <div className="min-h-0 flex-1 overflow-auto">
        <div className="min-w-[880px]">
        <div className="flex items-center gap-3 px-4 py-2.5 text-xs text-muted-foreground">
          <span className="w-16 shrink-0">Type</span>
          <span className="min-w-0 flex-1">Case</span>
          <span className="w-48 shrink-0">Signals</span>
          <span className="w-20 shrink-0 text-right">Findings</span>
          <span className="w-20 shrink-0 text-right">Score</span>
          <span className="w-36 shrink-0 text-right">Status</span>
          <span className="w-36 shrink-0 text-right">Opened</span>
          <span className="w-8 shrink-0" aria-hidden="true" />
        </div>
        {loading && filtered.length === 0 && [0, 1, 2, 3].map((i) => (
          <div key={i} className="px-4 py-3"><Skeleton className="h-10 w-full" /></div>
        ))}
        {paged.map((c) => (
          <button
            key={`${c.kind}-${c.id}`}
            onClick={() => { setSelectedId(c.id); onOpenCase(c.id); }}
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
              {c.findingsCount !== null && (
                <span className="block truncate text-xs text-muted-foreground">{c.findingsCount} findings · by {c.openedBy}</span>
              )}
            </span>
            <span className="w-48 shrink-0 truncate text-xs text-muted-foreground" title={c.codes.join(', ')}>
              {c.codes.length ? c.codes.join(' · ') : '—'}
            </span>
            <span className="w-20 shrink-0 text-right text-sm text-muted-foreground">
              {c.findingsCount ?? '—'}
            </span>
            <span className={`w-20 shrink-0 text-right text-sm font-semibold ${scoreClass(c.scoreValue)}`}>{c.scoreLabel}</span>
            <span className="w-36 shrink-0 text-right text-sm text-muted-foreground">{c.status}</span>
            <span className="w-36 shrink-0 text-right text-sm text-muted-foreground">{fmtTime(c.openedAt)}</span>
            <span
              role="button"
              tabIndex={0}
              aria-label={savedIds.includes(c.id) ? 'Remove bookmark' : 'Bookmark case'}
              title={savedIds.includes(c.id) ? 'Remove bookmark' : 'Bookmark case'}
              className="flex w-8 shrink-0 items-center justify-center rounded-full p-1.5 text-muted-foreground transition-colors hover:text-foreground"
              onClick={(e) => { e.preventDefault(); e.stopPropagation(); toggleSaved(c.id); }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault(); e.stopPropagation();
                  toggleSaved(c.id);
                }
              }}
            >
              <BookmarkIcon className={`size-4 ${savedIds.includes(c.id) ? 'fill-current text-foreground' : ''}`} />
            </span>
          </button>
        ))}
        {filtered.length === 0 && (
          <div className="px-4 py-6 text-sm text-muted-foreground">
            No cases match — run an investigation from the Overview input.
          </div>
        )}
        </div>
        </div>
        {filtered.length > PAGE_SIZE && (
          <div className="flex shrink-0 items-center justify-between border-t border-border/60 px-2 py-3">
            <Button
              variant="ghost"
              size="sm"
              disabled={safePage === 0}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
            >
              <ChevronLeftIcon className="size-4" /> Previous
            </Button>
            <span className="text-xs text-muted-foreground tabular-nums">
              Page {safePage + 1} of {pageCount} · {filtered.length} cases
            </span>
            <Button
              variant="ghost"
              size="sm"
              disabled={safePage >= pageCount - 1}
              onClick={() => setPage((p) => Math.min(pageCount - 1, p + 1))}
            >
              Next <ChevronRightIcon className="size-4" />
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
