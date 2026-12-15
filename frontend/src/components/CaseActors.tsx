import { useState } from 'react';
import type { GraphData } from '@/lib/api';
import type { ActorRow, HolderRow, TraderRow } from '@/lib/types';
import { api, fmtUsd, short } from '@/lib/api';
import { navigate } from '@/lib/router';
import WalletAvatar from './WalletAvatar';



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
  const labelOf = (w: string) => labels?.get(w) ?? short(w);
  const holderBy = new Map((holders ?? []).map((h) => [h.wallet, h]));
  const traderBy = new Map((traders ?? []).map((t) => [t.wallet, t]));
  const clusterBy = new Map((graph?.clusters ?? []).map((c) => [c.funder, c]));
  const actorBy = new Map(actors.map((a) => [a.wallet, a]));
  const fundedByMap = new Map((graph?.nodes ?? []).map((n) => [n.address, n.fundedBy]));
  const membersOf = (funder: string) => (graph?.edges ?? []).filter((e) => e.from === funder).map((e) => e.to);
  const clean = sanitize ?? ((t?: string | null) => t ?? '');
  const [opening, setOpening] = useState<string | null>(null);
  async function openActor(wallet: string) {
    if (opening) return;
    setOpening(wallet);
    try {
      const r = await api.openWalletCase(wallet);
      navigate(`/cases/${r.caseId}`);
    } catch {
      setOpening(null);
    }
  }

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
                      <button
                        type="button"
                        onClick={() => void openActor(a.wallet)}
                        disabled={opening === a.wallet}
                        title="Open wallet case"
                        className="text-sm font-semibold hover:underline disabled:opacity-50"
                      >
                        {reported ? a.displayName : labelOf(a.wallet)}
                      </button>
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
                      {!cluster && fundedByMap.get(a.wallet) && clusterBy.has(fundedByMap.get(a.wallet) as string) && (
                        <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">
                          shared funder
                        </span>
                      )}
                    </div>
                    {(a.explanation ?? a.note) && (
                      <p
                        className="mt-1 line-clamp-2 max-w-2xl text-xs leading-relaxed text-muted-foreground"
                        title={clean(a.explanation ?? a.note)}
                      >
                        {clean(a.explanation ?? a.note)}
                      </p>
                    )}
                    {cluster && membersOf(a.wallet).length > 0 && (
                      <div className="mt-2">
                        <div className="text-[10px] font-medium tracking-[0.08em] text-muted-foreground uppercase">
                          Wallets this address funded
                        </div>
                        <div className="mt-1 flex flex-wrap gap-1.5">
                          {membersOf(a.wallet).map((w) => {
                            const mh = holderBy.get(w);
                            return (
                              <span key={w} className="inline-flex items-center gap-1.5 rounded-full bg-muted py-0.5 pr-2.5 pl-1 text-[11px] font-medium" title={w}>
                                <WalletAvatar address={w} className="size-4 rounded-full" />
                                {labelOf(w)}
                                {mh?.pctSupply != null && <span className="tabular-nums text-muted-foreground">{mh.pctSupply.toFixed(1)}%</span>}
                              </span>
                            );
                          })}
                        </div>
                      </div>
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
