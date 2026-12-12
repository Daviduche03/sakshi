import { WalletIcon } from 'lucide-react';

import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { short } from '@/lib/api';

/**
 * A wallet address as a hoverable pill: click opens Solscan, hover shows
 * who/what this wallet is (reported name or plain-English explanation),
 * its full address, context line, and links to other explorers.
 * Replaces bare truncated addresses everywhere in case views.
 */
export default function WalletChip({
  address,
  name,
  explanation,
  sub,
  className = '',
}: {
  address: string;
  name?: string | null;
  explanation?: string | null;
  sub?: string;
  className?: string;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <a
          href={`https://solscan.io/account/${address}`}
          target="_blank"
          rel="noreferrer"
          className={`inline-flex shrink-0 items-center gap-1 rounded-full bg-muted px-2 py-0.5 font-mono text-[11px] text-muted-foreground transition-colors hover:text-foreground ${className}`}
        >
          <WalletIcon className="size-3 opacity-70" />
          {name ?? short(address)}
        </a>
      </TooltipTrigger>
      <TooltipContent className="max-w-xs space-y-1.5">
        {name && <div className="text-sm font-medium">{name}</div>}
        <div className="break-all font-mono text-[11px] opacity-80">{address}</div>
        {explanation && <p className="text-xs leading-relaxed">{explanation}</p>}
        {sub && <p className="text-xs opacity-80">{sub}</p>}
        <div className="flex gap-3 pt-0.5 text-[11px]">
          <a href={`https://solscan.io/account/${address}`} target="_blank" rel="noreferrer" className="underline underline-offset-2">
            Solscan ↗
          </a>
          <a href={`https://solana.fm/address/${address}`} target="_blank" rel="noreferrer" className="underline underline-offset-2">
            SolanaFM ↗
          </a>
        </div>
      </TooltipContent>
    </Tooltip>
  );
}
