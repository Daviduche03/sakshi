import { useMemo } from 'react';
import type { GraphData, GraphNode } from '@/lib/api';
import { fmtUsd, short } from '@/lib/api';
import { walletCodename } from '@/lib/walletName';
import WalletAvatar from './WalletAvatar';

/**
 * Funding tree for the Graph tab. The story is "who funded whom", so the
 * layout reads top-down: a shared funding source, then the wallets whose
 * first SOL came from it, joined by elbow connectors. Clusters that only
 * one wallet came from are not drawn as trees - they collapse into a
 * single "no common funder" summary, otherwise the tab becomes a wall of
 * unrelated cards (and the pool itself shows up as a fake whale).
 */
export default function CaseGraph({
  graph,
  labels,
}: {
  graph: GraphData;
  labels?: Map<string, string>;
}) {
  const model = useMemo(() => {
    const labelOf = (w: string) => labels?.get(w) ?? walletCodename(w);
    const nodeByAddr = new Map<string, GraphNode>(graph.nodes.map((n) => [n.address, n]));
    const wallets = graph.nodes.filter((n) => n.role !== 'funder');
    const edgesOf = (funder: string) => graph.edges.filter((e) => e.from === funder).map((e) => e.to);

    const shared = graph.clusters
      .filter((c) => c.wallets >= 2)
      .sort((a, b) => b.supplyPct - a.supplyPct || b.wallets - a.wallets)
      .map((c) => ({
        funder: c.funder,
        node: nodeByAddr.get(c.funder),
        wallets: edgesOf(c.funder)
          .map((w) => nodeByAddr.get(w))
          .filter((n): n is GraphNode => Boolean(n)),
        supplyPct: c.supplyPct,
        big: c.size,
      }));

    const linked = new Set(shared.flatMap((c) => c.wallets.map((w) => w.address)));
    const unlinked = wallets.filter((w) => !linked.has(w.address));
    const holdersLeft = unlinked.filter((w) => w.role.includes('holder')).length;
    const tradersLeft = unlinked.filter((w) => w.role.includes('trader')).length;
    const maxPct = Math.max(
      0.0001,
      ...wallets.map((w) => w.pctSupply ?? 0),
      ...shared.map((c) => c.supplyPct),
    );

    return { shared, unlinked, holdersLeft, tradersLeft, maxPct, labelOf };
  }, [graph, labels]);

  if (!graph.nodes.length) {
    return <p className="text-sm text-muted-foreground">No wallet connections recorded for this case.</p>;
  }

  const { shared, unlinked, holdersLeft, tradersLeft, maxPct, labelOf } = model;

  return (
    <div className="space-y-4">
      {/* Summary: how much of the graph is connected by funding */}
      <div className="flex flex-wrap items-center gap-x-8 gap-y-2 rounded-xl bg-sidebar px-4 py-3">
        <SummaryStat value={String(shared.length)} label={shared.length === 1 ? 'shared funding source' : 'shared funding sources'} />
        <SummaryStat value={String(shared.reduce((s, c) => s + c.wallets.length, 0))} label="wallets linked by funding" />
        <SummaryStat value={String(unlinked.length)} label="wallets with no common funder" />
      </div>

      {shared.length === 0 && (
        <div className="rounded-xl bg-sidebar px-4 py-4">
          <div className="text-sm font-semibold">No shared funding found</div>
          <p className="mt-1 max-w-3xl text-sm leading-relaxed text-muted-foreground">
            None of the {unlinked.length} wallets we traced got their first SOL from the same address. That is a clean
            funding picture, not proof the wallets are unrelated — a one-hop trace only sees the immediate source.
          </p>
        </div>
      )}

      {shared.map((c) => {
        const funderLabel = labelOf(c.funder);
        return (
          <section key={c.funder} className="overflow-hidden rounded-xl bg-sidebar">
            {/* Funder: the source at the top of the tree */}
            <header className="flex flex-wrap items-center gap-3 px-4 pt-4 pb-3">
              <WalletAvatar address={c.funder} className="size-10 shrink-0 rounded-xl" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="truncate text-sm font-semibold">{funderLabel}</span>
                  {c.big && (
                    <span className="rounded-full bg-[#38bdf8]/12 px-2 py-0.5 text-[10px] font-semibold tracking-wide text-[#38bdf8] uppercase">
                      shared funder
                    </span>
                  )}
                </div>
                <div className="mt-0.5 truncate font-mono text-[11px] text-muted-foreground">{short(c.funder)}</div>
              </div>
              <div className="text-right">
                <div className="text-sm font-semibold tabular-nums">
                  {c.wallets.length} wallet{c.wallets.length === 1 ? '' : 's'}
                </div>
                <div className="text-[11px] text-muted-foreground tabular-nums">
                  {c.supplyPct > 0 ? `${c.supplyPct.toFixed(1)}% of supply` : 'no held supply'}
                </div>
              </div>
            </header>

            <p className="px-4 pb-3 text-xs leading-relaxed text-muted-foreground">
              Each wallet below received its first SOL from this address — one source behind multiple wallets.
            </p>

            {/* Wallets hanging off the funder, joined by elbow connectors */}
            <div className="mx-4 mb-4 ml-9 border-l border-border/70">
              <div className="grid grid-cols-[minmax(0,1fr)_9rem_8rem] items-center gap-3 pt-1 pb-1 pl-6 text-[10px] font-medium tracking-[0.08em] text-muted-foreground uppercase">
                <span className="col-start-2 text-right">Share of supply</span>
                <span className="text-right">Realized PnL</span>
              </div>
              {c.wallets.map((w) => (
                <WalletRow key={w.address} node={w} label={labelOf(w.address)} maxPct={maxPct} />
              ))}
            </div>
          </section>
        );
      })}

      {unlinked.length > 0 && shared.length > 0 && (
        <div className="rounded-xl border border-dashed border-border/70 px-4 py-3">
          <div className="text-sm font-medium">No common funder</div>
          <p className="mt-1 max-w-3xl text-sm leading-relaxed text-muted-foreground">
            {unlinked.length} wallets
            {holdersLeft || tradersLeft
              ? ` (${holdersLeft} holder${holdersLeft === 1 ? '' : 's'}, ${tradersLeft} trader${tradersLeft === 1 ? '' : 's'})`
              : ''}{' '}
            don’t share their first SOL source with any other wallet we traced. That doesn’t prove they are unrelated —
            a one-hop trace only sees the immediate funder.
          </p>
        </div>
      )}

      <p className="text-[11px] text-muted-foreground">{graph.note}</p>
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

function roleLabel(role: string) {
  const parts = role.split('+').map((r) => r.replace(/_/g, ' '));
  return [...new Set(parts)].join(' · ');
}

function WalletRow({ node, label, maxPct }: { node: GraphNode; label: string; maxPct: number }) {
  const pct = node.pctSupply;
  const pnl = node.realizedPnlUsd;
  const barPct = pct != null ? Math.max(2, Math.min(100, (pct / maxPct) * 100)) : 0;
  return (
    <div className="relative grid grid-cols-[minmax(0,1fr)_9rem_8rem] items-center gap-3 py-2 pl-6">
      <span className="absolute top-1/2 left-0 h-px w-6 bg-border/70" aria-hidden="true" />
      <div className="flex min-w-0 items-center gap-2.5">
        <WalletAvatar address={node.address} className="size-8 shrink-0 rounded-lg" />
        <div className="min-w-0">
          <div className="truncate text-sm font-medium">{label}</div>
          <div className="truncate font-mono text-[11px] text-muted-foreground">
            {short(node.address)} · {roleLabel(node.role)}
          </div>
        </div>
      </div>
      <div className="flex items-center justify-end gap-2">
        {pct != null ? (
          <>
            <div className="h-1.5 w-16 overflow-hidden rounded-full bg-muted">
              <div className="h-full rounded-full bg-[#38bdf8]" style={{ width: `${barPct}%` }} />
            </div>
            <span className="w-14 text-right text-sm font-medium tabular-nums">{pct.toFixed(2)}%</span>
          </>
        ) : (
          <span className="text-sm text-muted-foreground">—</span>
        )}
      </div>
      <div
        className={`text-right text-sm font-medium tabular-nums ${
          pnl == null ? 'text-muted-foreground' : pnl > 0 ? 'text-emerald-400' : pnl < 0 ? 'text-red-400' : ''
        }`}
      >
        {pnl == null ? '—' : `${pnl > 0 ? '+' : pnl < 0 ? '−' : ''}${fmtUsd(Math.abs(pnl))}`}
      </div>
    </div>
  );
}
