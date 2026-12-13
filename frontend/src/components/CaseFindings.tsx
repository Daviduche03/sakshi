import type { ReactNode } from 'react';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { short } from '@/lib/api';

type Evidence = { id: string; type: string; ref: string; url: string | null };
type Finding = {
  id: string;
  code: string;
  kind: string;
  severity: string;
  confidence: string;
  message: string;
  inference: string | null;
  createdAt: string;
  evidence: Evidence[];
};
type Actor = { wallet: string; explanation?: string | null };

const TITLES: Record<string, string> = {
  SHARED_FUNDER: 'Shared funder',
  EARLY_BUNDLE: 'Early bundle of buys',
  FRESH_FUNDED: 'Freshly funded wallets',
  COORDINATED_EXIT: 'Coordinated exit',
  LIQUIDITY_DRAIN: 'Liquidity drain',
  CONCENTRATION: 'Holder concentration',
  PNL_SKEW: 'Profit and loss skew',
  PROFIT_CONCENTRATION: 'Profit concentration',
  SINGLE_WHALE_EXIT: 'Single whale exit',
  SLOW_DRIP_EXIT: 'Slow drip exit',
  FANOUT_FUNDER: 'Fan-out funder',
  WASH_PATTERN: 'Wash trading pattern',
};

const SEVERITY_RANK: Record<string, number> = { critical: 0, warning: 1, info: 2 };

/**
 * Findings tab: one card per signal instead of one row per database row.
 * Every signal is stored twice (what was observed, what it suggests); the
 * card pairs those, adds the plain-English explanation and the evidence,
 * and drops the duplicate rows repeated investigation runs leave behind.
 */
export default function CaseFindings({
  findings,
  explanations,
  actors,
  sanitize,
  investigating,
}: {
  findings: Finding[];
  explanations?: any;
  actors: Actor[];
  sanitize: (text?: string | null) => string;
  investigating?: boolean;
}) {
  const actorBy = new Map(actors.map((a) => [a.wallet, a]));

  const groups = new Map<string, { code: string; observed?: Finding; inferred?: Finding }>();
  for (const f of findings) {
    const g = groups.get(f.code) ?? { code: f.code };
    const newer = (a: Finding | undefined, b: Finding) =>
      !a || new Date(b.createdAt).getTime() >= new Date(a.createdAt).getTime();
    if (f.kind === 'inferred') {
      if (newer(g.inferred, f)) g.inferred = f;
    } else if (newer(g.observed, f)) {
      g.observed = f;
    }
    groups.set(f.code, g);
  }
  const cards = [...groups.values()].sort((a, b) => {
    const sa = SEVERITY_RANK[a.observed?.severity ?? a.inferred?.severity ?? 'info'] ?? 3;
    const sb = SEVERITY_RANK[b.observed?.severity ?? b.inferred?.severity ?? 'info'] ?? 3;
    return sa - sb || (b.observed?.evidence.length ?? 0) - (a.observed?.evidence.length ?? 0);
  });

  if (investigating && !findings.length) {
    return (
      <div className="flex flex-col gap-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-24 animate-pulse rounded-xl bg-sidebar" />
        ))}
      </div>
    );
  }

  if (!cards.length) {
    return (
      <div className="rounded-xl bg-sidebar px-4 py-4">
        <div className="text-sm font-semibold">No findings recorded</div>
        <p className="mt-1 max-w-3xl text-sm leading-relaxed text-muted-foreground">
          None of the deterministic signals crossed its reporting threshold for this case. That is a result, not a
          missing page: the token was checked for funding links, holder concentration, early buying, wash trading and
          exit patterns, and nothing fired.
        </p>
      </div>
    );
  }

  const critical = cards.filter((c) => (c.observed?.severity ?? c.inferred?.severity) === 'critical').length;
  const evidenceCount = cards.reduce((s, c) => s + (c.observed?.evidence.length ?? c.inferred?.evidence.length ?? 0), 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-x-8 gap-y-2 rounded-xl bg-sidebar px-4 py-3">
        <SummaryStat value={String(cards.length)} label={cards.length === 1 ? 'signal' : 'signals'} />
        <SummaryStat value={String(critical)} label="critical" />
        <SummaryStat value={String(evidenceCount)} label={evidenceCount === 1 ? 'evidence row' : 'evidence rows'} />
      </div>

      {cards.map(({ code, observed, inferred }) => {
        const main = observed ?? inferred!;
        const severity = observed?.severity ?? inferred?.severity ?? 'info';
        const confidence = observed?.confidence ?? inferred?.confidence;
        const evidence = observed?.evidence ?? inferred?.evidence ?? [];
        const ai = explanations?.findings?.find((x: any) => x.code === code)?.explanation as string | undefined;
        return (
          <article key={code} className="rounded-xl bg-sidebar p-4">
            <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
              <div className="flex min-w-0 items-center gap-2">
                <span className={`size-2 shrink-0 rounded-full ${dotFor(severity)}`} aria-hidden="true" />
                <h3 className="text-sm font-semibold">{TITLES[code] ?? humanize(code)}</h3>
                <span className="font-mono text-[10px] tracking-wide text-muted-foreground uppercase">{code}</span>
              </div>
              <div className="flex items-center gap-2">
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold tracking-wide uppercase ${chipFor(severity)}`}>
                  {severity}
                </span>
                <span className="text-[11px] text-muted-foreground">{confidence} confidence</span>
              </div>
            </header>

            <div className="mt-3">
              <Label>What we saw</Label>
              <p className="mt-0.5 max-w-3xl text-sm leading-relaxed">{sanitize(main.message)}</p>
            </div>

            {inferred && (
              <div className="mt-2">
                <Label>What it suggests</Label>
                <p className="mt-0.5 max-w-3xl text-sm leading-relaxed text-muted-foreground">
                  {sanitize(inferred.message)}
                </p>
              </div>
            )}

            {ai && (
              <div className="mt-2 rounded-lg bg-background/40 px-3 py-2">
                <Label>In plain words</Label>
                <p className="mt-0.5 max-w-3xl text-xs leading-relaxed text-foreground/80">{sanitize(ai)}</p>
              </div>
            )}

            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-[10px] font-medium tracking-[0.08em] text-muted-foreground uppercase">
                Evidence {evidence.length}
              </span>
              {evidence.slice(0, 8).map((e) => (
                <Tooltip key={e.id}>
                  <TooltipTrigger asChild>
                    <a
                      href={e.url ?? undefined}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 font-mono text-[11px] text-muted-foreground transition-colors hover:text-foreground"
                    >
                      <span className="opacity-70">{e.type}</span>
                      {short(e.ref)}
                    </a>
                  </TooltipTrigger>
                  <TooltipContent className="flex w-[280px] max-w-xs flex-col items-stretch gap-1.5">
                    <div className="break-all font-mono text-[11px] opacity-80">{e.ref}</div>
                    {actorBy.get(e.ref)?.explanation && (
                      <p className="text-xs leading-relaxed">{sanitize(actorBy.get(e.ref)?.explanation)}</p>
                    )}
                    <div className="text-[11px] opacity-70">evidence type: {e.type}</div>
                  </TooltipContent>
                </Tooltip>
              ))}
              {evidence.length > 8 && (
                <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
                  +{evidence.length - 8} more
                </span>
              )}
            </div>
          </article>
        );
      })}
    </div>
  );
}

function Label({ children }: { children: ReactNode }) {
  return <div className="text-[10px] font-medium tracking-[0.08em] text-muted-foreground uppercase">{children}</div>;
}

function SummaryStat({ value, label }: { value: string; label: string }) {
  return (
    <div className="flex items-baseline gap-2">
      <span className="text-lg font-semibold tabular-nums">{value}</span>
      <span className="text-xs text-muted-foreground">{label}</span>
    </div>
  );
}

function humanize(code: string) {
  const words = code.toLowerCase().replace(/_/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function dotFor(severity: string) {
  if (severity === 'critical') return 'bg-red-400';
  if (severity === 'warning') return 'bg-amber-400';
  return 'bg-[#38bdf8]';
}

function chipFor(severity: string) {
  if (severity === 'critical') return 'bg-red-400/10 text-red-400';
  if (severity === 'warning') return 'bg-amber-400/10 text-amber-400';
  return 'bg-[#38bdf8]/12 text-[#38bdf8]';
}
