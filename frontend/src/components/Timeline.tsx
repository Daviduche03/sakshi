import type { Candle } from '../lib/api';

export default function Timeline({
  candles, poolCreatedAt,
}: { candles: Candle[]; poolCreatedAt: string | null }) {
  if (!candles?.length) {
    return <p className="muted">No price candles available for this pool yet.</p>;
  }
  const W = 820, H = 260, PAD = 36, VOL_H = 46;
  const closes = candles.map((c) => c.close);
  const min = Math.min(...closes), max = Math.max(...closes);
  const t0 = candles[0].timestamp, t1 = candles[candles.length - 1].timestamp;
  const span = Math.max(1, t1 - t0);
  const priceSpan = Math.max(max - min, max * 0.001, 1e-12);
  const x = (ts: number) => PAD + ((ts - t0) / span) * (W - PAD * 2);
  const y = (v: number) => 12 + (1 - (v - min) / priceSpan) * (H - VOL_H - 40);
  const maxVol = Math.max(...candles.map((c) => c.volume), 1);
  const line = candles.map((c, i) => `${i === 0 ? 'M' : 'L'}${x(c.timestamp).toFixed(1)},${y(c.close).toFixed(1)}`).join(' ');
  const createdTs = poolCreatedAt ? Math.floor(+new Date(poolCreatedAt) / 1000) : null;
  const inRange = createdTs !== null && createdTs >= t0 && createdTs <= t1;
  const peak = candles.reduce((a, b) => (b.high > a.high ? b : a), candles[0]);

  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img" aria-label="Price timeline">
        {inRange && (
          <>
            <rect x={x(createdTs!)} y={8} width={Math.max(3, x(createdTs! + 10) - x(createdTs!))} height={H - VOL_H - 24} fill="rgba(251,191,36,.25)" />
            <text x={x(createdTs!) + 4} y={20} className="chart-label warn">first-buyer window (10s)</text>
          </>
        )}
        <path d={line} fill="none" stroke="#38bdf8" strokeWidth="2" />
        {candles.map((c, i) => (
          <rect key={i} x={x(c.timestamp) - 1} y={H - VOL_H - (c.volume / maxVol) * VOL_H + 10}
            width={2} height={(c.volume / maxVol) * VOL_H} fill="rgba(56,189,248,.45)" />
        ))}
        <text x={PAD} y={H - 6} className="chart-label">{new Date(t0 * 1000).toLocaleString()}</text>
        <text x={W - PAD} y={H - 6} textAnchor="end" className="chart-label">{new Date(t1 * 1000).toLocaleString()}</text>
        <text x={PAD} y={16} className="chart-label">peak ${peak.high.toExponential(2)} · collapse to ${closes[closes.length - 1].toExponential(2)}</text>
        <line x1={PAD} y1={H - VOL_H + 10} x2={W - PAD} y2={H - VOL_H + 10} stroke="rgba(148,163,184,.25)" />
      </svg>
      <p className="muted small">Price (close) with volume bars. Shaded band marks the first 10 seconds after pool creation.</p>
    </div>
  );
}
