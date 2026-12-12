import { useMemo } from 'react';
import { hierarchy, pack } from 'd3-hierarchy';
import { short } from '@/lib/api';

export interface BubbleHolder {
  wallet: string;
  pctSupply: number | null;
  label?: string | null;
}

const PALETTE = ['#38bdf8', '#fbbf24', '#34d399', '#a78bfa', '#fb7185', '#22d3ee', '#f472b6', '#94a3b8'];

interface WalletNode {
  name: string;
  value?: number;
  wallet?: string;
  pct?: number;
  children?: WalletNode[];
}

/**
 * Real circle-packed holder map (d3-hierarchy pack): cluster circles
 * enclose their wallets, wallet circle area ∝ % of supply, color by
 * shared-funder cluster. Hover shows wallet, share, and cluster.
 */
export default function HoldersBubbles({
  holders,
  fundedBy,
  explanations,
}: {
  holders: BubbleHolder[];
  fundedBy: Map<string, string | null>;
  explanations?: Map<string, string | undefined>;
}) {
  const { nodes, clusters, width, height } = useMemo(() => {
    const items = holders
      .filter((h) => h.pctSupply && h.pctSupply > 0 && (h.label ?? '').toLowerCase() !== 'lp')
      .sort((a, b) => (b.pctSupply ?? 0) - (a.pctSupply ?? 0))
      .slice(0, 30);

    const byCluster = new Map<string, BubbleHolder[]>();
    for (const h of items) {
      const k = fundedBy.get(h.wallet) ?? `solo:${h.wallet}`;
      byCluster.set(k, [...(byCluster.get(k) ?? []), h]);
    }
    const clusterKeys = [...byCluster.entries()]
      .sort((a, b) => b[1].reduce((s, h) => s + (h.pctSupply ?? 0), 0) - a[1].reduce((s, h) => s + (h.pctSupply ?? 0), 0))
      .map(([k]) => k);
    const colorOf = new Map(clusterKeys.map((k, i) => [k, PALETTE[i % PALETTE.length]]));

    const data: WalletNode = {
      name: 'root',
      children: clusterKeys.map((k) => ({
        name: k,
        children: (byCluster.get(k) ?? []).map((h) => ({
          name: h.wallet,
          value: h.pctSupply ?? 0,
          wallet: h.wallet,
          pct: h.pctSupply ?? 0,
        })),
      })),
    };

    const W = 760;
    const H = 420;
    const root = pack<WalletNode>()
      .size([W, H])
      .padding((d) => (d.depth === 1 ? 14 : 5))(hierarchy(data).sum((d) => d.value ?? 0).sort((a, b) => (b.value ?? 0) - (a.value ?? 0)));

    const nodes = (root.leaves() as any[]).map((n) => ({
      wallet: n.data.wallet as string,
      pct: n.data.pct as number,
      x: n.x, y: n.y, r: n.r,
      color: colorOf.get(n.parent?.data.name ?? '') ?? '#94a3b8',
      cluster: n.parent?.data.name as string,
    }));
    const clusters = clusterKeys.map((k) => ({
      key: k,
      color: colorOf.get(k) ?? '#94a3b8',
      funder: k.startsWith('solo:') ? null : k,
      wallets: (byCluster.get(k) ?? []).length,
      pct: (byCluster.get(k) ?? []).reduce((s, h) => s + (h.pctSupply ?? 0), 0),
    }));
    return { nodes, clusters, width: W, height: H };
  }, [holders, fundedBy]);

  if (!nodes.length) {
    return <p className="text-sm text-muted-foreground">No holder distribution recorded for this case.</p>;
  }

  return (
    <div>
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full" role="img" aria-label="Holder distribution bubble map">
        {nodes.map((n) => {
          const clusterName = n.cluster.startsWith('solo:') ? 'unlinked / solo' : `funder ${short(n.cluster)}`;
          return (
            <g key={n.wallet}>
              <circle
                cx={n.x}
                cy={n.y}
                r={n.r}
                fill={n.color}
                fillOpacity={0.88}
                stroke="#0a0a0a"
                strokeWidth={1}
              >
                <title>{`${explanations?.get(n.wallet) ? `${explanations.get(n.wallet)}\n` : ''}${n.wallet} — ${n.pct.toFixed(2)}% of supply · ${clusterName}`}</title>
              </circle>
              {n.r >= 24 && (
                <text x={n.x} y={n.y + (n.r >= 38 ? -2 : 4)} textAnchor="middle" fontSize={n.r >= 38 ? 12 : 10} fontWeight={600} fill="#0a0a0a" pointerEvents="none">
                  {n.pct.toFixed(1)}%
                </text>
              )}
              {n.r >= 38 && (
                <text x={n.x} y={n.y + 13} textAnchor="middle" fontSize={9.5} fill="#0a0a0a" pointerEvents="none">
                  {short(n.wallet)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5">
        {clusters.map((l) => (
          <span key={l.key} className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <span className="inline-block size-2.5 rounded-full" style={{ background: l.color }} />
            {l.funder ? <>funder <span className="font-mono">{short(l.funder)}</span></> : 'unlinked / solo'}
            {' '}· {l.wallets} wallet{l.wallets === 1 ? '' : 's'} · {l.pct.toFixed(1)}%
          </span>
        ))}
      </div>
      <p className="mt-2 text-xs text-muted-foreground">Bubble size = share of supply. Color = shared first funder (cluster). LP pool rows excluded. Hover a bubble for its wallet.</p>
    </div>
  );
}
