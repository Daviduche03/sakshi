import { useEffect, useMemo, useState } from 'react';
import { Link } from '@/lib/router';
import { getActors, short, type ActorEntry } from '@/lib/api';
import { walletCodename } from '@/lib/walletName';
import WalletAvatar from './WalletAvatar';
import { Skeleton } from '@/components/ui/skeleton';

interface WalletGroup {
  wallet: string;
  entries: ActorEntry[];
}

export default function ActorsPage() {
  const [actors, setActors] = useState<ActorEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    getActors()
      .then((r) => { if (!cancelled) setActors(r.actors); })
      .catch((e) => { if (!cancelled) setError(e instanceof Error ? e.message : String(e)); });
    return () => { cancelled = true; };
  }, []);

  const groups = useMemo<WalletGroup[]>(() => {
    const byWallet = new Map<string, WalletGroup>();
    for (const a of actors ?? []) {
      const g = byWallet.get(a.wallet);
      if (g) g.entries.push(a);
      else byWallet.set(a.wallet, { wallet: a.wallet, entries: [a] });
    }
    return [...byWallet.values()];
  }, [actors]);

  const reportedCount = (actors ?? []).filter((a) => a.labelKind === 'reported' && a.displayName).length;
  const casesCovered = new Set((actors ?? []).map((a) => a.caseId)).size;

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pt-8 pb-10">
      <h1 className="text-xl font-semibold">Actors</h1>
      <p className="text-sm text-muted-foreground">
        Every wallet identified across all cases — the same wallet appearing in several cases is shown once, with every case it touches.
      </p>

      <div className="mt-5 flex flex-wrap items-center gap-x-8 gap-y-2 rounded-xl bg-sidebar px-4 py-3">
        <SummaryStat value={actors === null ? '—' : String(groups.length)} label={groups.length === 1 ? 'wallet' : 'wallets'} />
        <SummaryStat value={actors === null ? '—' : String(reportedCount)} label={reportedCount === 1 ? 'reported identity' : 'reported identities'} />
        <SummaryStat value={actors === null ? '—' : String(casesCovered)} label={casesCovered === 1 ? 'case covered' : 'cases covered'} />
      </div>

      {error && (
        <div className="mt-4 rounded-xl bg-red-500/10 px-4 py-3 text-sm text-red-300 ring-1 ring-red-500/30">
          Could not load actors: {error}
        </div>
      )}

      {actors === null && !error && (
        <div className="mt-4 space-y-3">
          {[0, 1, 2].map((i) => <Skeleton key={i} className="h-20 w-full rounded-xl" />)}
        </div>
      )}

      {actors !== null && groups.length === 0 && !error && (
        <div className="mt-4 rounded-xl bg-sidebar px-4 py-8 text-center">
          <p className="text-sm font-medium">No actors identified yet</p>
          <p className="mx-auto mt-1 max-w-md text-xs text-muted-foreground">
            Actors appear here once an investigation resolves the wallets behind a case. Run an investigation from the Overview input and its wallets will be indexed here.
          </p>
        </div>
      )}

      {groups.length > 0 && (
        <div className="mt-4 divide-y divide-border/60 overflow-hidden rounded-xl bg-sidebar">
          {groups.map((g) => {
            const reported = g.entries.find((e) => e.labelKind === 'reported' && e.displayName);
            return (
              <div key={g.wallet} className="flex items-start gap-3 px-4 py-3">
                <WalletAvatar address={g.wallet} className="mt-0.5 size-9 shrink-0 rounded-lg" />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="text-sm font-semibold">
                      {reported ? reported.displayName : walletCodename(g.wallet)}
                    </span>
                    <a
                      href={`https://solscan.io/account/${g.wallet}`}
                      target="_blank"
                      rel="noreferrer"
                      className="font-mono text-[11px] text-muted-foreground hover:text-foreground hover:underline"
                    >
                      {short(g.wallet)}
                    </a>
                    {reported && (
                      <span className="rounded-full bg-[#38bdf8]/12 px-2 py-0.5 text-[10px] font-semibold tracking-wide text-[#38bdf8] uppercase">
                        reported · {reported.confidence}
                      </span>
                    )}
                    {g.entries.length > 1 && (
                      <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">
                        {g.entries.length} cases
                      </span>
                    )}
                  </div>
                  <div className="mt-2 space-y-2">
                    {g.entries.map((e, i) => (
                      <div key={`${e.caseId}-${i}`}>
                        <Link
                          to={`/cases/${e.caseId}`}
                          className="inline-flex max-w-full items-center gap-1.5 truncate rounded-full bg-muted px-2.5 py-0.5 text-[11px] text-muted-foreground transition-colors hover:text-foreground"
                        >
                          <span className="shrink-0 font-semibold text-foreground">
                            {e.tokenSymbol ?? (e.subjectType === 'token' ? 'token' : e.subjectType)}
                          </span>
                          <span className="truncate">{e.caseHeadline ?? short(e.caseId)}</span>
                        </Link>
                        {(e.explanation ?? e.note) && (
                          <p className="mt-1 max-w-2xl text-xs leading-relaxed text-muted-foreground">
                            {e.explanation ?? e.note}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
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
