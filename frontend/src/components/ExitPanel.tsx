import type { ExitData } from '../lib/api';
import { fmtUsd } from '../lib/api';

export default function ExitPanel({ exit, error }: { exit: ExitData | null; error: string | null }) {
  if (error) return <p className="muted">Exit exposure unavailable: {error}</p>;
  if (!exit) return <p className="muted">Exit exposure not computed.</p>;
  const e = exit.exposure;
  return (
    <div>
      <div className="exit-head">
        <span>Liquidity now: <strong>{fmtUsd(e.reserveUsd)}</strong></span>
        {exit.reserveDropPct !== null && exit.peakReserveUsd !== null && (
          <span className="muted">peak {fmtUsd(exit.peakReserveUsd)} · down {exit.reserveDropPct.toFixed(0)}% in our snapshots</span>
        )}
        <span className="muted">DEX {e.dex ?? '—'} · fee {e.feePct.toFixed(2)}%</span>
      </div>
      {!e.modeled ? (
        <p className="muted">Depth not modelled — {e.reason ?? 'non-constant-product pool'}. No exit value is guessed.</p>
      ) : (
        <>
          <table className="table">
            <thead><tr><th>If you sell</th><th>You could get (before slippage beyond curve)</th><th>Price impact</th></tr></thead>
            <tbody>
              {e.samples.map((s) => (
                <tr key={s.sizeUsd}>
                  <td>{fmtUsd(s.sizeUsd)}</td>
                  <td><strong>{fmtUsd(s.outUsd)}</strong></td>
                  <td className={s.priceImpactPct && s.priceImpactPct > 20 ? 'bad' : ''}>{s.priceImpactPct?.toFixed(1)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="curve">
            {e.curve.map((c) => (
              <div key={c.shareOfPoolPct} className="curve-row">
                <span>sell {c.shareOfPoolPct}% of pool</span>
                <div className="curve-bar"><div style={{ width: `${Math.min(100, c.shareOfPoolPct * 2)}%` }} /></div>
                <span>{fmtUsd(c.outUsd)}</span>
              </div>
            ))}
          </div>
          <p className="muted small">Constant-product estimate from current pool balances. Large sells move the price against you — impact column shows the haircut.</p>
        </>
      )}
    </div>
  );
}
