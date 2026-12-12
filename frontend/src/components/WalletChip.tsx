import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { short } from '@/lib/api';
import { walletCodename } from '@/lib/walletName';
import WalletAvatar from './WalletAvatar';

/**
 * Wallet pill + dark tooltip card: avatar, readable codename (or the
 * reported name when sources provide one), plain-English explanation,
 * full address, and explorer links. Click opens Solscan.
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
  const label = name ?? walletCodename(address);
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <a
          href={`https://solscan.io/account/${address}`}
          target="_blank"
          rel="noreferrer"
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-full bg-muted py-0.5 pr-2.5 pl-1 text-xs font-medium text-foreground transition-colors hover:bg-accent ${className}`}
        >
          <WalletAvatar address={address} className="size-4 rounded-full" />
          {label}
        </a>
      </TooltipTrigger>
      <TooltipContent className="flex w-[280px] max-w-[300px] flex-col items-stretch space-y-2 border-0 bg-neutral-900 p-3 text-neutral-100 shadow-xl">
        <div className="flex flex-col gap-2">
          <WalletAvatar address={address} className="size-10 rounded-xl" />
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold">{label}</div>
            <div className="break-all font-mono text-[10px] opacity-60">{address}</div>
          </div>
        </div>
        {explanation && <p className="text-xs leading-relaxed opacity-90">{explanation}</p>}
        {sub && <p className="text-xs opacity-70">{sub}</p>}
        <div className="flex gap-3 pt-0.5 text-[11px] font-medium text-[#38bdf8]">
          <a href={`https://solscan.io/account/${address}`} target="_blank" rel="noreferrer" className="hover:underline">
            Solscan ↗
          </a>
          <a href={`https://solana.fm/address/${address}`} target="_blank" rel="noreferrer" className="hover:underline">
            SolanaFM ↗
          </a>
        </div>
      </TooltipContent>
    </Tooltip>
  );
}

export { short };
