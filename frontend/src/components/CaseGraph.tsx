import { useMemo } from 'react';
import type { GraphData } from '@/lib/api';
import { fmtUsd, short } from '@/lib/api';
import { walletCodename } from '@/lib/walletName';
import WalletAvatar from './WalletAvatar';

const PALETTE = ['#38bdf8', '#fbbf24', '#34d399', '#a78bfa', '#fb7185', '#22d3ee', '#f472b6', '#94a3b8'];
const COL_W = 228;
const GAP_X = 20;
const PAD = 16;
const HEADER_H = 64;
const WALLET_H = 76;
const GAP_Y = 12;

/**
 * Vertical fund-flow map: funder cards on top, their wallets hanging
 * below connected by curved edges, unlinked wallets in a final column.
 * Columns lay out left→right; the canvas scrolls horizontally on
 * narrow screens instead of squeezing.
 */
export default function CaseGraph({
  graph,
  labels,
}: {
  graph: GraphData;
  labels?: Map<string, string>;
}) {
  const { columns, totalW, totalH } = useMemo(() => {
    const labelOf = (w: string) => labels?.get(w) ?? walletCodename(w);
    const walletNodes = graph.nodes.filter((n) => n.role !== 'funder');
    const groups = new Map<string, typeof walletNodes>();
    for (const n of walletNodes) {
      const k = n.fundedBy ?? '__solo__';
      groups.set(k, [...(groups.get(k) ?? []), n]);
    }
    const cols = [...groups.entries()]
      .map(([key, wallets]) => ({
        key,
        funder: key === '__solo__' ? null : key,
        wallets,
        pct: wallets.reduce((s, w) => s + (w.pctSupply ?? 0), 0),
      }))
      .sort((a, b) => {
        if (a.funder === null) return 1;
        if (b.funder === null) return -1;
        return b.pct - a.pct || b.wallets.length - a.wallets.length;
      });

    const totalW = PAD * 2 + cols.length * COL_W + Math.max(0, cols.length - 1) * GAP_X;
    const colHeight = (c: (typeof cols)[number]) => HEADER_H + 18 + c.wallets.length * WALLET_H + Math.max(0, c.wallets.length - 1) * GAP_Y;
    const totalH = Math.max(220, Math.max(...cols.map(colHeight), 0) + PAD * 2);
    return { columns: cols, totalW, totalH, labelOf };
  }, [graph, labels]);

  if (!graph.nodes.length) {
    return <p className="text-sm text-muted-foreground">No wallet connections recorded for this case.</p>;
  }

  return (
    <div className="overflow-x-auto">
      <div className="relative" style={{ width: totalW, height: totalH, minWidth: totalW }}>
        <svg className="absolute inset-0" width={totalW} height={totalH} aria-hidden="true">
          {columns.map((col, ci) => {
            if (!col.funder) return null;
            const color = PALETTE[ci % PALETTE.length];
            const x1 = PAD + ci * (COL_W + GAP_X) + COL_W / 2;
            const y1 = PAD + HEADER_H;
            return col.wallets.map((w, wi) => {
              const x2 = PAD + ci * (COL_W + GAP_X) + COL_W / 2;
              const y2 = PAD + HEADER_H + 18 + wi * (WALLET_H + GAP_Y);
              return (
                <path
                  key={`${col.key}-${w.address}`}
                  d={`M ${x1} ${y1} C ${x1} ${y1 + 26}, ${x2} ${y2 - 26}, ${x2} ${y2}`}
                  fill="none"
                  stroke={color}
                  strokeOpacity={0.55}
                  strokeWidth={1.5}
                />
              );
            });
          })}
        </svg>

        {columns.map((col, ci) => {
          const x = PAD + ci * (COL_W + GAP_X);
          const color = PALETTE[ci % PALETTE.length];
          const metric = (n: (typeof col.wallets)[number]) =>
            n.pctSupply != null
              ? `${n.pctSupply.toFixed(1)}% of supply`
              : n.realizedPnlUsd != null
                ? `${n.realizedPnlUsd >= 0 ? '+' : '−'}${fmtUsd(Math.abs(n.realizedPnlUsd))} PnL`
                : n.role;
          return (
            <div key={col.key}>
              {/* Column header: funder or unlinked */}
              <div
                className="absolute flex items-center gap-2.5 rounded-xl bg-card px-3 py-2 ring-1 ring-border"
                style={{ left: x, top: PAD, width: COL_W, height: HEADER_H }}
              >
                {col.funder ? (
                  <>
                    <WalletAvatar address={col.funder} className="size-9 rounded-lg" />
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold">{labels?.get(col.funder) ?? walletCodename(col.funder)}</div>
                      <div className="truncate font-mono text-[11px] text-muted-foreground">
                        {short(col.funder)} · {col.wallets.length} wallet{col.wallets.length === 1 ? '' : 's'}
                        {col.pct ? ` · ${col.pct.toFixed(1)}%` : ''}
                      </div>
                    </div>
                    <span className="ml-auto inline-block size-2.5 shrink-0 rounded-full" style={{ background: color }} />
                  </>
                ) : (
                  <div className="min-w-0">
                    <div className="text-sm font-semibold">No funder found</div>
                    <div className="truncate text-[11px] text-muted-foreground">
                      {col.wallets.length} wallet{col.wallets.length === 1 ? '' : 's'} · funding unknown
                    </div>
                  </div>
                )}
              </div>

              {/* Wallets hanging below */}
              {col.wallets.map((w, wi) => (
                <div
                  key={w.address}
                  className="absolute flex items-center gap-2.5 rounded-xl bg-card px-3 py-2 ring-1 ring-border"
                  style={{
                    left: x,
                    top: PAD + HEADER_H + 18 + wi * (WALLET_H + GAP_Y),
                    width: COL_W,
                    height: WALLET_H,
                  }}
                >
                  <WalletAvatar address={w.address} className="size-9 shrink-0 rounded-lg" />
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium">{labels?.get(w.address) ?? walletCodename(w.address)}</div>
                    <div className="truncate font-mono text-[11px] text-muted-foreground">{short(w.address)}</div>
                    <div className="truncate text-xs" style={{ color }}>{metric(w)}</div>
                  </div>
                </div>
              ))}
            </div>
          );
        })}
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        {graph.note} Vertical columns: funder on top, the wallets it funded below. Scroll sideways if columns overflow.
      </p>
    </div>
  );
}
