import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeftIcon, SparklesIcon, TriangleAlertIcon } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { fmtTime, fmtUsd, short, type CaseDetail } from '@/lib/api';
import CandleChart from './CandleChart';
import HoldersBubbles from './HoldersBubbles';
import WalletChip from './WalletChip';
import WalletAvatar from './WalletAvatar';
import { walletCodename } from '@/lib/walletName';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import CaseGraph from './CaseGraph';
import ExitPanel from './ExitPanel';

const acctUrl = (a: string) => `https://solscan.io/account/${a}`;
const txUrl = (s: string) => `https://solscan.io/tx/${s}`;

interface ActorRow {
  wallet: string;
  displayName: string | null;
  labelKind: string;
  confidence: string;
  sources: { url: string; title: string | null; tier: string }[];
  note: string | null;
  explanation?: string | null;
}

interface ToolCall {
  id: string;
  tool: string;
  ms: number | null;
  error: string | null;
  createdAt: string;
  output: any;
}

function cleanFindingText(message: string): string {
  // Stored findings may embed truncated wallet lists like "(CAqR38...jQvN, ...)".
  // The evidence pills below already carry those addresses - drop the
  // parenthetical so the sentence reads cleanly.
  return message.replace(/\s*\([^)]*…[^)]*\)/g, '');
}

function numOrNull(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function formatAge(iso: string): string {
  const days = Math.floor((Date.now() - +new Date(iso)) / 86_400_000);
  if (days < 1) return '<1 day';
  if (days < 30) return `${days}d`;
  if (days < 365) return `${Math.floor(days / 30)}mo`;
  return `${(days / 365).toFixed(1)}y`;
}

/**
 * Case detail — generative layout: token info strip on top, real chart
 * center, tabbed data sections below. While the agent works, progress
 * streams in over SSE (tool-input/output-available events); sections
 * assemble as their data lands, skeletons hold the layout meanwhile.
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
  const [liveTool, setLiveTool] = useState<string | null>(null);
  const sseOkRef = useRef(false);
  const refetchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setInterval> | undefined;

    const loadAll = async () => {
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
        if (dRes?.case?.status && dRes.case.status !== 'investigating' && timer) {
          clearInterval(timer);
          timer = undefined;
        }
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : String(e));
      }
    };

    const scheduleRefetch = (ms: number) => {
      if (refetchTimer.current) clearTimeout(refetchTimer.current);
      refetchTimer.current = setTimeout(loadAll, ms);
    };

    loadAll();
    // Fallback polling only when SSE is unavailable.
    timer = setInterval(() => { if (!sseOkRef.current) loadAll(); }, 3000);

    // Live stream: tool events as the agent works.
    let es: EventSource | null = null;
    try {
      es = new EventSource(`/api/cases/${caseId}/stream`);
      es.onopen = () => { sseOkRef.current = true; };
      es.onmessage = (ev) => {
        try {
          const d = JSON.parse(ev.data);
          if (d.type === 'tool-input-available') {
            setLiveTool(d.toolName ?? null);
            scheduleRefetch(400);
          } else if (d.type === 'tool-output-available' || d.type === 'tool-error') {
            setLiveTool(null);
            scheduleRefetch(400);
          } else if (d.type === 'status') {
            scheduleRefetch(300);
          } else if (d.type === 'done') {
            loadAll();
            es?.close();
          }
        } catch {}
      };
      es.onerror = () => { sseOkRef.current = false; };
    } catch {}

    return () => {
      alive = false;
      if (timer) clearInterval(timer);
      if (refetchTimer.current) clearTimeout(refetchTimer.current);
      es?.close();
    };
  }, [caseId]);

  const c: any = detail?.case;
  const investigating = c?.status === 'investigating';
  const payload: any = (detail as any)?.payload;
  const explanations: any = c?.explanations ?? null;

  // Readable wallet labels: reported name when sourced, else codename.
  // S() scrubs raw/shortened addresses out of every sentence we render.
  const labelByWallet = useMemo(() => {
    const m = new Map<string, string>();
    const put = (w: string, label: string) => { if (w && !m.has(w)) m.set(w, label); };
    for (const a of actors) put(a.wallet, a.labelKind === 'reported' && a.displayName ? a.displayName : walletCodename(a.wallet));
    for (const h of detail?.holders ?? []) put(h.wallet, walletCodename(h.wallet));
    for (const tr of detail?.traders ?? []) put(tr.wallet, walletCodename(tr.wallet));
    return m;
  }, [actors, detail]);
  const S = (text?: string | null): string => {
    if (!text) return '';
    let out = text;
    for (const [addr, label] of labelByWallet) {
      out = out.split(addr).join(label);
      out = out.split(short(addr)).join(label);
    }
    return out;
  };
  const isToken = Boolean(detail?.token);
  const attrs: any = (detail?.token as any)?.raw?.data?.attributes ?? {};
  const poolAttrs: any = (detail?.token as any)?.raw?.included?.find((i: any) => i.type === 'pool')?.attributes ?? {};
  const changes = poolAttrs?.price_change_percentage ?? {};
  const latestSnap = detail?.snapshots?.length ? detail.snapshots[detail.snapshots.length - 1] : null;
  const fundedBy = new Map((detail?.graph?.nodes ?? []).map((n) => [n.address, n.fundedBy]));
  const findingCodes = [...new Set((detail?.findings ?? []).map((f: any) => f.code))];

  const tabs = isToken
    ? ([
        { id: 'findings', label: `Findings${detail?.findings?.length ? ` (${detail.findings.length})` : ''}` },
        { id: 'holders', label: 'Holders' },
        { id: 'traders', label: 'Traders' },
        { id: 'graph', label: 'Graph' },
        { id: 'actors', label: `Actors${actors.length ? ` (${actors.length})` : ''}` },
        { id: 'exit', label: 'Exit' },
        { id: 'trades', label: 'Trades' },
        { id: 'trace', label: investigating ? 'Trace · live' : 'Trace' },
      ] as const)
    : ([
        { id: 'findings', label: 'Flow' },
        { id: 'actors', label: `Actors${actors.length ? ` (${actors.length})` : ''}` },
        { id: 'trace', label: investigating ? 'Trace · live' : 'Trace' },
      ] as const);

  return (
    <div className="mx-auto w-full min-w-0 max-w-6xl px-4 pt-6 pb-10">
      <Button variant="ghost" size="sm" className="-ml-2" onClick={onBack}>
        <ArrowLeftIcon /> Cases
      </Button>

      {error && <div className="banner banner-error mt-4">{error}</div>}

      {!detail ? (
        <div className="mt-4 flex flex-col gap-4">
          <Skeleton className="h-9 w-64" />
          <Skeleton className="h-5 w-96" />
          <Skeleton className="h-[420px] w-full" />
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
      ) : (
        <>
          {/* Subject header + verdict */}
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
                {investigating && liveTool && (
                  <span className="text-sm text-muted-foreground">running {liveTool}…</span>
                )}
              </div>
              {investigating ? (
                <div className="mt-3 flex flex-col gap-2">
                  <Skeleton className="h-5 w-2/3" />
                  <Skeleton className="h-4 w-1/2" />
                </div>
              ) : (
                <>
                  {c.headline && <p className="mt-3 text-base font-medium">{c.headline}</p>}
                  {c.summary && <p className="mt-1 max-w-3xl text-sm leading-relaxed text-muted-foreground">{cleanFindingText(S(c.summary))}</p>}
                </>
              )}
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

          {/* Token info strip */}
          {isToken && (
            <div className="mt-4 rounded-xl bg-sidebar px-5 py-4">
              <div className="flex flex-wrap items-start gap-x-8 gap-y-3">
                <InfoItem tip="Current price of one coin in US dollars." label="Price" value={fmtUsd(numOrNull(attrs.price_usd))} />
                <InfoItem tip="Price × coins currently in circulation — what the market thinks all existing coins together are worth." label="Market cap" value={fmtUsd(numOrNull(attrs.market_cap_usd))} />
                <InfoItem tip="Price × total eventual supply — the value if every planned coin already existed." label="FDV" value={fmtUsd(numOrNull(attrs.fdv_usd))} />
                <InfoItem
                  label="Liquidity"
                  value={fmtUsd(latestSnap?.reserveUsd ? Number(latestSnap.reserveUsd) : null)}
                  sub={detail.peakReserveUsd ? `peak ${fmtUsd(detail.peakReserveUsd)}` : undefined}
                />
                <InfoItem tip="Total dollars actually traded in the last 24 hours." label="24h volume" value={fmtUsd(latestSnap?.volume24hUsd ? Number(latestSnap.volume24hUsd) : (detail.tradeStats?.volumeUsd ?? null))} />
                <InfoItem tip="Largest wallets we could list (exchanges and the pool itself excluded where labeled). The true holder count is usually higher." label="Holders shown" value={String(detail.holders?.length ?? 0)} />
                <InfoItem tip="How long ago this trading pool was created — very new pools are the riskiest." label="Pool age" value={detail.token.poolCreatedAt ? formatAge(detail.token.poolCreatedAt) : '—'} />
              </div>
            </div>
          )}

          {isToken && c.score >= 40 && (
            <div className="banner banner-warn mt-4 flex items-center gap-2">
              <TriangleAlertIcon className="size-4 shrink-0" />
              <span>
                <strong>Risk detected — score {c.score}/100.</strong>{' '}
                {findingCodes.join(' · ') || 'Signals triggered'} — see Findings tab.
              </span>
            </div>
          )}

          {/* Chart — center stage for token cases */}
          {isToken && (
            <div className="mt-4">
              <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
                <div className="text-sm font-medium text-muted-foreground">
                  {detail.token?.symbol ?? 'Token'}/USD · minute candles
                </div>
                <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                  {(['m5', 'h1', 'h6', 'h24'] as const).map((k) => {
                    const v = numOrNull(changes[k]);
                    return (
                      <span key={k} className="flex items-baseline gap-1 text-xs tabular-nums">
                        <span className="text-[10px] font-medium tracking-[0.08em] text-muted-foreground uppercase">
                          {k === 'm5' ? '5M' : k === 'h1' ? '1H' : k === 'h6' ? '6H' : '24H'}
                        </span>
                        <span className={`font-semibold ${v === null ? 'text-muted-foreground' : v >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                          {v === null ? '—' : `${v >= 0 ? '+' : ''}${v.toFixed(1)}%`}
                        </span>
                      </span>
                    );
                  })}
                  <span className="text-sm text-muted-foreground">{fmtUsd(numOrNull(attrs.price_usd))}</span>
                </div>
              </div>
              <CandleChart candles={detail.timeline} />
              {detail.timelineError && <p className="text-xs text-muted-foreground">Chart fetch failed: {detail.timelineError}</p>}
            </div>
          )}

          {/* Tabs */}
          <Tabs defaultValue="findings" className="mt-6 w-full min-w-0 flex-col">
            <TabsList className="max-w-full justify-start overflow-x-auto">
              {tabs.map((tb) => (
                <TabsTrigger
                  key={tb.id}
                  value={tb.id}
                  className="data-active:bg-[#38bdf8] data-active:text-[#04222f] dark:data-active:bg-[#38bdf8] dark:data-active:text-[#04222f]"
                >
                  {tb.label}
                </TabsTrigger>
              ))}
            </TabsList>

            <TabsContent value="findings" className="pt-4">
              <SectionIntro text={S(explanations?.verdict)} />
              {isToken ? (
                investigating && !detail.findings?.length ? (
                  <div className="flex flex-col gap-3">
                    <Skeleton className="h-10 w-full" />
                    <Skeleton className="h-10 w-full" />
                    <Skeleton className="h-10 w-2/3" />
                  </div>
                ) : detail.findings?.length ? (
                  <div className="flex flex-col gap-3">
                    {detail.findings.map((f: any) => (
                      <div key={f.id} className="flex flex-wrap items-start gap-3">
                        <Badge variant={f.kind === 'observed' ? 'secondary' : 'outline'} className="mt-0.5 shrink-0">{f.kind}</Badge>
                        <div className="min-w-0 flex-1">
                          <div className="text-[15px] leading-relaxed">{cleanFindingText(S(f.message))}</div>
                        {(() => {
                          const a = actors.find((x) => (f.evidence ?? []).some((e: any) => e.ref === x.wallet));
                          return a?.explanation ? (
                            <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted-foreground">{a.explanation}</p>
                          ) : null;
                        })()}
                        {f.kind === 'observed' && explanations?.findings?.find((x: any) => x.code === f.code)?.explanation && (
                          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-foreground/80">
                            {S(explanations.findings.find((x: any) => x.code === f.code)?.explanation)}
                          </p>
                        )}
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {(f.evidence ?? []).slice(0, 8).map((e: any) => (
                              <Tooltip key={e.id}>
                                <TooltipTrigger asChild>
                                  <a
                                    href={e.url ?? undefined}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 font-mono text-[11px] text-muted-foreground transition-colors hover:text-foreground"
                                  >
                                    <span className="opacity-70">{e.type}</span>
                                    {short(e.ref)}
                                  </a>
                                </TooltipTrigger>
                                <TooltipContent className="flex w-[280px] max-w-xs flex-col items-stretch gap-1.5">
                                  <div className="break-all font-mono text-[11px] opacity-80">{e.ref}</div>
                                  {(() => {
                                    const a = actors.find((x) => x.wallet === e.ref);
                                    return a?.explanation ? <p className="text-xs leading-relaxed">{a.explanation}</p> : null;
                                  })()}
                                  <div className="text-[11px] opacity-70">evidence type: {e.type}</div>
                                </TooltipContent>
                              </Tooltip>
                            ))}
                          </div>
                        </div>
                        <span className="shrink-0 text-xs text-muted-foreground">{f.code} · {f.confidence}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">No findings recorded for this case.</p>
                )
              ) : payload?.summary ? (
                <div className="grid gap-4 sm:grid-cols-3">
                  <FlowStat label="Extracted" value={`${Number(payload.summary.totalSolExtracted).toFixed(2)} SOL`} />
                  <FlowStat label="Top extractor" value={payload.summary.topExtractor ? short(payload.summary.topExtractor.address) : '—'} mono />
                  <FlowStat label="Biggest source" value={payload.summary.topSource ? short(payload.summary.topSource.address) : '—'} mono />
                  {payload.narrative?.narrative && (
                    <p className="text-sm text-muted-foreground sm:col-span-3">{payload.narrative.narrative}</p>
                  )}
                  {(payload.solGainers ?? []).slice(0, 5).map((g: any) => (
                    <div key={g.address} className="text-sm">
                      <a href={acctUrl(g.address)} target="_blank" rel="noreferrer" className="font-mono hover:underline">{short(g.address)}</a>{' '}
                      <span className="text-emerald-400">+{Number(g.solDelta).toFixed(2)} SOL</span>
                    </div>
                  ))}
                </div>
              ) : payload?.address ? (
                <div className="grid gap-4 sm:grid-cols-3">
                  <FlowStat label="SOL balance" value={`${payload.solBalance?.toFixed(2) ?? '—'} SOL`} />
                  <FlowStat label="First funder" value={payload.funding?.fundedBy ? short(payload.funding.fundedBy) : 'unknown'} mono />
                  <FlowStat label="Token balances" value={String(payload.topTokenBalances?.length ?? 0)} />
                  <div className="flex flex-wrap gap-2 sm:col-span-3">
                    {(payload.topTokenBalances ?? []).slice(0, 8).map((t: any) => (
                      <span key={t.mint} className="font-mono text-xs text-muted-foreground">
                        <a href={acctUrl(t.mint)} target="_blank" rel="noreferrer" className="hover:underline">{short(t.mint)}</a> {Number(t.amountUi).toLocaleString(undefined, { maximumFractionDigits: 0 })}
                      </span>
                    ))}
                  </div>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">{investigating ? 'Agent is working…' : 'No flow data recorded.'}</p>
              )}
            </TabsContent>

            {isToken && (
              <>
                <TabsContent value="holders" className="pt-4">
                  <SectionIntro text={S(explanations?.holders)} />
                  <HoldersBubbles
                    holders={detail.holders ?? []}
                    fundedBy={fundedBy}
                    explanations={new Map(actors.map((a) => [a.wallet, a.explanation ?? undefined]))}
                  />
                  <div className="mt-4 flex flex-col">
                    {(detail.holders ?? []).slice(0, 10).map((h) => (
                      <div key={h.wallet} className="py-1.5">
                        <div className="flex items-center gap-3">
                          <WalletChip address={h.wallet} name={h.displayName} explanation={h.explanation} sub={`${h.pctSupply?.toFixed(1)}% of supply · ${fmtUsd(h.valueUsd)}`} />
                          {h.label && <Badge variant="outline">{h.label}</Badge>}
                          <div className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-muted">
                            <div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(100, h.pctSupply ?? 0)}%` }} />
                          </div>
                          <span className="w-16 shrink-0 text-right text-sm">{h.pctSupply?.toFixed(1)}%</span>
                          <span className="w-24 shrink-0 text-right text-sm text-muted-foreground">{fmtUsd(h.valueUsd)}</span>
                        </div>
                        {h.explanation && <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted-foreground">{S(h.explanation)}</p>}
                      </div>
                    ))}
                    {!detail.holders?.length && <p className="text-sm text-muted-foreground">No holder data recorded.</p>}
                  </div>
                </TabsContent>

                <TabsContent value="traders" className="pt-4">
                  <SectionIntro text={S(explanations?.traders)} />
                  <div className="flex flex-col">
                    {(detail.traders ?? []).map((tr) => (
                      <div key={tr.wallet} className="py-1.5">
                        <div className="flex items-center gap-3">
                          <WalletChip address={tr.wallet} name={tr.displayName} explanation={tr.explanation} />
                          <span className={`ml-auto shrink-0 text-sm font-medium ${(tr.realizedPnlUsd ?? 0) >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                            {tr.realizedPnlUsd !== null ? `${tr.realizedPnlUsd >= 0 ? '+' : '−'}${fmtUsd(Math.abs(tr.realizedPnlUsd))}` : '—'}
                          </span>
                          <span className="w-44 shrink-0 text-right text-xs text-muted-foreground">
                            bought {fmtUsd(tr.totalBuyUsd)} · sold {fmtUsd(tr.totalSellUsd)}
                          </span>
                        </div>
                        {tr.explanation && <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted-foreground">{S(tr.explanation)}</p>}
                      </div>
                    ))}
                    {!detail.traders?.length && <p className="text-sm text-muted-foreground">No trader data recorded.</p>}
                  </div>
                </TabsContent>

                <TabsContent value="graph" className="pt-4">
                  <SectionIntro text={S(explanations?.graph)} />
                  {detail.graph ? <CaseGraph graph={detail.graph} labels={labelByWallet} /> : <p className="text-sm text-muted-foreground">No graph data.</p>}
                </TabsContent>

                <TabsContent value="exit" className="pt-4">
                  <SectionIntro text={S(explanations?.exit)} />
                  <ExitPanel exit={detail.exit} error={detail.exitError} />
                </TabsContent>

                <TabsContent value="trades" className="pt-4">
                  <SectionIntro text={S(explanations?.trades)} />
                  <p className="mb-2 text-sm text-muted-foreground">
                    {detail.tradeStats?.buys ?? 0} buys · {detail.tradeStats?.sells ?? 0} sells · {fmtUsd(detail.tradeStats?.volumeUsd ?? null)} recorded
                  </p>
                  <div className="flex max-h-96 flex-col overflow-y-auto">
                    {(detail.recentTrades ?? []).slice(0, 30).map((tr) => (
                      <div key={tr.txHash} className="flex items-center gap-3 py-1.5 text-sm">
                        <span className={`w-10 shrink-0 font-medium ${tr.kind === 'buy' ? 'text-emerald-400' : 'text-red-400'}`}>{tr.kind}</span>
                        <WalletChip address={tr.wallet} />
                        <span className="ml-auto shrink-0">{fmtUsd(tr.volumeUsd)}</span>
                        <span className="w-36 shrink-0 text-right text-xs text-muted-foreground">{fmtTime(tr.blockTime)}</span>
                        <a href={txUrl(tr.txHash)} target="_blank" rel="noreferrer" className="shrink-0 font-mono text-xs text-muted-foreground hover:underline">{short(tr.txHash)}</a>
                      </div>
                    ))}
                    {!detail.recentTrades?.length && <p className="text-sm text-muted-foreground">No trades recorded.</p>}
                  </div>
                </TabsContent>
              </>
            )}

            <TabsContent value="actors" className="pt-4">
              {actors.length === 0 ? (
                <p className="text-sm text-muted-foreground">{investigating ? 'Identifying actors…' : 'No actors identified for this case.'}</p>
              ) : (
                <div className="flex flex-col gap-3">
                  {actors.map((a) => (
                    <div key={a.wallet} className="flex items-start gap-3">
                      <WalletAvatar address={a.wallet} className="size-10 rounded-xl" />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold">
                            {a.labelKind === 'reported' && a.displayName ? a.displayName : walletCodename(a.wallet)}
                          </span>
                          <span className="font-mono text-[11px] text-muted-foreground">{short(a.wallet)}</span>
                        </div>
                        {(a.explanation ?? a.note) && (
                          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted-foreground">{S(a.explanation ?? a.note)}</p>
                        )}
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
                  ))}
                </div>
              )}
            </TabsContent>

            <TabsContent value="trace" className="pt-4">
              {investigating && (
                <p className="mb-3 flex items-center gap-2 text-sm text-muted-foreground">
                  <span className="relative flex size-2">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
                    <span className="relative inline-flex size-2 rounded-full bg-emerald-400" />
                  </span>
                  Agent working{liveTool ? ` — running ${liveTool}…` : '…'} ({toolCalls.length} calls so far)
                </p>
              )}
              {toolCalls.length === 0 ? (
                <p className="text-sm text-muted-foreground">No tool calls recorded yet.</p>
              ) : (
                <div className="flex flex-col gap-1.5">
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
            </TabsContent>
          </Tabs>
        </>
      )}
    </div>
  );
}

function InfoItem({ label, value, sub, tip }: { label: string; value: string; sub?: string; tip?: string }) {
  return (
    <div>
      {tip ? (
        <Tooltip>
          <TooltipTrigger asChild>
            <span className="cursor-help text-[10px] font-medium tracking-[0.08em] text-muted-foreground uppercase underline decoration-dotted underline-offset-2">{label}</span>
          </TooltipTrigger>
          <TooltipContent className="max-w-xs"><p className="text-xs leading-relaxed">{tip}</p></TooltipContent>
        </Tooltip>
      ) : (
        <div className="text-[10px] font-medium tracking-[0.08em] text-muted-foreground uppercase">{label}</div>
      )}
      <div className="text-sm font-semibold tabular-nums">{value}</div>
      {sub && <div className="text-xs text-muted-foreground">{sub}</div>}
    </div>
  );
}

function FlowStat({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={`mt-0.5 truncate text-lg font-semibold ${mono ? 'font-mono text-base' : ''}`}>{value}</div>
    </div>
  );
}

function SectionIntro({ text }: { text?: string | null }) {
  if (!text) return null;
  return (
    <div className="mb-4 flex max-w-3xl gap-2">
      <SparklesIcon className="mt-0.5 size-4 shrink-0 text-[#38bdf8]" />
      <p className="text-[15px] leading-relaxed text-foreground/85">{text}</p>
    </div>
  );
}
