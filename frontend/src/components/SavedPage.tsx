import { useEffect, useMemo, useState } from 'react';
import { BookmarkIcon, XIcon } from 'lucide-react';
import { Link } from '@/lib/router';
import { short } from '@/lib/api';
import { fetchSavedIds, unsaveCase } from '@/lib/bookmarks';
import { useCaseStore } from '@/lib/store';
import { Skeleton } from '@/components/ui/skeleton';

export default function SavedPage() {
  const cases = useCaseStore((s) => s.cases);
  const loadedAt = useCaseStore((s) => s.loadedAt);
  const loadCases = useCaseStore((s) => s.loadCases);
  const [savedIds, setSavedIds] = useState<string[]>([]);
  const [savedLoaded, setSavedLoaded] = useState(false);

  useEffect(() => { loadCases(); }, [loadCases]);
  useEffect(() => {
    let alive = true;
    fetchSavedIds()
      .then((ids) => { if (alive) { setSavedIds(ids); setSavedLoaded(true); } })
      .catch(() => { if (alive) setSavedLoaded(true); });
    return () => { alive = false; };
  }, []);

  const byId = useMemo(() => new Map(cases.map((c) => [c.id, c])), [cases]);
  const savedCases = savedIds.map((id) => byId.get(id)).filter((c) => c !== undefined);
  const unresolved = savedIds.length - savedCases.length;

  function remove(id: string) {
    setSavedIds((prev) => prev.filter((x) => x !== id));
    unsaveCase(id).catch(() => {});
  }

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pt-8 pb-10">
      <h1 className="text-xl font-semibold">Saved</h1>
      <p className="text-sm text-muted-foreground">
        Cases you bookmarked, saved to your account — they follow you across browsers and devices.
      </p>

      {!savedLoaded || loadedAt === null ? (
        <div className="mt-4 space-y-3">
          {[0, 1].map((i) => <Skeleton key={i} className="h-14 w-full rounded-xl" />)}
        </div>
      ) : savedIds.length === 0 ? (
        <div className="mt-4 rounded-xl bg-sidebar px-4 py-8 text-center">
          <BookmarkIcon className="mx-auto size-6 text-muted-foreground" />
          <p className="mt-2 text-sm font-medium">Nothing saved yet</p>
          <p className="mx-auto mt-1 max-w-md text-xs text-muted-foreground">
            Bookmark a case with the bookmark button on its row in the{' '}
            <Link to="/cases" className="font-medium text-foreground hover:underline">Cases list</Link>{' '}
            and it will appear here.
          </p>
        </div>
      ) : loadedAt === null ? (
        <div className="mt-4 space-y-3">
          {[0, 1].map((i) => <Skeleton key={i} className="h-14 w-full rounded-xl" />)}
        </div>
      ) : (
        <>
          <div className="mt-4 divide-y divide-border/60 overflow-hidden rounded-xl bg-sidebar">
            {savedCases.map((c) => (
              <div key={c.id} className="flex items-center gap-3 px-4 py-3">
                <Link to={`/cases/${c.id}`} className="min-w-0 flex-1 transition-colors">
                  <span className="flex items-baseline gap-2">
                    <span className="shrink-0 text-sm font-medium">{c.token?.symbol ?? short(c.subjectId)}</span>
                    <span className="truncate text-sm text-muted-foreground">
                      {c.headline ?? c.status.replaceAll('_', ' ')}
                    </span>
                  </span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {c.status.replaceAll('_', ' ')} · opened by {c.openedBy === 'agent' ? 'agent' : c.openedBy}
                  </span>
                </Link>
                <span className="w-16 shrink-0 text-right text-sm font-semibold tabular-nums">
                  {c.subjectType === 'token' ? c.score : (c.severityLabel ?? '—')}
                </span>
                <button
                  type="button"
                  onClick={() => remove(c.id)}
                  aria-label="Remove bookmark"
                  title="Remove bookmark"
                  className="shrink-0 rounded-full p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                >
                  <XIcon className="size-4" />
                </button>
              </div>
            ))}
            {savedCases.length === 0 && (
              <p className="px-4 py-6 text-sm text-muted-foreground">
                Your saved cases could not be found — they may have been removed from the server.
              </p>
            )}
          </div>
          {unresolved > 0 && savedCases.length > 0 && (
            <p className="mt-2 text-xs text-muted-foreground">
              {unresolved} saved bookmark{unresolved === 1 ? '' : 's'} no longer resolve{unresolved === 1 ? 's' : ''} to a known case.
            </p>
          )}
        </>
      )}
    </div>
  );
}
