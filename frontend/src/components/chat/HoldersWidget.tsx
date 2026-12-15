import WalletAvatar from '@/components/WalletAvatar';
import { walletCodename } from '@/lib/walletName';
import { fmtUsd } from '@/lib/api';
import type { ChatAction } from '@/lib/chat';

export interface HoldersWidgetData {
  symbol: string | null;
  items: {
    wallet: string;
    pctSupply: number | null;
    valueUsd: number | null;
    displayName: string | null;
    explanation: string | null;
  }[];
}

export default function HoldersWidget({ data }: { data: HoldersWidgetData; onAction?: (a: ChatAction) => void }) {
  const items = data.items ?? [];
  const maxPct = items.reduce((m, it) => (it.pctSupply != null && it.pctSupply > m ? it.pctSupply : m), 0);

  return (
    <div className="rounded-xl border border-border/60 bg-muted/40 p-3 text-sm">
      <div className="text-[10px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
        {data.symbol ? `${data.symbol} top holders` : 'Top holders'}
      </div>

      {items.length === 0 ? (
        <p className="mt-2 text-muted-foreground">No holders recorded.</p>
      ) : (
        <div className="mt-1.5">
          {items.map((it) => {
            const name = it.displayName ?? walletCodename(it.wallet);
            const pctText = it.pctSupply != null ? `${it.pctSupply.toFixed(2)}%` : '—';
            const width =
              maxPct > 0 && it.pctSupply != null ? Math.max(0, Math.min(100, (it.pctSupply / maxPct) * 100)) : 0;
            return (
              <div key={it.wallet} className="flex items-start gap-2.5 border-b border-border/40 py-1.5 last:border-b-0">
                <WalletAvatar address={it.wallet} className="size-6" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="min-w-0 truncate font-medium" title={it.wallet}>
                      {name}
                    </span>
                    <span className="shrink-0 text-right tabular-nums">
                      <span className="font-medium">{pctText}</span>
                      <span className="ml-1.5 text-xs text-muted-foreground">{fmtUsd(it.valueUsd)}</span>
                    </span>
                  </div>
                  <div className="mt-1 h-1 overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full bg-[#38bdf8]" style={{ width: `${width}%` }} />
                  </div>
                  {it.explanation && (
                    <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-muted-foreground">{it.explanation}</p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
