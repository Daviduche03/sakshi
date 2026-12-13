import type { GraphData } from '@/lib/api';
import { fmtUsd, short } from '@/lib/api';
import { walletCodename } from '@/lib/walletName';
import WalletAvatar from './WalletAvatar';

type ActorRow = {
  wallet: string;
  displayName: string | null;
  labelKind: string;
  confidence: string;
  sources: { url: string; title: string | null; tier: string }[];
  note: string | null;
  explanation?: string | null;
};

type HolderRow = { wallet: string; pctSupply: number | null; valueUsd: number | null };
type TraderRow = { wallet: string; realizedPnlUsd: number | null; totalBuyUsd: number | null; totalSellUsd: number | null };

/**
 * Actors tab: the wallets that matter, grouped by what they did in the
 * case. A flat list of 11 sentences made it impossible to tell a funding
 * source from a holder; the groups carry the meaning, the rows carry the
 * evidence and one plain-English explanation each.
 */
export default function CaseActors({
  actors,
  holders,
  traders,
  graph,
  labels,
  sanitize,
}: {
  actors: ActorRow[];
  holders?: HolderRow[];
  traders?: TraderRow[];
  graph?: GraphData | null;
  labels?: Map<string, string>;
  sanitize?: (text?: string | null) => string;
}) {
  const labelOf = (w: string) => labels?.get(w) ?? walletCodename(w);
  const holderBy = new Map((holders ?? []).map((h) => [h.wallet, h]));
  const traderBy = new Map((traders ?? []).map((t) => [t.wallet, t]));
  const clusterBy = new Map((graph?.clusters ?? []).map((c) => [c.funder, c]));
  const clean = sanitize ?? ((t?: string | null) => t ?? '');

  const groups: { id: string; title: string; blurb: string; rows: ActorRow[] }[] = [
    {
      id: 'funders',
      title: 'Funding sources',
      blurb: 'Wallets that sent first SOL to several wallets in this case — a possible common owner. Shared funding is a lead, not proof.',
      rows: actors.filter((a) => clusterBy.has(a.wallet)),
    },
    {
      id: 'holders',
      title: 'Holders',
      blurb: 'The largest wallets holding supply right now, and how much of the token they control.',
      rows: actors.filter((a) => !clusterBy.has(a.wallet) && holderBy.has(a.wallet)),
    },
    {
      id: 'traders',
      title: 'Traders',
      blurb: 'The wallets with the biggest realized profit or loss from trading this token.',
      rows: actors.filter((a) => !clusterBy.has(a.wallet) && !holderBy.has(a.wallet) && traderBy.has(a.wallet)),
    },
    {
      id: 'other',
      title: 'Other wallets',
      blurb: 'Wallets linked to this case that do not fall into the groups above.',
      rows: actors.filter((a) => !clusterBy.has(a.wallet) && !holderBy.has(a.wallet) && !traderBy.has(a.wallet)),
    },
  ].filter((g) => g.rows.length > 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-x-8 gap-y-2 rounded-xl bg-sidebar px-4 py-3">
        <SummaryStat value={String(actors.length)} label={actors.length === 1 ? 'wallet' : 'wallets'} />
        {groups.map((g) => (
          <SummaryStat
            key={g.id}
            value={String(g.rows.length)}
            label={g.rows.length === 1 ? g.title.toLowerCase().replace(/s$/, '') : g.title.toLowerCase()}
          />
        ))}
      </div>
      <p className="max-w-3xl text-sm leading-relaxed text-muted-foreground">
        Codenames are generated from the wallet address — they are not real identities. Each note describes what the
        wallet did, not who owns it.
      </p>

      {groups.map((g) => (
        <section key={g.id}>
          <div className="flex items-baseline justify-between gap-4">
            <h3 className="text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
              {g.title} <span className="text-foreground">{g.rows.length}</span>
            </h3>
          </div>
          <p className="mt-0.5 max-w-3xl text-xs text-muted-foreground">{g.blurb}</p>
          <div className="mt-2 divide-y divide-border/60 overflow-hidden rounded-xl bg-sidebar">
            {g.rows.map((a) => {
              const cluster = clusterBy.get(a.wallet);
              const holder = holderBy.get(a.wallet);
              const trader = traderBy.get(a.wallet);
              const reported = a.labelKind === 'reported' && Boolean(a.displayName);
              return (
                <div key={a.wallet} className="flex items-start gap-3 px-4 py-3">
                  <WalletAvatar address={a.wallet} className="mt-0.5 size-9 shrink-0 rounded-lg" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="text-sm font-semibold">
                        {reported ? a.displayName : labelOf(a.wallet)}
                      </span>
                      <a
                        href={`https://solscan.io/account/${a.wallet}`}
                        target="_blank"
                        rel="noreferrer"
                        className="font-mono text-[11px] text-muted-foreground hover:text-foreground hover:underline"
                      >
                        {short(a.wallet)}
                      </a>
                      {reported && (
                        <span className="rounded-full bg-[#38bdf8]/12 px-2 py-0.5 text-[10px] font-semibold tracking-wide text-[#38bdf8] uppercase">
                          reported · {a.confidence}
                        </span>
                      )}
                    </div>
                    {(a.explanation ?? a.note) && (
                      <p className="mt-1 max-w-2xl text-xs leading-relaxed text-muted-foreground">
                        {clean(a.explanation ?? a.note)}
                      </p>
                    )}
                    {a.sources?.length > 0 && (
                      <div className="mt-1.5 flex flex-wrap gap-2">
                        {a.sources.map((s) => (
                          <a
                            key={s.url}
                            href={s.url}
                            target="_blank"
                            rel="noreferrer"
                            className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground transition-colors hover:text-foreground"
                          >
                            {s.tier}: {s.title ?? short(s.url)}
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="w-32 shrink-0 text-right">
                    {cluster ? (
                      <>
                        <div className="text-sm font-semibold tabular-nums">
                          {cluster.wallets} wallet{cluster.wallets === 1 ? '' : 's'}
                        </div>
                        <div className="text-[11px] text-muted-foreground tabular-nums">
                          {cluster.supplyPct > 0 ? `${cluster.supplyPct.toFixed(1)}% of supply` : 'no held supply'}
                        </div>
                      </>
                    ) : holder ? (
                      <>
                        <div className="text-sm font-semibold tabular-nums">
                          {holder.pctSupply != null ? `${holder.pctSupply.toFixed(2)}%` : '—'}
                        </div>
                        <div className="text-[11px] text-muted-foreground">{holder.valueUsd != null ? fmtUsd(holder.valueUsd) : 'of supply'}</div>
                      </>
                    ) : trader ? (
                      <>
                        <div
                          className={`text-sm font-semibold tabular-nums ${
                            trader.realizedPnlUsd == null
                              ? 'text-muted-foreground'
                              : trader.realizedPnlUsd > 0
                                ? 'text-emerald-400'
                                : trader.realizedPnlUsd < 0
                                  ? 'text-red-400'
                                  : ''
                          }`}
                        >
                          {trader.realizedPnlUsd == null
                            ? '—'
                            : `${trader.realizedPnlUsd > 0 ? '+' : trader.realizedPnlUsd < 0 ? '−' : ''}${fmtUsd(Math.abs(trader.realizedPnlUsd))}`}
                        </div>
                        <div className="text-[11px] text-muted-foreground">realized PnL</div>
                      </>
                    ) : (
                      <div className="text-sm text-muted-foreground">—</div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ))}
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
