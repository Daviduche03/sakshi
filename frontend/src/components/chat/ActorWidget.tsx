import WalletAvatar from '@/components/WalletAvatar';
import { walletCodename } from '@/lib/walletName';
import { short } from '@/lib/api';
import type { ChatAction } from '@/lib/chat';

export interface ActorWidgetData {
  wallet: string;
  displayName: string | null;
  labelKind: string;
  confidence: string | null;
  explanation: string | null;
  sources: { title: string | null; url: string | null; tier: string | null }[];
}

export default function ActorWidget({ data }: { data: ActorWidgetData; onAction?: (a: ChatAction) => void }) {
  const isReported = data.labelKind === 'reported';
  const name = isReported && data.displayName ? data.displayName : walletCodename(data.wallet);
  const sources = data.sources ?? [];

  return (
    <div className="rounded-xl border border-border/60 bg-muted/40 p-3 text-sm">
      <div className="flex items-start gap-3">
        <WalletAvatar address={data.wallet} className="size-9 rounded-lg" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="min-w-0 truncate font-medium">{name}</span>
            {isReported && (
              <span className="shrink-0 rounded-full bg-[#38bdf8]/12 px-2 py-0.5 text-[10px] font-semibold tracking-wide text-[#38bdf8] uppercase">
                reported · {data.confidence ?? '—'}
              </span>
            )}
          </div>
          <a
            href={`https://solscan.io/account/${data.wallet}`}
            target="_blank"
            rel="noreferrer"
            className="mt-0.5 inline-block font-mono text-[11px] text-muted-foreground transition-colors hover:text-foreground"
          >
            {short(data.wallet)}
          </a>
          {data.explanation && (
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{data.explanation}</p>
          )}
        </div>
      </div>

      {sources.length > 0 && (
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {sources.map((s, i) => {
            const label = s.title?.trim() ? s.title : s.url ? short(s.url) : '—';
            const chipLabel = (
              <>
                {s.tier && <span className="opacity-70">{s.tier}</span>}
                <span className="max-w-44 truncate">{label}</span>
              </>
            );
            const chipClass =
              'inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground transition-colors hover:text-foreground';
            return s.url ? (
              <a
                key={`${s.url}-${i}`}
                href={s.url}
                target="_blank"
                rel="noreferrer"
                className={chipClass}
                title={s.url}
              >
                {chipLabel}
              </a>
            ) : (
              <span key={`source-${i}`} className={chipClass}>
                {chipLabel}
              </span>
            );
          })}
        </div>
      )}
    </div>
  );
}
