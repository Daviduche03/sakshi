import { short } from '@/lib/api';
import type { ChatAction } from '@/lib/chat';

export interface CaseWidgetData {
  caseId: string;
  symbol?: string | null;
  subjectId?: string | null;
  subjectType?: string | null;
  kind?: string | null;
  status?: string | null;
  score?: number | null;
  severityLabel?: string | null;
  headline?: string | null;
  summary?: string | null;
}

function numOrNull(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function scoreClass(score: number | null): string {
  if (score === null) return 'text-foreground';
  if (score >= 70) return 'text-red-400';
  if (score >= 40) return 'text-amber-400';
  return 'text-muted-foreground';
}

export default function CaseWidget({
  data,
  onAction,
}: {
  data: CaseWidgetData;
  onAction?: (a: ChatAction) => void;
}) {
  const d = data ?? ({} as CaseWidgetData);

  const title = d.symbol?.trim()
    ? d.symbol
    : d.subjectId
      ? short(d.subjectId)
      : d.subjectType?.trim()
        ? d.subjectType
        : 'Case';

  const kindLabel = d.kind?.trim() ? d.kind.replaceAll('_', ' ') : null;
  const statusLabel = d.status?.trim() ? d.status.replaceAll('_', ' ') : null;

  const score = numOrNull(d.score);
  const severity = d.severityLabel?.trim() ? d.severityLabel : null;
  const isRug = d.kind?.trim().toLowerCase() === 'rug';
  const bigValue = isRug
    ? score !== null
      ? String(score)
      : severity
    : severity;
  const bigClass = isRug && score !== null ? scoreClass(score) : 'text-foreground';

  return (
    <div className="rounded-xl border border-border/60 bg-muted/40 p-3 text-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="truncate font-semibold">{title}</div>
          {(kindLabel || statusLabel) && (
            <div className="mt-0.5 flex flex-wrap gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground">
              {kindLabel && <span className="uppercase tracking-wide">{kindLabel}</span>}
              {statusLabel && <span className="uppercase tracking-wide">{statusLabel}</span>}
            </div>
          )}
        </div>
        {bigValue && (
          <div className={`shrink-0 text-right text-lg font-semibold tabular-nums ${bigClass}`}>
            {bigValue}
          </div>
        )}
      </div>

      {d.headline?.trim() && <p className="mt-2 leading-snug font-medium">{d.headline}</p>}
      {d.summary?.trim() && (
        <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-muted-foreground">{d.summary}</p>
      )}

      {onAction && d.caseId && (
        <button
          type="button"
          onClick={() => onAction({ type: 'openCase', caseId: d.caseId })}
          className="mt-2 text-xs font-medium text-[#38bdf8] hover:underline"
        >
          Open case →
        </button>
      )}
    </div>
  );
}
