import { useCallback, useEffect, useState } from 'react';
import {
  api, fmtTime, fmtUsd, short,
  type CaseDetail, type Evidence, type FeedCase, type Finding, type ToolCall,
} from './lib/api';
import Timeline from './components/Timeline';
import WalletGraph from './components/WalletGraph';
import ExitPanel from './components/ExitPanel';
import ZachTrace from './components/ZachTrace';
import ChatPanel from './components/ChatPanel';
import { MessageSquareIcon } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { AppSidebar } from '@/components/app-sidebar';
import {
  Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator,
} from '@/components/ui/breadcrumb';
import { Separator } from '@/components/ui/separator';
import { SidebarInset, SidebarProvider, SidebarTrigger } from '@/components/ui/sidebar';
import { TooltipProvider } from '@/components/ui/tooltip';

const CODE_LABEL: Record<string, string> = {
  SHARED_FUNDER: 'Shared funder', COORDINATED_EXIT: 'Coordinated exit',
  EARLY_BUNDLE: 'Early bundle', LIQUIDITY_DRAIN: 'Liquidity drain',
  CONCENTRATION: 'Concentration', PNL_SKEW: 'Clustered profits',
  PROFIT_CONCENTRATION: 'Concentrated early profits',
  SINGLE_WHALE_EXIT: 'Single-whale exit', SLOW_DRIP_EXIT: 'Slow-drip exit',
  FANOUT_FUNDER: 'Shared-service funding',
  FRESH_FUNDED: 'Fresh-funded', WASH_PATTERN: 'Wash pattern',
};

function scoreClass(score: number) {
  return score >= 70 ? 'score-crit' : score >= 40 ? 'score-warn' : 'score-low';
}

export default function App() {
  const [cases, setCases] = useState<FeedCase[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [view, setView] = useState<'feed' | 'zach'>('feed');
  const [chatOpen, setChatOpen] = useState(false);
  const [detail, setDetail] = useState<CaseDetail | null>(null);
  const [trace, setTrace] = useState<ToolCall[]>([]);
  const [mint, setMint] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [apiKeyMissing, setApiKeyMissing] = useState(false);

  const loadFeed = useCallback(async () => {
    try {
      const [feed, health] = await Promise.all([api.cases(), api.health().catch(() => null)]);
      setCases(feed.cases);
      if (health) setApiKeyMissing(!health.coingeckoKey);
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  }, []);

  useEffect(() => { loadFeed(); }, [loadFeed]);

  useEffect(() => {
    if (!selected) { setDetail(null); setTrace([]); return; }
    let alive = true;
    const load = async () => {
      try {
        const [d, t] = await Promise.all([api.caseDetail(selected), api.trace(selected)]);
        if (!alive) return;
        setDetail(d); setTrace(t.toolCalls);
      } catch (e) { if (alive) setError(e instanceof Error ? e.message : String(e)); }
    };
    load();
    const iv = setInterval(load, 4000);
    return () => { alive = false; clearInterval(iv); };
  }, [selected]);

  async function openCaseOnDemand() {
    const m = mint.trim();
    if (!m) return;
    setBusy('Opening case and investigating…'); setError(null); setNotice(null);
    try {
      const r = await api.openCase(m);
      setNotice(`Case ${r.caseId} finished with score ${r.score ?? '—'}.`);
      setSelected(r.caseId);
      await loadFeed();
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(''); }
  }

  async function runWatcher() {
    setBusy('Running one watcher cycle…'); setError(null); setNotice(null);
    try {
      const r = await api.runWatcher();
      setNotice(`Watcher cycle: ${r.seen} pools seen, ${r.newTokens?.length ?? 0} new tokens, ${r.casesOpened?.length ?? 0} cases opened.`);
      await loadFeed();
      if (r.casesOpened?.length) setSelected(r.casesOpened[0]);
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(''); }
  }

  // Group findings: observed row then inferred row per code, in API order.
  const findingGroups: { code: string; observed?: Finding; inferred?: Finding }[] = [];
  if (detail) {
    for (const f of detail.findings) {
      let g = [...findingGroups].reverse().find((x) => x.code === f.code && (f.kind === 'observed' ? !x.observed : !x.inferred));
      if (!g) { g = { code: f.code }; findingGroups.push(g); }
      if (f.kind === 'observed') g.observed = f; else g.inferred = f;
    }
  }

  return (
    <TooltipProvider>
      <SidebarProvider>
        <AppSidebar />
        <SidebarInset className="min-w-0 flex-row">
          <div className="flex min-w-0 flex-1 flex-col">
          <header className="flex h-16 shrink-0 items-center gap-2 transition-[width,height] ease-linear group-has-data-[collapsible=icon]/sidebar-wrapper:h-12">
            <div className="flex items-center gap-2 px-4">
              <SidebarTrigger className="-ml-1" />
              <Separator orientation="vertical" className="mr-2 h-4" />
              <Breadcrumb>
                <BreadcrumbList>
                  <BreadcrumbItem className="hidden md:block">
                    <BreadcrumbLink href="#">Build Your Application</BreadcrumbLink>
                  </BreadcrumbItem>
                  <BreadcrumbSeparator className="hidden md:block" />
                  <BreadcrumbItem>
                    <BreadcrumbPage>Data Fetching</BreadcrumbPage>
                  </BreadcrumbItem>
                </BreadcrumbList>
              </Breadcrumb>
            </div>
            <div className="ml-auto flex items-center gap-2 px-4">
              <Button size="sm" variant={view === 'feed' ? 'default' : 'outline'} onClick={() => { setView('feed'); setSelected(null); }}>Rug cases</Button>
              <Button size="sm" variant={view === 'zach' ? 'default' : 'outline'} onClick={() => setView('zach')}>Zach mode</Button>
              <Button size="sm" variant={chatOpen ? 'default' : 'outline'} onClick={() => setChatOpen((o) => !o)} aria-pressed={chatOpen}>
                <MessageSquareIcon /> Chat
              </Button>
              <span className="attr-badge hidden lg:inline-block">Data by Coingecko API</span>
            </div>
          </header>
          <div className="flex min-w-0 flex-1 flex-col gap-4 p-4">
            <div className="grid auto-rows-min gap-4 md:grid-cols-3">
              <div className="aspect-video rounded-xl bg-muted/50" />
              <div className="aspect-video rounded-xl bg-muted/50" />
              <div className="aspect-video rounded-xl bg-muted/50" />
            </div>
            <div className="min-h-[100vh] min-w-0 flex-1 rounded-xl bg-muted/50 p-4 md:p-6">

      {apiKeyMissing && (
        <div className="banner banner-warn">
          CoinGecko key not set on the API server yet. Add <code>COINGECKO_API_KEY</code> to the repo-root
          <code> .env</code> and restart the API — investigations need it. Saved cases below still display normally.
        </div>
      )}
      {error && <div className="banner banner-error">{error}</div>}
      {notice && <div className="banner banner-ok">{notice}</div>}
      {busy && <div className="banner">{busy}</div>}

      {view === 'zach' ? (
        <ZachTrace onOpenCase={(id) => { setSelected(id); setView('feed'); }} />
      ) : !selected ? (
        <main>
          <section className="panel check-panel">
            <h2>Check a token</h2>
            <p className="muted">Paste any Solana mint. TRACE opens a full case: market data, early buyers, wallet funding, signals — each finding linked to evidence.</p>
            <div className="row">
              <Input
                value={mint} onChange={(e) => setMint(e.target.value)}
                placeholder="Solana token mint address"
                onKeyDown={(e) => e.key === 'Enter' && openCaseOnDemand()}
                aria-label="Solana token mint"
                className="flex-1"
              />
              <Button onClick={openCaseOnDemand} disabled={!!busy || !mint.trim()}>Open case</Button>
              <Button variant="secondary" onClick={runWatcher} disabled={!!busy}>Run watcher cycle</Button>
            </div>
            <p className="muted small">The watcher also runs unattended every 5 minutes, opening cases on new pools by itself.</p>
          </section>

          <h2 className="section-title">Live case feed</h2>
          {cases.length === 0 ? (
            <section className="panel">
              <p className="muted">No cases yet. Run a watcher cycle or check a token above — the agent will investigate it now.</p>
            </section>
          ) : (
            <div className="feed">
              {cases.map((c) => (
                <button key={c.id} className="card" onClick={() => setSelected(c.id)}>
                  <div className="card-top">
                    <span className="symbol">{c.token.symbol ?? short(c.token.mint)}</span>
                    <span className={`score ${scoreClass(c.score)}`}>{c.score}</span>
                  </div>
                  <div className="headline">{c.headline ?? c.status}</div>
                  <div className="chips">
                    {c.codes.map((code) => <span key={code} className="chip">{CODE_LABEL[code] ?? code}</span>)}
                    <Badge variant={c.status === 'flagged' ? 'destructive' : 'outline'}>{c.status.replaceAll('_', ' ')}</Badge>
                  </div>
                  <div className="muted small">
                    {fmtTime(c.openedAt)} · {c.openedBy === 'agent' ? 'opened by agent' : 'opened by you'} · {c.findingCount} findings
                  </div>
                </button>
              ))}
            </div>
          )}
        </main>
      ) : detail ? (
        <main>
          <Button variant="link" size="sm" onClick={() => setSelected(null)}>← Back to feed</Button>
          <section className="case-head">
            <div>
              <h1>{detail.token.symbol ?? 'Token'} <span className="muted mono">{short(detail.token.mint)}</span></h1>
              <div className="headline-lg">{detail.case.headline}</div>
              <p className="summary">{detail.case.summary}</p>
              <div className="muted small">
                Pool <code>{short(detail.token.poolAddress)}</code> · created {fmtTime(detail.token.poolCreatedAt)} ·{' '}
                {detail.case.status.replaceAll('_', ' ')} · opened {fmtTime(detail.case.openedAt)} by {detail.case.openedBy}
              </div>
            </div>
            <div className={`score-big ${scoreClass(detail.case.score)}`}>
              <span>{detail.case.score}</span><small>/ 100 risk score</small>
            </div>
          </section>

          <section className="panel">
            <h2>Timeline</h2>
            <Timeline candles={detail.timeline} poolCreatedAt={detail.token.poolCreatedAt} />
            {detail.timelineError && <p className="muted small">Timeline fetch failed: {detail.timelineError}</p>}
          </section>

          <section className="panel">
            <h2>Findings — observed facts first, inferences labelled</h2>
            {findingGroups.length === 0 ? (
              <p className="muted">No signals triggered for this token.</p>
            ) : findingGroups.map((g, i) => (
              <div key={i} className="finding-group">
                <div className="finding-code">{CODE_LABEL[g.code] ?? g.code} <span className="muted mono">{g.code}</span></div>
                {g.observed && (
                  <>
                    <div className="finding observed">
                      <span className="kind kind-obs">Observed</span>
                      <span>{g.observed.message}</span>
                      <span className="conf">confidence {g.observed.confidence}</span>
                    </div>
                    <EvidenceList ev={g.observed.evidence} />
                  </>
                )}
                {g.inferred && (
                  <>
                    <div className="finding inferred">
                      <span className="kind kind-inf">Inferred</span>
                      <span>{g.inferred.message}</span>
                      <span className="conf">confidence {g.inferred.confidence}</span>
                    </div>
                    <EvidenceList ev={g.inferred.evidence} />
                  </>
                )}
              </div>
            ))}
            <p className="muted small">Automated, evidence-linked observations that need human review. Findings describe wallets and transactions — never people.</p>
          </section>

          <section className="panel">
            <h2>Wallet graph — grouped by who funded them</h2>
            <WalletGraph graph={detail.graph} />
          </section>

          <section className="panel">
            <h2>Exit exposure — what could a holder still get out?</h2>
            <ExitPanel exit={detail.exit} error={detail.exitError} />
            <p className="muted small">Peak reserve observed: {fmtUsd(detail.peakReserveUsd)}</p>
          </section>

          <section className="panel">
            <h2>Agent trace</h2>
            <p className="muted small">Every tool call the agent made for this case, in order. Budgets: ≤15 tool calls per run, ≤10 wallets traced, one funding hop.</p>
            {trace.length === 0 ? <p className="muted">No tool calls logged yet.</p> : (
              <table className="table">
                <thead><tr><th>#</th><th>Tool</th><th>Result</th><th>ms</th><th>At</th></tr></thead>
                <tbody>
                  {trace.map((t, i) => (
                    <tr key={t.id}>
                      <td>{i + 1}</td>
                      <td><code>{t.tool}</code></td>
                      <td>
                        {t.error ? <span className="bad">error: {t.error}</span> : (
                          <details><summary className="muted">output</summary><pre>{JSON.stringify(t.output, null, 1)?.slice(0, 1800)}</pre></details>
                        )}
                      </td>
                      <td>{t.ms ?? '—'}</td>
                      <td className="muted">{fmtTime(t.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </main>
      ) : (
        <main><p className="muted">Loading case…</p></main>
      )}

      <footer className="footer">
        <span>Data by Coingecko API · Funding traced via Solana RPC (immediate funder only)</span>
        <span>Automated findings need human review — they describe wallets and transactions, never people.</span>
      </footer>
            </div>
          </div>
          </div>
          {chatOpen && (
            <ChatPanel
              contextLabel={view === 'zach' ? 'Zach mode' : selected && detail ? `${detail.token.symbol ?? 'Case'} case` : 'No case open'}
              onClose={() => setChatOpen(false)}
            />
          )}
        </SidebarInset>
      </SidebarProvider>
    </TooltipProvider>
  );
}

function EvidenceList({ ev }: { ev: Evidence[] }) {
  if (!ev?.length) return null;
  return (
    <ul className="evidence">
      {ev.slice(0, 12).map((e) => (
        <li key={e.id}>
          <span className="chip chip-ev">{e.type}</span>{' '}
          {e.url ? <a href={e.url} target="_blank" rel="noreferrer"><code>{short(e.ref)}</code></a> : <code>{short(e.ref)}</code>}
          {e.snapshot?.wallet && e.snapshot.wallet !== e.ref ? <> wallet <code>{short(String(e.snapshot.wallet))}</code></> : null}
        </li>
      ))}
      {ev.length > 12 && <li className="muted">…and {ev.length - 12} more in the case file</li>}
    </ul>
  );
}
