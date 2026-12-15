import { useEffect, useMemo, useState } from 'react';
import { Loader2Icon, PlayIcon } from 'lucide-react';
import { Link } from '@/lib/router';
import { getHealth, runWatcherCycle, short, type HealthStatus, type WatcherRunResult } from '@/lib/api';
import { useCaseStore } from '@/lib/store';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';

// The watcher opens cases via the agent, so its cases carry openedBy
// 'agent' (older/manual runs may use 'watcher').
const isWatcherOpened = (openedBy: string) => openedBy === 'watcher' || openedBy === 'agent';

export default function WatcherPage() {
  const cases = useCaseStore((s) => s.cases);
  const loadCases = useCaseStore((s) => s.loadCases);
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<WatcherRunResult | null>(null);
  const [runError, setRunError] = useState<string | null>(null);

  useEffect(() => { loadCases(); }, [loadCases]);
  useEffect(() => {
    let cancelled = false;
    getHealth()
      .then((h) => { if (!cancelled) setHealth(h); })
      .catch((e) => { if (!cancelled) setHealthError(e instanceof Error ? e.message : String(e)); });
    return () => { cancelled = true; };
  }, []);

  const counts = useMemo(() => ({
    total: cases.length,
    flagged: cases.filter((c) => c.status === 'flagged').length,
    investigating: cases.filter((c) => c.status === 'investigating').length,
    watcherOpened: cases.filter((c) => isWatcherOpened(c.openedBy)).length,
  }), [cases]);

  const watcherCases = useMemo(
    () => cases
      .filter((c) => isWatcherOpened(c.openedBy))
      .sort((a, b) => b.openedAt.localeCompare(a.openedAt))
      .slice(0, 10),
    [cases],
  );

  async function runNow() {
    setRunning(true);
    setRunError(null);
    setResult(null);
    try {
      const r = await runWatcherCycle();
      setResult(r);
      await loadCases(true);
    } catch (e) {
      setRunError(e instanceof Error ? e.message : String(e));
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pt-8 pb-10">
      <h1 className="text-xl font-semibold">Watcher</h1>
      <p className="text-sm text-muted-foreground">
        The watcher scans for new pools, triages them, and opens investigations on the most suspicious ones.
      </p>

      <h2 className="mt-6 text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">Service status</h2>
      {healthError ? (
        <div className="mt-2 rounded-xl bg-red-500/10 px-4 py-3 text-sm text-red-300 ring-1 ring-red-500/30">
          Could not reach the API health check: {healthError}
        </div>
      ) : health === null ? (
        <div className="mt-2 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-16 w-full rounded-xl" />)}
        </div>
      ) : (
        <div className="mt-2 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatusCard label="CoinGecko key" ok={health.coingeckoKey} detail={health.coingeckoKey ? 'configured' : 'not configured'} />
          <StatusCard
            label="AI"
            ok={health.ai.enabled}
            detail={health.ai.enabled ? (health.ai.model ?? 'enabled') : 'no API key'}
          />
          <StatusCard label="Database" ok={health.db} detail={health.db ? 'reachable' : 'unreachable'} />
          <StatusCard label="Firecrawl" ok={health.webIntel.firecrawl} detail={health.webIntel.firecrawl ? 'configured' : 'not configured'} />
        </div>
      )}

      <h2 className="mt-6 text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">Cases</h2>
      <div className="mt-2 flex flex-wrap items-center gap-x-8 gap-y-2 rounded-xl bg-sidebar px-4 py-3">
        <SummaryStat value={String(counts.total)} label={counts.total === 1 ? 'case' : 'cases'} />
        <SummaryStat value={String(counts.flagged)} label="flagged" />
        <SummaryStat value={String(counts.investigating)} label="investigating" />
        <SummaryStat value={String(counts.watcherOpened)} label="opened by watcher" />
      </div>

      <div className="mt-4 rounded-xl bg-sidebar px-4 py-4">
        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={runNow} disabled={running} className="rounded-full">
            {running
              ? <Loader2Icon className="size-4 animate-spin" />
              : <PlayIcon className="size-4" />}
            {running ? 'Running cycle…' : 'Run watcher cycle now'}
          </Button>
          <p className="text-xs text-muted-foreground">
            Locally the watcher runs on its own every WATCH_INTERVAL_MS; on Vercel it is manual-only, so use this button to trigger a cycle.
          </p>
        </div>
        {runError && (
          <div className="mt-3 rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-300 ring-1 ring-red-500/30">
            Watcher cycle failed: {runError}
          </div>
        )}
        {result && (
          <div className="mt-3 rounded-lg bg-muted/60 px-3 py-2 text-sm text-muted-foreground">
            Cycle complete: <span className="font-medium text-foreground tabular-nums">{result.seen}</span> pools seen ·{' '}
            <span className="font-medium text-foreground tabular-nums">{result.newTokens.length}</span> new token{result.newTokens.length === 1 ? '' : 's'} ·{' '}
            <span className="font-medium text-foreground tabular-nums">{result.casesOpened.length}</span> case{result.casesOpened.length === 1 ? '' : 's'} opened ·{' '}
            <span className="font-medium text-foreground tabular-nums">{result.rechecked.length}</span> flagged rechecked
          </div>
        )}
      </div>

      <h2 className="mt-6 text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
        Recent watcher-opened cases <span className="text-foreground">{watcherCases.length}</span>
      </h2>
      <div className="mt-2 divide-y divide-border/60 overflow-hidden rounded-xl bg-sidebar">
        {watcherCases.length === 0 ? (
          <p className="px-4 py-6 text-sm text-muted-foreground">
            No watcher-opened cases yet. Run a watcher cycle above and any cases it opens will be listed here.
          </p>
        ) : watcherCases.map((c) => (
          <Link
            key={c.id}
            to={`/cases/${c.id}`}
            className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-sidebar-accent"
          >
            <span className="min-w-0 flex-1">
              <span className="flex items-baseline gap-2">
                <span className="truncate text-sm font-medium">{c.token?.symbol ?? short(c.subjectId)}</span>
                <span className="truncate text-sm text-muted-foreground">{c.headline ?? c.status.replaceAll('_', ' ')}</span>
              </span>
            </span>
            <span className="shrink-0 text-sm text-muted-foreground">{c.status.replaceAll('_', ' ')}</span>
            <span className="w-12 shrink-0 text-right text-sm font-semibold tabular-nums">
              {c.subjectType === 'token' ? c.score : (c.severityLabel ?? '—')}
            </span>
          </Link>
        ))}
      </div>
    </div>
  );
}

function StatusCard({ label, ok, detail }: { label: string; ok: boolean; detail: string }) {
  return (
    <div className="rounded-xl bg-sidebar px-4 py-3">
      <div className="flex items-center gap-2">
        <span className={`size-2 rounded-full ${ok ? 'bg-emerald-400' : 'bg-red-400'}`} />
        <span className="text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">{label}</span>
      </div>
      <div className="mt-1 truncate text-sm font-medium" title={detail}>{detail}</div>
    </div>
  );
}

function SummaryStat({ value, label }: { value: string; label: string }) {
  return (
    <div className="flex items-baseline gap-2">
      <span className="text-lg font-semibold tabular-nums">{value}</span>
      <span className="text-xs text-muted-foreground">{label}</span>
    </div>
  );
}
