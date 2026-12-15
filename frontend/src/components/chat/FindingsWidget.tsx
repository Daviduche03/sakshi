import type { ChatAction } from '@/lib/chat';

export interface FindingsWidgetData {
  caseId: string;
  items: {
    code: string | null;
    kind: string | null;
    severity: string | null;
    confidence: string | null;
    message: string | null;
  }[];
}

function dotFor(severity: string | null) {
  if (severity === 'critical') return 'bg-red-400';
  if (severity === 'warning') return 'bg-amber-400';
  return 'bg-[#38bdf8]';
}

export default function FindingsWidget({
  data,
  onAction,
}: {
  data: FindingsWidgetData;
  onAction?: (a: ChatAction) => void;
}) {
  const items = data.items ?? [];

  return (
    <div className="rounded-xl border border-border/60 bg-muted/40 p-3 text-sm">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">Findings</span>
        <span className="text-[11px] text-muted-foreground tabular-nums">{items.length}</span>
      </div>

      {items.length === 0 ? (
        <p className="mt-2 text-muted-foreground">No findings recorded.</p>
      ) : (
        <div className="mt-1.5">
          {items.map((item, i) => (
            <div
              key={`${item.code ?? 'finding'}-${i}`}
              className="flex items-start gap-2 border-b border-border/40 py-1.5 last:border-b-0"
            >
              <span className={`mt-1.5 size-2 shrink-0 rounded-full ${dotFor(item.severity)}`} aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="min-w-0 truncate font-mono text-[10px] tracking-wide text-muted-foreground uppercase">
                    {item.code ?? '—'}
                  </span>
                  <span className="shrink-0 text-[11px] whitespace-nowrap text-muted-foreground tabular-nums">
                    {item.kind ?? '—'} · {item.confidence ?? '—'}
                  </span>
                </div>
                <p className="mt-0.5 line-clamp-2 leading-snug">{item.message ?? '—'}</p>
              </div>
            </div>
          ))}
        </div>
      )}

      {onAction && (
        <button
          type="button"
          onClick={() => onAction({ type: 'switchTab', tab: 'findings' })}
          className="mt-2.5 rounded-lg bg-muted px-2.5 py-1 text-xs font-medium transition-colors hover:text-foreground"
        >
          View findings →
        </button>
      )}
    </div>
  );
}
