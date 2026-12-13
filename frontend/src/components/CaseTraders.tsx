import { useState } from 'react';
import type { GraphData } from '@/lib/api';
import { fmtUsd } from '@/lib/api';
import { walletCodename } from '@/lib/walletName';
import { Button } from '@/components/ui/button';
import WalletChip from './WalletChip';

type TraderRow = {
  wallet: string;
  realizedPnlUsd: number | null;
  totalBuyUsd: number | null;
  totalSellUsd: number | null;
  displayName?: string | null;
  explanation?: string | null;
};

const PREVIEW = 20;

/**
 * Traders tab: CoinGecko returns up to 50 of the biggest traders sorted by
 * realized PnL. A sentence under every row made the list unreadable; here
 * the numbers line up in a table and each wallet's plain-English note
 * lives in its hover card. Profit concentration is stated up top because
 * "the top 3 took most of the money" is the story, not any single row.
 */
export default function CaseTraders({
  traders,
  graph,
  labels,
}: {
  traders: TraderRow[];
  graph?: GraphData | null;
  labels?: Map<string, string>;
}) {
  const [showAll, setShowAll] = useState(false);
  const labelOf = (w: string) => labels?.get(w) ?? walletCodename(w);
  const fundedBy = new Map((graph?.nodes ?? []).map((n) => [n.address, n.fundedBy]));

  if (!traders.length) {
    return <p className="text-sm text-muted-foreground">No trader data recorded.</p>;
  }

  const sorted = [...traders].sort((a, b) => (b.realizedPnlUsd ?? -Infinity) - (a.realizedPnlUsd ?? -Infinity));
  const total = sorted.reduce((s, t) => s + (t.realizedPnlUsd ?? 0), 0);
  const top = sorted[0]?.realizedPnlUsd ?? 0;
  const top3 = sorted.slice(0, 3).reduce((s, t) => s + (t.realizedPnlUsd ?? 0), 0);
  const winners = sorted.filter((t) => (t.realizedPnlUsd ?? 0) > 0).length;
  const losers = sorted.filter((t) => (t.realizedPnlUsd ?? 0) < 0).length;
  const maxAbs = Math.max(0.0001, ...sorted.map((t) => Math.abs(t.realizedPnlUsd ?? 0)));
  const topShare = total > 0 ? (top / total) * 100 : null;
  const top3Share = total > 0 ? (top3 / total) * 100 : null;
  const rows = showAll ? sorted : sorted.slice(0, PREVIEW);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-x-8 gap-y-2 rounded-xl bg-sidebar px-4 py-3">
        <SummaryStat value={String(sorted.length)} label={sorted.length === 1 ? 'trader' : 'traders'} />
        <SummaryStat value={fmtUsd(total)} label="realized combined" />
        {topShare !== null && <SummaryStat value={`${topShare.toFixed(0)}%`} label="taken by top trader" />}
        {top3Share !== null && <SummaryStat value={`${top3Share.toFixed(0)}%`} label="taken by top 3" />}
        {losers > 0 && (
          <span className="text-[11px] text-muted-foreground">
            {winners} in profit · {losers} at a loss
          </span>
        )}
      </div>

      <div className="overflow-x-auto rounded-xl bg-sidebar">
        <div className="min-w-[760px]">
          <div className="grid grid-cols-[minmax(0,1fr)_170px_110px_110px_150px] items-center gap-3 border-b border-border/60 px-4 py-2 text-[10px] font-medium tracking-[0.08em] text-muted-foreground uppercase">
            <span>Trader</span>
            <span>Realized PnL</span>
            <span className="text-right">Bought</span>
            <span className="text-right">Sold</span>
            <span>Funded by</span>
          </div>
          {rows.map((t) => {
            const pnl = t.realizedPnlUsd;
            const funder = fundedBy.get(t.wallet) ?? null;
            return (
              <div
                key={t.wallet}
                className="grid grid-cols-[minmax(0,1fr)_170px_110px_110px_150px] items-center gap-3 border-b border-border/40 px-4 py-2 last:border-b-0"
              >
                <div className="min-w-0">
                  <WalletChip
                    address={t.wallet}
                    name={labels?.get(t.wallet) ?? t.displayName}
                    explanation={t.explanation}
                  />
                </div>
                <div className="flex items-center gap-2">
                  <div className="h-1.5 w-14 shrink-0 overflow-hidden rounded-full bg-muted">
                    {pnl !== null && pnl !== 0 && (
                      <div
                        className={`h-full rounded-full ${pnl > 0 ? 'bg-emerald-400' : 'bg-red-400'}`}
                        style={{ width: `${Math.max(4, Math.min(100, (Math.abs(pnl) / maxAbs) * 100))}%` }}
                      />
                    )}
                  </div>
                  <span
                    className={`text-sm font-medium tabular-nums ${
                      pnl == null ? 'text-muted-foreground' : pnl > 0 ? 'text-emerald-400' : pnl < 0 ? 'text-red-400' : ''
                    }`}
                  >
                    {pnl == null ? '—' : `${pnl > 0 ? '+' : pnl < 0 ? '−' : ''}${fmtUsd(Math.abs(pnl))}`}
                  </span>
                </div>
                <div className="text-right text-xs text-muted-foreground tabular-nums">{fmtUsd(t.totalBuyUsd)}</div>
                <div className="text-right text-xs text-muted-foreground tabular-nums">{fmtUsd(t.totalSellUsd)}</div>
                <div className="min-w-0 text-xs text-muted-foreground">
                  {funder ? (
                    <span className="truncate" title={funder}>{labelOf(funder)}</span>
                  ) : (
                    <span className="opacity-60">—</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {sorted.length > PREVIEW && (
        <div className="flex justify-center">
          <Button variant="ghost" size="sm" onClick={() => setShowAll((v) => !v)}>
            {showAll ? 'Show top 20' : `Show all ${sorted.length} traders`}
          </Button>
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
