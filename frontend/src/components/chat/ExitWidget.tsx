import { fmtUsd } from '@/lib/api';
import type { ChatAction } from '@/lib/chat';

export interface ExitWidgetData {
  symbol: string | null;
  modeled: boolean;
  reason: string | null;
  reserveUsd: number | null;
  peakReserveUsd: number | null;
  samples: { sizeUsd: number; outUsd: number | null; priceImpactPct: number | null }[];
}

export default function ExitWidget({ data }: { data: ExitWidgetData; onAction?: (a: ChatAction) => void }) {
  if (!data.modeled) {
    return (
      <div className="rounded-xl border border-border/60 bg-muted/40 p-3 text-sm">
        <div className="text-[10px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">Exit depth</div>
        <p className="mt-1.5 leading-relaxed text-muted-foreground">{data.reason?.trim() ? data.reason : '—'}</p>
      </div>
    );
  }

  const samples = data.samples ?? [];
  const showPeak = data.peakReserveUsd != null && data.peakReserveUsd !== data.reserveUsd;

  return (
    <div className="rounded-xl border border-border/60 bg-muted/40 p-3 text-sm">
      <div className="text-[10px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">Selling now</div>

      <div className="mt-1.5">
        {samples.map((s) => {
          const impact = s.priceImpactPct;
          const ratio =
            s.outUsd != null && s.sizeUsd ? Math.max(0, Math.min(100, (s.outUsd / s.sizeUsd) * 100)) : 0;
          const tone =
            impact == null
              ? 'text-muted-foreground'
              : impact > 40
                ? 'text-red-400'
                : impact > 15
                  ? 'text-amber-400'
                  : 'text-emerald-400';
          const barTone =
            impact == null
              ? 'bg-muted-foreground/40'
              : impact > 40
                ? 'bg-red-400'
                : impact > 15
                  ? 'bg-amber-400'
                  : 'bg-emerald-400';
          const impactText = impact != null ? `−${impact.toFixed(1)}%` : '—';
          return (
            <div key={s.sizeUsd} className="border-b border-border/40 py-1.5 last:border-b-0">
              <div className="flex items-baseline justify-between gap-2">
                <span className="tabular-nums">
                  {fmtUsd(s.sizeUsd)} → ≈{fmtUsd(s.outUsd)}
                </span>
                <span className={`shrink-0 text-xs font-medium tabular-nums ${tone}`}>{impactText}</span>
              </div>
              <div className="mt-1 h-1 overflow-hidden rounded-full bg-muted">
                <div className={`h-full rounded-full ${barTone}`} style={{ width: `${ratio}%` }} />
              </div>
            </div>
          );
        })}
      </div>

      <p className="mt-2 text-[11px] text-muted-foreground tabular-nums">
        Liquidity {fmtUsd(data.reserveUsd)}
        {showPeak ? ` of ${fmtUsd(data.peakReserveUsd)} peak` : ''}
      </p>
    </div>
  );
}
