import type { ExitData } from '../lib/api';
import { fmtUsd } from '../lib/api';

/**
 * Exit exposure, plainly: what a sale could still return, how much the
 * price moves against you, and how much liquidity is left vs its peak.
 */
export default function ExitPanel({ exit, error }: { exit: ExitData | null; error: string | null }) {
  if (error) return <p className="text-sm text-muted-foreground">Exit exposure unavailable: {error}</p>;
  if (!exit) return <p className="text-sm text-muted-foreground">Exit exposure not computed.</p>;
  const e = exit.exposure;
  if (!e.modeled) {
    return (
      <p className="text-sm text-muted-foreground">
        Depth not modelled — {e.reason ?? 'non-constant-product pool'}. No exit value is guessed.
      </p>
    );
  }
  const first = e.samples[0];
  const now = e.reserveUsd;
  const peak = exit.peakReserveUsd;
  const nowPct = now !== null && peak && peak > 0 ? Math.max(2, Math.min(100, (now / peak) * 100)) : null;

  return (
    <div className="flex max-w-2xl flex-col gap-5">
      {first && (
        <div>
          <div className="text-2xl font-semibold">
            Selling {fmtUsd(first.sizeUsd)} could still get you ≈{fmtUsd(first.outUsd)}
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            That sale alone moves the price {first.priceImpactPct?.toFixed(1)}% against you — bigger sales keep less and less.
          </p>
        </div>
      )}

      {now !== null && peak !== null && peak > 0 && (
        <div>
          <div className="flex items-baseline justify-between text-sm">
            <span className="text-muted-foreground">Liquidity left</span>
            <span>
              <strong>{fmtUsd(now)}</strong>
              <span className="text-muted-foreground"> of {fmtUsd(peak)} peak{exit.reserveDropPct !== null ? ` (−${exit.reserveDropPct.toFixed(0)}%)` : ''}</span>
            </span>
          </div>
          <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${nowPct ?? 100}%` }} />
          </div>
        </div>
      )}

      <div className="flex flex-col gap-2.5">
        {e.samples.map((s) => {
          const ratio = s.outUsd !== null && s.sizeUsd ? Math.min(100, (s.outUsd / s.sizeUsd) * 100) : 0;
          const impact = s.priceImpactPct ?? 0;
          const barColor = impact > 40 ? 'bg-red-400' : impact > 15 ? 'bg-amber-400' : 'bg-emerald-400';
          return (
            <div key={s.sizeUsd} className="flex items-center gap-3 text-sm">
              <span className="w-20 shrink-0 text-muted-foreground">{fmtUsd(s.sizeUsd)} sale</span>
              <div className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-muted">
                <div className={`h-full rounded-full ${barColor}`} style={{ width: `${ratio}%` }} />
              </div>
              <span className="w-44 shrink-0 text-right">
                ≈{fmtUsd(s.outUsd)}{' '}
                <span className={impact > 30 ? 'text-red-400' : 'text-muted-foreground'}>
                  · −{impact.toFixed(1)}% impact
                </span>
              </span>
            </div>
          );
        })}
      </div>

      <p className="text-xs text-muted-foreground">
        Estimate from current pool balances ({e.dex ?? 'pool'} · fee {e.feePct.toFixed(2)}%), constant-product model.
        Liquidity changes fast — treat as an approximation, not a quote.
      </p>
    </div>
  );
}
