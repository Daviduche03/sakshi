import type { ExitData } from '../lib/api';
import { fmtUsd } from '../lib/api';

/**
 * Exit tab: what a sale would actually return. The pool is a shallow curve,
 * so the useful question is not "what is the price" but "what happens to my
 * $10,000 if I sell it". The sale ladder answers that in one row per size,
 * with the recovery percentage as the visual, and the liquidity card shows
 * how much depth is left compared with the pool's peak.
 */
export default function ExitPanel({ exit, error }: { exit: ExitData | null; error: string | null }) {
  if (error) return <p className="text-sm text-muted-foreground">Exit exposure unavailable: {error}</p>;
  if (!exit) return <p className="text-sm text-muted-foreground">Exit exposure not computed.</p>;
  const e = exit.exposure;
  if (!e.modeled) {
    return (
      <div className="rounded-xl bg-sidebar px-4 py-4">
        <div className="text-sm font-semibold">Exit depth not modelled</div>
        <p className="mt-1 max-w-3xl text-sm leading-relaxed text-muted-foreground">
          {e.reason ?? 'This pool is not constant-product.'} No exit value is guessed — an unknown is reported as
          unknown.
        </p>
      </div>
    );
  }

  const now = e.reserveUsd;
  const peak = exit.peakReserveUsd;
  const nowPct = now !== null && peak && peak > 0 ? Math.max(2, Math.min(100, (now / peak) * 100)) : null;
  const drop = exit.reserveDropPct;
  const largest = e.samples[e.samples.length - 1];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-x-8 gap-y-2 rounded-xl bg-sidebar px-4 py-3">
        <SummaryStat value={fmtUsd(now)} label="liquidity now" />
        <SummaryStat
          value={fmtUsd(peak)}
          label={drop !== null && drop > 0 ? `peak · ${drop.toFixed(0)}% drained` : 'peak liquidity'}
        />
        <SummaryStat value={`${e.feePct.toFixed(2)}%`} label="pool fee" />
        <span className="text-[11px] text-muted-foreground uppercase">{e.dex ?? 'pool'}</span>
      </div>

      <div className="rounded-xl bg-sidebar p-4">
        <div className="text-sm font-semibold">If a wallet sold right now</div>
        <p className="mt-0.5 max-w-3xl text-xs leading-relaxed text-muted-foreground">
          Bigger sales get worse prices because the pool is shallow: each sale pushes the price down as it fills.
          “You would get” is what lands in the wallet after that impact and the pool fee.
        </p>

        <div className="mt-3 overflow-x-auto">
          <div className="min-w-[560px]">
            <div className="grid grid-cols-[110px_120px_minmax(0,1fr)_110px] items-center gap-3 border-b border-border/60 pb-2 text-[10px] font-medium tracking-[0.08em] text-muted-foreground uppercase">
              <span>Sale size</span>
              <span>You would get</span>
              <span>Recovery</span>
              <span className="text-right">Price impact</span>
            </div>
            {e.samples.map((s) => {
              const ratio = s.outUsd !== null && s.sizeUsd ? Math.min(100, (s.outUsd / s.sizeUsd) * 100) : 0;
              const impact = s.priceImpactPct ?? 0;
              const barTone = impact > 40 ? 'bg-red-400' : impact > 15 ? 'bg-amber-400' : 'bg-emerald-400';
              const textTone = impact > 40 ? 'text-red-400' : impact > 15 ? 'text-amber-400' : 'text-emerald-400';
              return (
                <div
                  key={s.sizeUsd}
                  className="grid grid-cols-[110px_120px_minmax(0,1fr)_110px] items-center gap-3 border-b border-border/40 py-2.5 text-sm last:border-b-0"
                >
                  <span className="tabular-nums">{fmtUsd(s.sizeUsd)}</span>
                  <span className="font-medium tabular-nums">≈{fmtUsd(s.outUsd)}</span>
                  <div className="flex items-center gap-2">
                    <div className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-muted">
                      <div className={`h-full rounded-full ${barTone}`} style={{ width: `${Math.max(2, ratio)}%` }} />
                    </div>
                    <span className="w-12 shrink-0 text-right text-xs text-muted-foreground tabular-nums">
                      {ratio.toFixed(0)}%
                    </span>
                  </div>
                  <span className={`text-right text-xs font-medium tabular-nums ${textTone}`}>
                    −{impact.toFixed(1)}%
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {largest && (
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
            The largest sample: selling {fmtUsd(largest.sizeUsd)} returns about {fmtUsd(largest.outUsd)} — the pool
            keeps the difference as price impact.
          </p>
        )}
      </div>

      {now !== null && peak !== null && peak > 0 && (
        <div className="rounded-xl bg-sidebar px-4 py-3">
          <div className="flex items-baseline justify-between text-sm">
            <span className="font-semibold">Liquidity left</span>
            <span className="tabular-nums">
              <strong>{fmtUsd(now)}</strong>
              <span className="text-muted-foreground">
                {' '}
                of {fmtUsd(peak)} peak{drop !== null && drop > 0 ? ` (−${drop.toFixed(0)}%)` : ''}
              </span>
            </span>
          </div>
          <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full bg-primary" style={{ width: `${nowPct ?? 100}%` }} />
          </div>
          <p className="mt-1.5 text-[11px] text-muted-foreground">
            {drop !== null && drop > 0
              ? 'Liquidity has been pulled since this pool’s peak — the same sale now costs more price impact.'
              : 'No liquidity has been pulled since this pool’s peak, as far as the recorded snapshots show.'}
          </p>
        </div>
      )}

      <p className="text-[11px] text-muted-foreground">
        Estimate from current pool balances (constant-product model, fee {e.feePct.toFixed(2)}%). Liquidity changes
        fast — treat this as an approximation, not a quote.
      </p>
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
