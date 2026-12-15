import { useEffect, useState } from 'react';

import ChatPanel from './components/ChatPanel';
import CasesPage from './components/CasesPage';
import CaseDetailPage from './components/CaseDetailPage';
import { useCaseStore } from '@/lib/store';
import { Skeleton } from '@/components/ui/skeleton';
import Snowfall from './components/Snowfall';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { FolderSearchIcon, SearchIcon, WaypointsIcon, ZapIcon } from 'lucide-react';
import { api, fmtTime, short } from '@/lib/api';
import { Badge } from '@/components/ui/badge';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { AppSidebar, type SidebarView } from '@/components/app-sidebar';
import {
  Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator,
} from '@/components/ui/breadcrumb';
import { Separator } from '@/components/ui/separator';
import { SidebarInset, SidebarProvider, SidebarTrigger } from '@/components/ui/sidebar';
import { TooltipProvider } from '@/components/ui/tooltip';

const VIEW_LABELS: Record<SidebarView, string> = {
  overview: 'Overview',
  cases: 'Cases',
  traces: 'Traces',
  actors: 'Actors',
  watcher: 'Watcher',
  saved: 'Saved',
  case: 'Case',
};

export default function App() {
  const [chatOpen, setChatOpen] = useState(true);
  const [query, setQuery] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  async function investigate(e: React.FormEvent) {
    e.preventDefault();
    const q = query.trim();
    if (!q || submitting) return;
    setSubmitting(true);
    setNotice(null);
    setSubmitError(null);
    try {
      const payload = /^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(q)
        ? { subjectType: 'transaction', subjectId: q }
        : /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(q)
          ? { subjectId: q }
          : { text: q };
      const res = await api.openCaseUnified(payload);
      setQuery('');
      if (res.caseId) {
        setSelectedCaseId(res.caseId);
        setView('case');
      }
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  }
  const cases = useCaseStore((s) => s.cases);
  const loading = useCaseStore((s) => s.loadedAt === null);
  const loadCases = useCaseStore((s) => s.loadCases);
  const [selectedCaseId, setSelectedCaseId] = useState<string | null>(null);
  const openCase = (id: string) => { setSelectedCaseId(id); setView('case'); };

  useEffect(() => {
    loadCases();
    const iv = setInterval(() => loadCases(true), 30_000);
    return () => clearInterval(iv);
  }, [loadCases]);

  const flaggedCount = cases.filter((c) => c.status === 'flagged').length;
  const investigatingCount = cases.filter((c) => c.status === 'investigating').length;
  const signalsCount = cases.reduce((s, c) => s + (c.codes?.length ?? 0), 0);
  const recentRows = cases.map((c) => ({
    type: c.kind === 'rug' ? 'Case' : c.kind === 'theft' ? 'Trace' : 'Actor',
    id: c.id,
    name: c.token?.symbol ?? short(c.subjectId),
    detail: c.subjectType === 'token' ? `${c.score} · ${c.status.replaceAll('_', ' ')}` : (c.severityLabel ?? c.status),
    at: c.updatedAt, view: 'cases' as SidebarView, caseId: c.id,
  })).sort((a, b) => +new Date(b.at) - +new Date(a.at)).slice(0, 8);
  const [view, setView] = useState<SidebarView>('overview');

  return (
    <TooltipProvider>
      <SidebarProvider>
        <AppSidebar view={view} onNavigate={setView} />
        <SidebarInset className="min-w-0">
          <Snowfall />
          <header className="flex h-16 shrink-0 items-center gap-2 transition-[width,height] ease-linear group-has-data-[collapsible=icon]/sidebar-wrapper:h-12">
            <div className="flex items-center gap-2 px-4">
              <SidebarTrigger className="-ml-1" />
              <Separator orientation="vertical" className="mr-2 h-4" />
              <Breadcrumb>
                <BreadcrumbList>
                  <BreadcrumbItem className="hidden md:block">
                    <BreadcrumbLink href="#" onClick={(e) => { e.preventDefault(); setView('overview'); }}>sakshi</BreadcrumbLink>
                  </BreadcrumbItem>
                  <BreadcrumbSeparator className="hidden md:block" />
                  <BreadcrumbItem>
                    <BreadcrumbPage>{VIEW_LABELS[view]}</BreadcrumbPage>
                  </BreadcrumbItem>
                </BreadcrumbList>
              </Breadcrumb>
            </div>
            <span className="ml-auto mr-4 hidden items-center gap-2 rounded-full bg-white px-4 py-1.5 text-sm font-semibold text-neutral-900 lg:inline-flex">
              <img src="/coingecko.ico" alt="CoinGecko logo" className="size-5" />
              Data by Coingecko API
            </span>
          </header>
          {view === 'overview' ? (
          <div className="px-4 pt-40">
            {notice && <div className="banner banner-ok mx-auto mb-4 w-full max-w-3xl">{notice}</div>}
            {submitError && <div className="banner banner-error mx-auto mb-4 w-full max-w-3xl">{submitError}</div>}
            <form
              className="relative mx-auto w-full max-w-3xl"
              onSubmit={investigate}
            >
              <SearchIcon className="pointer-events-none absolute top-1/2 left-5 size-5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Paste a mint, wallet, or transaction signature — or type to ask…"
                aria-label="Investigate a mint, wallet, or transaction"
                className="h-14 rounded-full border-0 bg-sidebar pr-36 pl-12 text-base focus-visible:border-input focus-visible:ring-0"
              />
              <Button
                type="submit"
                className="absolute top-1/2 right-2 h-10 -translate-y-1/2 rounded-full bg-[#38bdf8] px-5 text-[#04222f] hover:bg-[#38bdf8]/90"
                disabled={!query.trim() || submitting}
              >
                {submitting ? 'Investigating…' : 'Investigate'}
              </Button>
            </form>
            <div className="mx-auto mt-10 grid w-full max-w-5xl gap-4 md:grid-cols-3">
              <Card className="bg-sidebar" onClick={() => setView('cases')}>
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-muted-foreground">Cases</span>
                    <div className="flex size-8 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
                      <FolderSearchIcon className="size-4" />
                    </div>
                  </div>
                  {loading ? <Skeleton className="h-9 w-16" /> : <div className="text-3xl font-semibold">{cases.length}</div>}
                  <CardDescription>{flaggedCount} flagged · {investigatingCount} investigating</CardDescription>
                </CardHeader>
              </Card>
              <Card className="bg-sidebar" onClick={() => setView('cases')}>
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-muted-foreground">Signals triggered</span>
                    <div className="flex size-8 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
                      <ZapIcon className="size-4" />
                    </div>
                  </div>
                  {loading ? <Skeleton className="h-9 w-16" /> : <div className="text-3xl font-semibold">{signalsCount}</div>}
                  <CardDescription>Across all investigated cases</CardDescription>
                </CardHeader>
              </Card>
              <Card className="bg-sidebar" onClick={() => setView('cases')}>
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-muted-foreground">Traced cases</span>
                    <div className="flex size-8 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
                      <WaypointsIcon className="size-4" />
                    </div>
                  </div>
                  {loading ? <Skeleton className="h-9 w-16" /> : <div className="text-3xl font-semibold">{cases.filter((c) => c.subjectType !== 'token').length}</div>}
                  <CardDescription>Opened by tracing a tx or wallet</CardDescription>
                </CardHeader>
              </Card>
            </div>

            <div className="mx-auto mt-6 w-full max-w-5xl overflow-hidden rounded-xl bg-sidebar ring-1 ring-sidebar-border">
              <div className="flex items-center gap-3 px-4 py-2.5 text-xs text-muted-foreground">
                <span className="w-16 shrink-0">Type</span>
                <span className="min-w-0 flex-1">Investigation</span>
                <span className="w-44 shrink-0 text-right">Score / Status</span>
                <span className="w-36 shrink-0 text-right">Updated</span>
              </div>
              {recentRows.map((r, i) => (
                <button
                  key={`${r.type}-${r.id}`}
                  onClick={() => openCase(r.caseId)}
                  className="flex w-full items-center gap-3 px-4 py-1.5 text-left transition-colors hover:bg-sidebar-accent"
                >
                  <span className="w-16 shrink-0">
                    <Badge variant={r.type === 'Case' ? 'outline' : 'secondary'}>{r.type}</Badge>
                  </span>
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">{r.name}</span>
                  <span className="w-44 shrink-0 truncate text-right text-sm text-muted-foreground">{r.detail}</span>
                  <span className="w-36 shrink-0 text-right text-sm text-muted-foreground">{fmtTime(r.at)}</span>
                </button>
              ))}
              {recentRows.length === 0 && (
                <div className="px-4 py-3 text-sm text-muted-foreground">
                  No investigations yet — run one from the input above.
                </div>
              )}
            </div>
          </div>
          ) : view === 'cases' ? (
            <CasesPage onOpenCase={openCase} />
          ) : view === 'case' && selectedCaseId ? (
            <CaseDetailPage caseId={selectedCaseId} onBack={() => setView('cases')} />
          ) : null}
        </SidebarInset>
        {chatOpen && <ChatPanel contextLabel="sakshi" onClose={() => setChatOpen(false)} />}
      </SidebarProvider>
    </TooltipProvider>
  );
}
