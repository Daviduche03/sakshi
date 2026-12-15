import type { ChatAction } from '@/lib/chat';

export interface PriceChangesWidgetData {
  symbol?: string | null;
  m5?: number | null;
  h1?: number | null;
  h6?: number | null;
  h24?: number | null;
}

function numOrNull(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

const WINDOWS = [
  { key: 'm5', label: '5M' },
  { key: 'h1', label: '1H' },
  { key: 'h6', label: '6H' },
  { key: 'h24', label: '24H' },
] as const;

export default function PriceChangesWidget({
  data,
}: {
  data: PriceChangesWidgetData;
  onAction?: (a: ChatAction) => void;
}) {
  const d = data ?? ({} as PriceChangesWidgetData);
  const symbol = d.symbol?.trim() ? d.symbol : 'Token';

  return (
    <div className="rounded-xl border border-border/60 bg-muted/40 p-3 text-sm">
      <div className="font-semibold">{symbol} changes</div>
      <div className="mt-2 grid grid-cols-4 gap-2">
        {WINDOWS.map(({ key, label }) => {
          const v = numOrNull(d[key]);
          return (
            <div key={key} className="min-w-0">
              <div className="text-[10px] font-medium tracking-[0.08em] text-muted-foreground uppercase">{label}</div>
              <div
                className={`mt-0.5 truncate text-sm font-semibold tabular-nums ${
                  v === null ? 'text-muted-foreground' : v >= 0 ? 'text-emerald-400' : 'text-red-400'
                }`}
              >
                {v === null ? '—' : `${v >= 0 ? '+' : ''}${v.toFixed(1)}%`}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
