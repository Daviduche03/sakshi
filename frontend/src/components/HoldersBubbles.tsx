import { useMemo } from 'react';
import { short } from '@/lib/api';

export interface BubbleHolder {
  wallet: string;
  pctSupply: number | null;
  label?: string | null;
}

/**
 * Bubblemaps-style holder visualization: circle area ∝ % of supply,
 * color = funding cluster (shared funder), shelf-packed rows.
 * Deterministic layout (no physics), labels inside large bubbles.
 */
const PALETTE = ['#38bdf8', '#fbbf24', '#34d399', '#a78bfa', '#fb7185', '#22d3ee', '#f472b6', '#94a3b8'];

export default function HoldersBubbles({
  holders,
  fundedBy,
}: {
  holders: BubbleHolder[];
  /** wallet -> funder address (from graph nodes) */
  fundedBy: Map<string, string | null>;
}) {
  const { placed, legend, width, height } = useMemo(() => {
    const items = holders
      .filter((h) => h.pctSupply && h.pctSupply > 0 && (h.label ?? '').toLowerCase() !== 'lp')
      .sort((a, b) => (b.pctSupply ?? 0) - (a.pctSupply ?? 0))
      .slice(0, 24);

    // cluster totals drive color assignment (biggest cluster first)
    const totals = new Map<string, number>();
    for (const h of items) {
      const k = fundedBy.get(h.wallet) ?? `solo:${h.wallet}`;
      totals.set(k, (totals.get(k) ?? 0) + (h.pctSupply ?? 0));
    }
    const colorOf = new Map<string, string>();
    [...totals.entries()].sort((a, b) => b[1] - a[1]).forEach(([k], i) => {
      colorOf.set(k, PALETTE[i % PALETTE.length]);
    });

    const W = 760;
    const GAP = 6;
    let x = GAP;
    let y = GAP;
    let rowH = 0;
    const placed = items.map((h) => {
      const r = 7 + Math.sqrt(h.pctSupply ?? 0) * 6.5;
      if (x + r * 2 > W - GAP && x > GAP) {
        x = GAP;
        y += rowH + GAP;
        rowH = 0;
      }
      const cx = x + r;
      const cy = y + r;
      x += r * 2 + GAP;
      rowH = Math.max(rowH, r * 2);
      const key = fundedBy.get(h.wallet) ?? `solo:${h.wallet}`;
      return { ...h, cx, cy, r, color: colorOf.get(key) ?? '#94a3b8', cluster: key, bottom: y + rowH };
    });
    const height = placed.reduce((m, p) => Math.max(m, p.bottom), 0) + GAP;

    const legendMap = new Map<string, { color: string; wallets: number; pct: number; funder: string | null }>();
    for (const p of placed) {
      const cur = legendMap.get(p.cluster) ?? { color: p.color, wallets: 0, pct: 0, funder: p.cluster.startsWith('solo:') ? null : p.cluster };
      cur.wallets += 1;
      cur.pct += p.pctSupply ?? 0;
      legendMap.set(p.cluster, cur);
    }
    const legend = [...legendMap.values()].sort((a, b) => b.pct - a.pct);
    return { placed, legend, width: W, height };
  }, [holders, fundedBy]);

  if (!placed.length) {
    return <p className="text-sm text-muted-foreground">No holder distribution recorded for this case.</p>;
  }

  return (
    <div>
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full" role="img" aria-label="Holder distribution bubbles">
        {placed.map((p) => (
          <g key={p.wallet}>
            <circle cx={p.cx} cy={p.cy} r={p.r} fill={p.color} fillOpacity={0.88} stroke="#0a0a0a" strokeWidth={1}>
              <title>{`${p.wallet} — ${p.pctSupply?.toFixed(2)}% of supply${p.label ? ` (${p.label})` : ''}`}</title>
            </circle>
            {p.r >= 26 && (
              <text x={p.cx} y={p.cy + (p.r >= 40 ? -2 : 4)} textAnchor="middle" fontSize={p.r >= 40 ? 13 : 11} fontWeight={600} fill="#0a0a0a" pointerEvents="none">
                {p.pctSupply?.toFixed(1)}%
              </text>
            )}
            {p.r >= 40 && (
              <text x={p.cx} y={p.cy + 14} textAnchor="middle" fontSize={10} fill="#0a0a0a" pointerEvents="none">
                {short(p.wallet)}
              </text>
            )}
          </g>
        ))}
      </svg>
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5">
        {legend.map((l, i) => (
          <span key={i} className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <span className="inline-block size-2.5 rounded-full" style={{ background: l.color }} />
            {l.funder ? <>funder <span className="font-mono">{short(l.funder)}</span></> : 'unlinked / solo'}
            {' '}· {l.wallets} wallet{l.wallets === 1 ? '' : 's'} · {l.pct.toFixed(1)}%
          </span>
        ))}
      </div>
      <p className="mt-2 text-xs text-muted-foreground">Bubble size = share of supply. Color = shared first funder (cluster). LP pool rows excluded.</p>
    </div>
  );
}
