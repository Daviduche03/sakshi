import type { GraphData } from '@/lib/api';
import { fmtUsd } from '@/lib/api';
import { walletCodename } from '@/lib/walletName';
import WalletChip from './WalletChip';

type HolderRow = {
  wallet: string;
  pctSupply: number | null;
  valueUsd: number | null;
  label: string | null;
  displayName?: string | null;
  explanation?: string | null;
};

const PALETTE = ['#38bdf8', '#fbbf24', '#34d399', '#a78bfa', '#fb7185', '#22d3ee', '#f472b6', '#94a3b8'];

/**
 * Holders tab: one compact ownership panel plus a table. The packed bubble
 * chart said "some circles" and the row list repeated the same numbers in
 * pills; here a single stacked bar shows the split of supply, and the table
 * carries name, funder, share and dollar value on one line each.
 * The liquidity-pool position is not a holder — CoinGecko labels it LP and
 * it is excluded here (as in the graph and the concentration signal).
 */
export default function CaseHoldersTab({
  holders,
  graph,
  labels,
}: {
  holders: HolderRow[];
  graph?: GraphData | null;
  labels?: Map<string, string>;
}) {
  const labelOf = (w: string) => labels?.get(w) ?? walletCodename(w);
  const pool = graph?.poolAddress;
  const fundedBy = new Map((graph?.nodes ?? []).map((n) => [n.address, n.fundedBy]));
  const all = holders.filter((h) => h.wallet !== pool && !/^LP$/i.test(h.label ?? ''));
  const excluded = holders.length - all.length;
  const top = all[0]?.pctSupply ?? 0;
  const top5 = all.slice(0, 5).reduce((s, h) => s + (h.pctSupply ?? 0), 0);
  const shown = all.reduce((s, h) => s + (h.pctSupply ?? 0), 0);
  const maxPct = Math.max(0.0001, ...all.map((h) => h.pctSupply ?? 0));

  if (!all.length) {
    return <p className="text-sm text-muted-foreground">No holder data recorded.</p>;
  }

  return (
    <div className="space-y-4">
      <div className="rounded-xl bg-sidebar px-4 py-3">
        <div className="flex flex-wrap items-center gap-x-8 gap-y-2">
          <SummaryStat value={String(all.length)} label={all.length === 1 ? 'holder shown' : 'holders shown'} />
          <SummaryStat value={`${top.toFixed(1)}%`} label="top holder" />
          <SummaryStat value={`${top5.toFixed(1)}%`} label="top 5 combined" />
          {excluded > 0 && <span className="text-[11px] text-muted-foreground">liquidity pool excluded</span>}
        </div>
        <div className="mt-3 flex h-2.5 overflow-hidden rounded-full bg-muted">
          {all.map((h, i) => (
            <div
              key={h.wallet}
              title={`${labelOf(h.wallet)} — ${(h.pctSupply ?? 0).toFixed(2)}% of supply`}
              style={{ width: `${Math.max(0, Math.min(100, h.pctSupply ?? 0))}%`, background: PALETTE[i % PALETTE.length] }}
            />
          ))}
        </div>
        <p className="mt-1.5 text-[11px] text-muted-foreground">
          Each colored segment is one wallet. Grey is the rest of supply — the pool{excluded ? '' : ' (where labeled)'} and
          every wallet outside this list{shown > 0 ? ` (${shown.toFixed(1)}% shown)` : ''}.
        </p>
      </div>

      <div className="overflow-x-auto rounded-xl bg-sidebar">
        <div className="min-w-[600px]">
          <div className="grid grid-cols-[minmax(0,1fr)_150px_170px_90px] items-center gap-3 border-b border-border/60 px-4 py-2 text-[10px] font-medium tracking-[0.08em] text-muted-foreground uppercase">
            <span>Holder</span>
            <span>Funded by</span>
            <span>Share of supply</span>
            <span className="text-right">Value</span>
          </div>
          {all.map((h) => {
            const funder = fundedBy.get(h.wallet) ?? null;
            return (
              <div
                key={h.wallet}
                className="grid grid-cols-[minmax(0,1fr)_150px_170px_90px] items-center gap-3 border-b border-border/40 px-4 py-2 last:border-b-0"
              >
                <div className="min-w-0">
                  <WalletChip
                    address={h.wallet}
                    name={labels?.get(h.wallet) ?? h.displayName}
                    explanation={h.explanation}
                  />
                </div>
                <div className="min-w-0 text-xs text-muted-foreground">
                  {funder ? (
                    <span className="truncate" title={funder}>{labelOf(funder)}</span>
                  ) : (
                    <span className="opacity-60">—</span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <div className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-[#38bdf8]"
                      style={{ width: `${Math.max(2, Math.min(100, ((h.pctSupply ?? 0) / maxPct) * 100))}%` }}
                    />
                  </div>
                  <span className="w-14 shrink-0 text-right text-sm font-medium tabular-nums">
                    {(h.pctSupply ?? 0).toFixed(2)}%
                  </span>
                </div>
                <div className="text-right text-sm text-muted-foreground tabular-nums">{fmtUsd(h.valueUsd)}</div>
              </div>
            );
          })}
        </div>
      </div>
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
