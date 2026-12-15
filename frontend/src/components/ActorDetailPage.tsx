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
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    let alive = true;
    const startedAt = Date.now();
    (async () => {
      let caseId: string;
      try {
        const opened = await api.openWalletCase(address);
        caseId = opened.caseId;
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : String(e));
        return;
      }
      // Poll until the trace payload lands. A fresh wallet trace on public
      // RPC can take minutes (funding pagination + enrichment), so never
      // give up — transient fetch errors retry instead of aborting.
      while (alive) {
        try {
          const d: any = await api.caseDetail(caseId);
          if (!alive) return;
          if (d?.payload?.address) {
            setPayload(d.payload);
            return;
          }
        } catch {
          // transient — keep polling
        }
        if (Date.now() - startedAt > 20_000) setSlow(true);
        await new Promise((r) => setTimeout(r, 3000));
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
          <p className="text-sm text-muted-foreground">
            {slow
              ? 'Still tracing — the first-funder lookup is slow on public RPC and finishes on its own. This page updates by itself.'
              : 'Tracing wallet — funder, balances and links loading…'}
          </p>
          <Skeleton className="h-36 w-full rounded-xl" />
          <Skeleton className="h-24 w-full rounded-xl" />
          <Skeleton className="h-24 w-full rounded-xl" />
        </div>
      )}

      {payload && <WalletProfilePanel payload={payload} onOpenCase={(id) => navigate('/cases/' + id)} />}
    </div>
  );
}
