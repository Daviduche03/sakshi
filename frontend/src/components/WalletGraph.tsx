import { useMemo } from 'react';
import { Background, Controls, ReactFlow, type Edge, type Node } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import type { GraphData } from '../lib/api';
import { short } from '../lib/api';

export default function WalletGraph({ graph }: { graph: GraphData }) {
  const { nodes, edges } = useMemo(() => {
    const funders = graph.nodes.filter((n) => n.role === 'funder');
    const wallets = graph.nodes.filter((n) => n.role !== 'funder');
    const clusterFunders = new Set(graph.clusters.filter((c) => c.size).map((c) => c.funder));
    const fIndex = new Map(funders.map((f, i) => [f.id, i]));
    const nodes: Node[] = [];
    funders.forEach((f, i) => {
      nodes.push({
        id: f.id, position: { x: 30, y: 30 + i * 86 },
        data: { label: `FUNDER\n${short(f.address)}` },
        className: clusterFunders.has(f.id) ? 'node-funder-cluster' : 'node-funder',
      });
    });
    wallets.forEach((w, i) => {
      const fi = w.fundedBy ? (fIndex.get(w.fundedBy) ?? 0) : 0;
      nodes.push({
        id: w.id, position: { x: 340, y: 30 + i * 74 },
        data: { label: `${short(w.address)}\n${w.role}${w.pctSupply ? ` · ${Number(w.pctSupply).toFixed(1)}%` : ''}` },
        className: w.fundedBy && clusterFunders.has(w.fundedBy) ? 'node-wallet-cluster' : 'node-wallet',
        style: { opacity: 0.55 + fi * 0 },
      });
    });
    const edges: Edge[] = graph.edges.map((e, i) => ({
      id: `e${i}`, source: e.from, target: e.to, animated: clusterFunders.has(e.from),
      label: e.fundedAt ? new Date(e.fundedAt).toLocaleDateString() : undefined,
    }));
    return { nodes, edges };
  }, [graph]);

  if (!graph.nodes.length) return <p className="muted">No wallet activity recorded for this case yet.</p>;
  return (
    <div>
      <div style={{ height: 400 }}>
        <ReactFlow nodes={nodes} edges={edges} fitView proOptions={{ hideAttribution: true }}>
          <Background />
          <Controls showInteractive={false} />
        </ReactFlow>
      </div>
      <p className="muted small">{graph.note}</p>
      {graph.clusters.length > 0 && (
        <ul className="cluster-list">
          {graph.clusters.map((c) => (
            <li key={c.funder}>
              Funder <code>{short(c.funder)}</code> funded <strong>{c.wallets} wallets</strong>
              {c.supplyPct ? <> · {c.supplyPct}% of supply together</> : null}
              {c.size ? <span className="chip chip-warn">cluster ≥3</span> : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
