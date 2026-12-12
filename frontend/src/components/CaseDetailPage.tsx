import { useEffect, useState } from 'react';
import { ArrowLeftIcon } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { fmtTime, short, type CaseDetail } from '@/lib/api';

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
