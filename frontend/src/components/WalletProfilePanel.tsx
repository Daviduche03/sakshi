import type { WalletProfileReport } from '@/lib/types';
import { fmtTime, fmtUsd, short } from '@/lib/api';
import WalletAvatar from './WalletAvatar';
import WalletChip from './WalletChip';

/**
 * Wallet (actor) case profile — the Flow tab for non-token wallet subjects.
 * Reads top-down as a funding story: who funded this wallet, who it funded,
 * which cases it touches, what it holds, what it did recently. Every fact
 * comes from the stored trace payload; unknowns say so plainly.
 */
export default function WalletProfilePanel({
  payload,
  onOpenCase,
}: {
  payload: WalletProfileReport;
  onOpenCase: (caseId: string) => void;
}) {
  const funding = payload.funding;
  const links = payload.dbLinks ?? { fundedByMe: [], siblingsViaFunder: [], cases: [] };
  const balances = payload.topTokenBalances ?? [];
  const signatures = payload.recentSignatures ?? [];

  return (
    <div className="space-y-4">
      {/* Identity + stats + first funder: one card */}
      <section className="overflow-hidden rounded-xl bg-sidebar">
      <div className="flex items-center gap-3 border-b border-border/60 px-4 py-4">
        <WalletAvatar address={payload.address} className="size-10 shrink-0 rounded-xl" />
        <div className="min-w-0 flex-1">
          <div className="text-[10px] font-medium tracking-[0.08em] text-muted-foreground uppercase">Wallet profile</div>
          <a
            href={`https://solscan.io/account/${payload.address}`}
            target="_blank"
            rel="noreferrer"
            className="block truncate font-mono text-sm hover:underline"
            title={payload.address}
          >
            {payload.address}
          </a>
        </div>
        <a
          href={`https://solscan.io/account/${payload.address}`}
          target="_blank"
          rel="noreferrer"
          className="shrink-0 rounded-full bg-muted px-3 py-1 text-xs font-medium hover:text-foreground"
        >
          Solscan ↗
        </a>
      </div>

      {/* Summary stats */}
      <div className="flex flex-wrap items-center gap-x-8 gap-y-2 border-b border-border/60 px-4 py-3">
        <SummaryStat
          value={payload.solBalance != null ? `${payload.solBalance.toFixed(2)} SOL` : '—'}
          label="SOL balance"
        />
        <SummaryStat value={String(balances.length)} label={balances.length === 1 ? 'token held' : 'tokens held'} />
        <SummaryStat value={String(links.cases.length)} label={links.cases.length === 1 ? 'linked case' : 'linked cases'} />
        <SummaryStat value={String(links.fundedByMe.length)} label="wallets funded" />
        {!payload.existsOnChain && (
          <span className="text-[11px] font-medium text-amber-400">No on-chain account found at trace time</span>
        )}
      </div>

      {/* First funder */}
      <div className="px-4 py-4">
        <SectionLabel>First funder</SectionLabel>
        {funding?.fundedBy ? (
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <WalletAvatar address={funding.fundedBy} className="size-10 rounded-xl" />
            <div className="min-w-0 flex-1">
              <WalletChip address={funding.fundedBy} />
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                First SOL arrived
                {funding.fundedAt ? ` ${fmtTime(funding.fundedAt)}` : ' at an unknown time'}
                {funding.amountSol != null ? ` — ${funding.amountSol.toFixed(4)} SOL` : ''}.
                A shared funder is a lead, not proof of a shared owner.
              </p>
            </div>
            <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium tracking-wide text-muted-foreground uppercase">
              source: {funding.source.replaceAll('_', ' ')}
            </span>
          </div>
        ) : (
          <p className="mt-1 max-w-3xl text-sm leading-relaxed text-muted-foreground">
            {funding?.truncated
              ? 'This wallet\'s history is too long for the trace to reach its first inbound SOL, so the funder is reported as unknown — never guessed from a later transfer.'
              : funding && funding.source.startsWith('unavailable')
                ? 'Funding could not be resolved (RPC error, often a public rate limit). It will be retried on the next trace.'
                : 'No funding source found in the traced history.'}
          </p>
        )}
      </div>
      </section>

      {/* Connections */}
      <div className="grid gap-4 lg:grid-cols-2">
        <LinkList title="Funded by this wallet" wallets={links.fundedByMe} empty="No wallets in our records were first funded by this address." />
        <LinkList title="Same funder — siblings" wallets={links.siblingsViaFunder} empty="No sibling wallets share this wallet's funder in our records." />
      </div>

      {/* Linked cases */}
      <section>
        <SectionLabel>Linked cases ({links.cases.length})</SectionLabel>
        {links.cases.length === 0 ? (
          <p className="mt-1 text-sm text-muted-foreground">
            This wallet does not appear in any investigation yet. It will link automatically if it shows up as a holder,
            trader, or funder in a future case.
          </p>
        ) : (
          <div className="mt-2 divide-y divide-border/60 overflow-hidden rounded-xl bg-sidebar">
            {links.cases.map((c) => (
              <button
                key={c.caseId}
                type="button"
                onClick={() => onOpenCase(c.caseId)}
                className="flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-muted/50"
              >
                <span className="shrink-0 text-sm font-semibold">{c.symbol ?? short(c.tokenMint)}</span>
                <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground">
                  {c.roles.length ? c.roles.join(' · ') : c.status.replaceAll('_', ' ')}
                </span>
                <span className="shrink-0 text-sm font-semibold tabular-nums">{c.score}</span>
                <span className="w-28 shrink-0 text-right text-xs text-muted-foreground">{c.status.replaceAll('_', ' ')}</span>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Token balances */}
      <section>
        <SectionLabel>Token balances ({balances.length})</SectionLabel>
        {balances.length === 0 ? (
          <p className="mt-1 text-sm text-muted-foreground">No token balances recorded for this wallet.</p>
        ) : (
          <div className="mt-2 overflow-x-auto rounded-xl bg-sidebar">
            <div className="min-w-[560px]">
              <div className="grid grid-cols-[minmax(0,1fr)_180px_130px] items-center gap-3 border-b border-border/60 px-4 py-2 text-[10px] font-medium tracking-[0.08em] text-muted-foreground uppercase">
                <span>Token</span>
                <span className="text-right">Balance</span>
                <span className="text-right">Value</span>
              </div>
              {balances.slice(0, 10).map((t) => (
                <div
                  key={t.mint}
                  className="grid grid-cols-[minmax(0,1fr)_180px_130px] items-center gap-3 border-b border-border/40 px-4 py-2 text-sm last:border-b-0"
                >
                  <a
                    href={`https://solscan.io/token/${t.mint}`}
                    target="_blank"
                    rel="noreferrer"
                    className="flex min-w-0 items-center gap-2.5 hover:underline"
                    title={t.mint}
                  >
                    <WalletAvatar address={t.mint} className="size-7 shrink-0 rounded-lg" />
                    <span className="truncate font-medium">{t.symbol ?? short(t.mint)}</span>
                    {t.name ? (
                      <span className="truncate text-xs text-muted-foreground">{t.name}</span>
                    ) : !t.symbol ? (
                      <span className="shrink-0 text-xs text-muted-foreground">unknown token</span>
                    ) : null}
                  </a>
                  <span className="text-right tabular-nums" title={Number(t.amountUi).toLocaleString(undefined, { maximumFractionDigits: 4 })}>
                    {fmtAmount(Number(t.amountUi))}
                    {t.symbol && <span className="ml-1 text-xs text-muted-foreground">{t.symbol}</span>}
                  </span>
                  <span className="text-right text-muted-foreground tabular-nums">
                    {t.valueUsd == null ? '—' : fmtUsd(t.valueUsd)}
                  </span>
                </div>
              ))}
              {balances.length > 10 && (
                <p className="px-4 py-2 text-[11px] text-muted-foreground">+ {balances.length - 10} more token balances not shown</p>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Recent signatures */}
      {signatures.length > 0 && (
        <section>
          <SectionLabel>Recent activity ({signatures.length})</SectionLabel>
          <div className="mt-2 overflow-x-auto rounded-xl bg-sidebar">
            <div className="min-w-[640px]">
              <div className="grid grid-cols-[130px_minmax(0,1fr)_110px_130px_150px] items-center gap-3 border-b border-border/60 px-4 py-2 text-[10px] font-medium tracking-[0.08em] text-muted-foreground uppercase">
                <span>Type</span>
                <span>Counterparty</span>
                <span className="text-right">SOL change</span>
                <span>Transaction</span>
                <span className="text-right">Time</span>
              </div>
              {signatures.slice(0, 8).map((s) => (
                <div
                  key={s.signature}
                  className="grid grid-cols-[130px_minmax(0,1fr)_110px_130px_150px] items-center gap-3 border-b border-border/40 px-4 py-2 text-sm last:border-b-0"
                >
                  <span className="truncate font-medium capitalize">
                    {s.kind ?? 'transaction'}
                    {s.err && <span className="ml-2 rounded-full bg-red-400/10 px-2 py-0.5 text-[10px] font-semibold text-red-400 uppercase">failed</span>}
                  </span>
                  <span className="min-w-0">
                    {s.counterparty ? (
                      <WalletChip address={s.counterparty} />
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </span>
                  <span
                    className={`text-right tabular-nums ${
                      s.solDeltaSol == null
                        ? 'text-muted-foreground'
                        : s.solDeltaSol > 0.000001
                          ? 'text-emerald-400'
                          : s.solDeltaSol < -0.000001
                            ? 'text-red-400'
                            : 'text-muted-foreground'
                    }`}
                    title="This wallet's SOL change in this transaction"
                  >
                    {s.solDeltaSol == null
                      ? '—'
                      : `${s.solDeltaSol > 0.000001 ? '+' : s.solDeltaSol < -0.000001 ? '−' : ''}${Math.abs(s.solDeltaSol).toFixed(4)}`}
                  </span>
                  <a
                    href={`https://solscan.io/tx/${s.signature}`}
                    target="_blank"
                    rel="noreferrer"
                    className="truncate font-mono text-[11px] text-muted-foreground hover:text-foreground hover:underline"
                    title={s.signature}
                  >
                    {short(s.signature)}
                  </a>
                  <span className="text-right text-xs text-muted-foreground">{s.blockTime ? fmtTime(s.blockTime) : '—'}</span>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}

function fmtAmount(n: number): string {
  const abs = Math.abs(n);
  if (abs >= 1e9) return `${(n / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${(n / 1e6).toFixed(2)}M`;
  if (abs >= 1e4) return `${(n / 1e3).toFixed(1)}K`;
  return n.toLocaleString(undefined, { maximumFractionDigits: 4 });
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <h3 className="text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">{children}</h3>
  );
}

function SummaryStat({ value, label }: { value: string; label: string }) {
  return (
    <div className="flex items-baseline gap-2">
      <span className="text-lg font-semibold tabular-nums">{value}</span>
      <span className="text-xs text-muted-foreground">{label}</span>
    </div>
  );
}

function LinkList({ title, wallets, empty }: { title: string; wallets: string[]; empty: string }) {
  return (
    <section className="rounded-xl bg-sidebar p-4">
      <SectionLabel>{title} ({wallets.length})</SectionLabel>
      {wallets.length === 0 ? (
        <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">{empty}</p>
      ) : (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {wallets.slice(0, 12).map((w) => (
            <WalletChip key={w} address={w} />
          ))}
          {wallets.length > 12 && (
            <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">+{wallets.length - 12} more</span>
          )}
        </div>
      )}
    </section>
  );
}
