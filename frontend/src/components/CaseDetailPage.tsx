import { useEffect, useMemo, useState } from 'react';
import { ArrowLeftIcon } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { fmtTime, fmtUsd, short, type CaseDetail } from '@/lib/api';
import CandleChart from './CandleChart';
import { TriangleAlertIcon } from 'lucide-react';
import WalletGraph from './WalletGraph';
import ExitPanel from './ExitPanel';
import HoldersBubbles from './HoldersBubbles';

const acctUrl = (a: string) => `https://solscan.io/account/${a}`;

interface ActorRow {
  wallet: string;
  displayName: string | null;
  labelKind: string;
  confidence: string;
  sources: { url: string; title: string | null; tier: string }[];
  note: string | null;
}

interface ToolCall {
  id: string;
  tool: string;
  ms: number | null;
  error: string | null;
  createdAt: string;
  output: any;
}

/**
 * Case detail (design v1): skeleton while the agent works, live trace
 * filling in as tool calls land (polls every 3s while investigating),
 * then verdict + findings/actors/flow when complete.
 */
export default function CaseDetailPage({
  caseId,
  onBack,
}: {
  caseId: string;
  onBack: () => void;
}) {
  const [detail, setDetail] = useState<CaseDetail | null>(null);
  const [actors, setActors] = useState<ActorRow[]>([]);
  const [toolCalls, setToolCalls] = useState<ToolCall[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setInterval> | undefined;
    const load = async () => {
      try {
        const [dRes, aRes, tRes] = await Promise.all([
          fetch(`/api/cases/${caseId}`).then((r) => (r.ok ? r.json() : null)).catch(() => null),
          fetch(`/api/cases/${caseId}/actors`).then((r) => (r.ok ? r.json() : null)).catch(() => null),
          fetch(`/api/cases/${caseId}/trace`).then((r) => (r.ok ? r.json() : null)).catch(() => null),
        ]);
        if (!alive) return;
        if (dRes) setDetail(dRes);
        if (aRes?.actors) setActors(aRes.actors);
        if (tRes?.toolCalls) setToolCalls(tRes.toolCalls);
        const status = dRes?.case?.status;
        if (status && status !== 'investigating' && timer) {
          clearInterval(timer);
          timer = undefined;
        }
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : String(e));
      }
    };
    load();
    timer = setInterval(load, 3000);
    return () => { alive = false; if (timer) clearInterval(timer); };
  }, [caseId]);

  const c: any = detail?.case;
  const investigating = c?.status === 'investigating';
  const payload: any = (detail as any)?.payload;

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pt-6 pb-10">
      <Button variant="ghost" size="sm" className="-ml-2" onClick={onBack}>
        <ArrowLeftIcon /> Cases
      </Button>

      {error && <div className="banner banner-error mt-4">{error}</div>}

      {!detail ? (
        <div className="mt-4 flex flex-col gap-4">
          <Skeleton className="h-9 w-64" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-40 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
      ) : (
        <>
          <div className="mt-2 flex flex-wrap items-start gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-semibold">
                  {detail.token?.symbol ?? short(c.subjectId)}
                </h1>
                <Badge variant={c.kind === 'rug' ? 'outline' : c.kind === 'theft' ? 'secondary' : 'ghost'}>
                  {c.kind === 'rug' ? 'Rug' : c.kind === 'theft' ? 'Theft' : 'Actor'}
                </Badge>
                <Badge variant={c.status === 'flagged' ? 'destructive' : 'outline'}>
                  {String(c.status).replaceAll('_', ' ')}
                </Badge>
              </div>
              <p className="mt-1 text-sm text-muted-foreground">
                <span className="font-mono">{short(c.subjectId)}</span>
                {detail.token?.poolAddress ? <> · pool <span className="font-mono">{short(detail.token.poolAddress)}</span></> : null}
                {' '}· opened {fmtTime(c.openedAt)} by {c.openedBy}
              </p>
            </div>
            {c.subjectType === 'token' ? (
              <div className="text-right">
                <div className="text-3xl font-bold">{c.score}</div>
                <div className="text-xs text-muted-foreground">risk score / 100</div>
              </div>
            ) : c.severityLabel ? (
              <div className="text-right">
                <div className="text-lg font-semibold">{c.severityLabel}</div>
                <div className="text-xs text-muted-foreground">{c.kind} case</div>
              </div>
            ) : null}
          </div>

          <Card className="mt-4 bg-sidebar">
            <div className="px-4 py-3">
              {investigating ? (
                <>
                  <div className="text-sm font-medium">Agent is working…</div>
                  <div className="mt-2 flex flex-col gap-2">
                    <Skeleton className="h-4 w-3/4" />
                    <Skeleton className="h-4 w-1/2" />
                  </div>
                </>
              ) : (
                <>
                  {c.headline && <div className="font-medium">{c.headline}</div>}
                  {c.summary && <p className="mt-1 text-sm text-muted-foreground">{c.summary}</p>}
                </>
              )}
            </div>
          </Card>

          {detail.token && (
            <>
              {c.score >= 40 && (
                <div className="banner banner-warn mt-4 flex items-center gap-2">
                  <TriangleAlertIcon className="size-4 shrink-0" />
                  <span>
                    <strong>Risk detected — score {c.score}/100.</strong>{' '}
                    {[...new Set((detail.findings ?? []).map((f: any) => f.code))].join(' · ') || 'Signals triggered'} — see findings below.
                  </span>
                </div>
              )}

              <div className="mt-4 grid gap-4 lg:grid-cols-3">
                <Card className="bg-sidebar lg:col-span-2">
                  <div className="px-4 py-3">
                    <div className="flex items-baseline justify-between">
                      <div className="text-sm font-medium">
                        {detail.token.symbol ?? 'Token'}/USD <span className="font-normal text-muted-foreground">· minute candles</span>
                      </div>
                      <div className="text-sm text-muted-foreground">{fmtUsd(numOrNull((detail.token as any)?.raw?.data?.attributes?.price_usd))}</div>
                    </div>
                    <CandleChart candles={detail.timeline} />
                    {detail.timelineError && <p className="text-xs text-muted-foreground">Chart fetch failed: {detail.timelineError}</p>}
                  </div>
                </Card>

                <Card className="bg-sidebar">
                  <div className="px-4 py-3">
                    <div className="flex items-center justify-between border-b border-sidebar-border/60 pb-2">
                      <span className="text-sm text-muted-foreground">Price changes</span>
                    </div>
                    <div className="grid grid-cols-4 gap-2 border-b border-sidebar-border/60 py-2 text-center">
                      {(['m5', 'h1', 'h6', 'h24'] as const).map((k) => {
                        const v = numOrNull(((detail.token as any)?.raw?.included?.find((i: any) => i.type === 'pool')?.attributes?.price_change_percentage ?? {})[k]);
                        return (
                          <div key={k}>
                            <div className="text-[11px] text-muted-foreground">{k === 'm5' ? '5M' : k === 'h1' ? '1H' : k === 'h6' ? '6H' : '24H'}</div>
                            <div className={`text-sm font-medium ${v === null ? 'text-muted-foreground' : v >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                              {v === null ? '—' : `${v >= 0 ? '+' : ''}${v.toFixed(1)}%`}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                    <StatRow label="Market cap" value={fmtUsd(numOrNull((detail.token as any)?.raw?.data?.attributes?.market_cap_usd))} />
                    <StatRow label="FDV" value={fmtUsd(numOrNull((detail.token as any)?.raw?.data?.attributes?.fdv_usd))} />
                    <StatRow label="Liquidity (reserve)" value={fmtUsd(detail.snapshots?.length ? Number(detail.snapshots[detail.snapshots.length - 1].reserveUsd) : null)} sub={detail.peakReserveUsd ? `peak ${fmtUsd(detail.peakReserveUsd)}` : undefined} />
                    <StatRow label="24h volume" value={fmtUsd(detail.snapshots?.length ? Number(detail.snapshots[detail.snapshots.length - 1].volume24hUsd ?? 0) : (detail.tradeStats?.volumeUsd ?? null))} />
                    <StatRow label="Trades recorded" value={detail.tradeStats ? `${detail.tradeStats.buys} buys · ${detail.tradeStats.sells} sells` : '—'} />
                    <StatRow label="Top holders shown" value={String(detail.holders?.length ?? 0)} />
                    <StatRow label="Pool age" value={detail.token.poolCreatedAt ? formatAge(detail.token.poolCreatedAt) : '—'} />
                    <StatRow label="Risk score" value={`${c.score} / 100`} />
                  </div>
                </Card>
              </div>

              <div className="mt-4 grid gap-4 lg:grid-cols-2">
                <Card className="bg-sidebar">
                  <div className="px-4 py-3">
                    <div className="text-sm font-medium">Holder bubbles</div>
                    <HoldersBubbles
                      holders={detail.holders ?? []}
                      fundedBy={new Map((detail.graph?.nodes ?? []).map((n) => [n.address, n.fundedBy]))}
                    />
                  </div>
                </Card>
                <Card className="bg-sidebar">
                  <div className="px-4 py-3">
                    <div className="text-sm font-medium">Wallet graph</div>
                    {detail.graph ? <WalletGraph graph={detail.graph} /> : <p className="text-sm text-muted-foreground">No graph data.</p>}
                  </div>
                </Card>
              </div>

              <div className="mt-4 grid gap-4 lg:grid-cols-2">
                <Card className="bg-sidebar">
                  <div className="px-4 py-3">
                    <div className="text-sm font-medium">Top holders</div>
                    <div className="mt-2 flex flex-col">
                      {(detail.holders ?? []).slice(0, 10).map((h) => (
                        <div key={h.wallet} className="flex items-center gap-3 py-1.5">
                          <a href={acctUrl(h.wallet)} target="_blank" rel="noreferrer" className="w-28 shrink-0 truncate font-mono text-sm hover:underline">{short(h.wallet)}</a>
                          {h.label && <Badge variant="outline">{h.label}</Badge>}
                          <div className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-muted">
                            <div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(100, h.pctSupply ?? 0)}%` }} />
                          </div>
                          <span className="w-16 shrink-0 text-right text-sm">{h.pctSupply?.toFixed(1)}%</span>
                          <span className="w-24 shrink-0 text-right text-sm text-muted-foreground">{fmtUsd(h.valueUsd)}</span>
                        </div>
                      ))}
                      {!detail.holders?.length && <p className="text-sm text-muted-foreground">No holder data recorded.</p>}
                    </div>
                  </div>
                </Card>
                <Card className="bg-sidebar">
                  <div className="px-4 py-3">
                    <div className="text-sm font-medium">Top traders (by realized PnL)</div>
                    <div className="mt-2 flex flex-col">
                      {(detail.traders ?? []).slice(0, 10).map((tr) => (
                        <div key={tr.wallet} className="flex items-center gap-3 py-1.5">
                          <a href={acctUrl(tr.wallet)} target="_blank" rel="noreferrer" className="w-28 shrink-0 truncate font-mono text-sm hover:underline">{short(tr.wallet)}</a>
                          <span className={`ml-auto shrink-0 text-sm font-medium ${(tr.realizedPnlUsd ?? 0) >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                            {tr.realizedPnlUsd !== null ? `${tr.realizedPnlUsd >= 0 ? '+' : '−'}${fmtUsd(Math.abs(tr.realizedPnlUsd))}` : '—'}
                          </span>
                          <span className="w-44 shrink-0 text-right text-xs text-muted-foreground">
                            bought {fmtUsd(tr.totalBuyUsd)} · sold {fmtUsd(tr.totalSellUsd)}
                          </span>
                        </div>
                      ))}
                      {!detail.traders?.length && <p className="text-sm text-muted-foreground">No trader data recorded.</p>}
                    </div>
                  </div>
                </Card>
              </div>

              <Card className="mt-4 bg-sidebar">
                <div className="px-4 py-3">
                  <div className="text-sm font-medium">Exit exposure</div>
                  <ExitPanel exit={detail.exit} error={detail.exitError} />
                </div>
              </Card>

              {!!detail.recentTrades?.length && (
                <Card className="mt-4 bg-sidebar">
                  <div className="px-4 py-3">
                    <div className="text-sm font-medium">
                      Recent trades <span className="font-normal text-muted-foreground">({detail.tradeStats?.buys ?? 0} buys · {detail.tradeStats?.sells ?? 0} sells · {fmtUsd(detail.tradeStats?.volumeUsd ?? null)} recorded)</span>
                    </div>
                    <div className="mt-2 flex max-h-72 flex-col overflow-y-auto">
                      {detail.recentTrades.slice(0, 20).map((tr) => (
                        <div key={tr.txHash} className="flex items-center gap-3 py-1.5 text-sm">
                          <span className={`w-10 shrink-0 font-medium ${tr.kind === 'buy' ? 'text-emerald-400' : 'text-red-400'}`}>{tr.kind}</span>
                          <a href={acctUrl(tr.wallet)} target="_blank" rel="noreferrer" className="w-28 shrink-0 truncate font-mono hover:underline">{short(tr.wallet)}</a>
                          <span className="ml-auto shrink-0">{fmtUsd(tr.volumeUsd)}</span>
                          <span className="w-36 shrink-0 text-right text-xs text-muted-foreground">{fmtTime(tr.blockTime)}</span>
                          <a href={`https://solscan.io/tx/${tr.txHash}`} target="_blank" rel="noreferrer" className="shrink-0 font-mono text-xs text-muted-foreground hover:underline">{short(tr.txHash)}</a>
                        </div>
                      ))}
                    </div>
                  </div>
                </Card>
              )}
            </>
          )}

          {payload?.summary && (
            <Card className="mt-4 bg-sidebar">
              <div className="px-4 py-3">
                <div className="text-sm font-medium">Flow summary</div>
                <div className="mt-2 grid gap-2 text-sm sm:grid-cols-3">
                  <div>
                    <div className="text-lg font-semibold">{Number(payload.summary.totalSolExtracted).toFixed(2)} SOL</div>
                    <div className="text-xs text-muted-foreground">extracted in traced tx</div>
                  </div>
                  <div>
                    <div className="truncate font-mono text-sm">{payload.summary.topExtractor ? short(payload.summary.topExtractor.address) : '—'}</div>
                    <div className="text-xs text-muted-foreground">top extractor</div>
                  </div>
                  <div>
                    <div className="truncate font-mono text-sm">{payload.summary.topSource ? short(payload.summary.topSource.address) : '—'}</div>
                    <div className="text-xs text-muted-foreground">biggest source</div>
                  </div>
                </div>
                {payload.narrative?.narrative && (
                  <p className="mt-3 text-sm text-muted-foreground">{payload.narrative.narrative}</p>
                )}
              </div>
            </Card>
          )}

          {payload?.address && (
            <Card className="mt-4 bg-sidebar">
              <div className="px-4 py-3">
                <div className="text-sm font-medium">Wallet</div>
                <div className="mt-2 grid gap-2 text-sm sm:grid-cols-3">
                  <div>
                    <div className="text-lg font-semibold">{payload.solBalance?.toFixed(2) ?? '—'} SOL</div>
                    <div className="text-xs text-muted-foreground">balance</div>
                  </div>
                  <div>
                    <div className="truncate font-mono text-sm">{payload.funding?.fundedBy ? short(payload.funding.fundedBy) : 'unknown'}</div>
                    <div className="text-xs text-muted-foreground">first funder</div>
                  </div>
                  <div>
                    <div className="text-lg font-semibold">{payload.topTokenBalances?.length ?? 0}</div>
                    <div className="text-xs text-muted-foreground">token balances shown</div>
                  </div>
                </div>
              </div>
            </Card>
          )}

          {detail.findings?.length > 0 && (
            <div className="mt-4 flex flex-col gap-2">
              <h2 className="text-sm font-medium text-muted-foreground">Findings</h2>
              {detail.findings.map((f: any) => (
                <Card key={f.id} className="bg-sidebar">
                  <div className="flex items-start gap-3 px-4 py-3">
                    <Badge variant={f.kind === 'observed' ? 'secondary' : 'outline'}>{f.kind}</Badge>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm">{f.message}</div>
                      <div className="mt-1 flex flex-wrap gap-1">
                        {(f.evidence ?? []).slice(0, 4).map((e: any) => (
                          <a key={e.id} href={e.url ?? undefined} target="_blank" rel="noreferrer" className="text-xs text-muted-foreground underline-offset-2 hover:underline">
                            <span className="font-mono">{short(e.ref)}</span>
                          </a>
                        ))}
                      </div>
                    </div>
                    <span className="shrink-0 text-xs text-muted-foreground">{f.code} · {f.confidence}</span>
                  </div>
                </Card>
              ))}
            </div>
          )}

          {actors.length > 0 && (
            <div className="mt-4 flex flex-col gap-2">
              <h2 className="text-sm font-medium text-muted-foreground">Actors</h2>
              {actors.map((a) => (
                <Card key={a.wallet} className="bg-sidebar">
                  <div className="flex items-start gap-3 px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium">{a.displayName ?? a.wallet}</div>
                      <div className="truncate font-mono text-xs text-muted-foreground">{short(a.wallet)}</div>
                      {a.note && <div className="mt-1 text-xs text-muted-foreground">{a.note}</div>}
                      {a.sources?.length > 0 && (
                        <div className="mt-1 flex flex-wrap gap-2">
                          {a.sources.map((s) => (
                            <a key={s.url} href={s.url} target="_blank" rel="noreferrer" className="text-xs text-muted-foreground underline-offset-2 hover:underline">
                              {s.tier}: {short(s.url)}
                            </a>
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <Badge variant={a.labelKind === 'reported' ? 'secondary' : 'outline'}>{a.labelKind}</Badge>
                      <span className="text-xs text-muted-foreground">{a.confidence}</span>
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          )}

          <div className="mt-4">
            <h2 className="text-sm font-medium text-muted-foreground">
              Agent trace {investigating ? '— working…' : ''}
            </h2>
            {toolCalls.length === 0 ? (
              <p className="mt-2 text-sm text-muted-foreground">No tool calls recorded for this case yet.</p>
            ) : (
              <div className="mt-2 flex flex-col gap-1.5">
                {toolCalls.map((t, i) => (
                  <div key={t.id} className="flex items-center gap-3 text-sm">
                    <span className="w-6 shrink-0 text-muted-foreground">{i + 1}.</span>
                    <code className="shrink-0">{t.tool}</code>
                    {t.error ? (
                      <span className="truncate text-red-400" title={t.error}>error: {t.error}</span>
                    ) : (
                      <span className="text-muted-foreground">ok · {t.ms ?? 0}ms</span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function numOrNull(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}


function StatRow({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-sidebar-border/60 py-2 text-sm last:border-0">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-right font-medium">
        {value}
        {sub && <span className="block text-xs font-normal text-muted-foreground">{sub}</span>}
      </span>
    </div>
  );
}

function formatAge(iso: string): string {
  const days = Math.floor((Date.now() - +new Date(iso)) / 86_400_000);
  if (days < 1) return '<1 day';
  if (days < 30) return `${days}d`;
  if (days < 365) return `${Math.floor(days / 30)}mo`;
  return `${(days / 365).toFixed(1)}y`;
}
