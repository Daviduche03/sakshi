import { useEffect, useState } from 'react';
import { ChevronLeftIcon } from 'lucide-react';
import { api } from '@/lib/api';
import { Link, navigate } from '@/lib/router';
import { Skeleton } from '@/components/ui/skeleton';
import WalletProfilePanel from './WalletProfilePanel';

/**
 * Actor page (`/actors/<wallet address>`): the wallet's own profile —
 * first funder, funded/sibling wallets, linked cases, balances and
 * recent activity. Opens (or refreshes) the wallet's actor case
 * server-side, then polls until the trace payload lands.
 */
export default function ActorDetailPage({ address }: { address: string }) {
  const [payload, setPayload] = useState<any | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const { caseId } = await api.openWalletCase(address);
        for (let i = 0; i < 40; i++) {
          const d: any = await api.caseDetail(caseId);
          if (!alive) return;
          if (d?.payload?.address) {
            setPayload(d.payload);
            return;
          }
          await new Promise((r) => setTimeout(r, 3000));
        }
        if (alive) setError('Tracing is taking longer than usual — reload in a moment.');
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => { alive = false; };
  }, [address]);

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pt-8 pb-10">
      <Link
        to="/actors"
        className="inline-flex items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <ChevronLeftIcon className="size-4" /> Actors
      </Link>

      {error && (
        <div className="mt-4 rounded-xl bg-red-500/10 px-4 py-3 text-sm text-red-300 ring-1 ring-red-500/30">
          Could not load this wallet: {error}
        </div>
      )}

      {!payload && !error && (
        <div className="mt-5 space-y-3">
          <p className="text-sm text-muted-foreground">Tracing wallet — funder, balances and links loading…</p>
          <Skeleton className="h-36 w-full rounded-xl" />
          <Skeleton className="h-24 w-full rounded-xl" />
          <Skeleton className="h-24 w-full rounded-xl" />
        </div>
      )}

      {payload && <WalletProfilePanel payload={payload} onOpenCase={(id) => navigate('/cases/' + id)} />}
    </div>
  );
}
