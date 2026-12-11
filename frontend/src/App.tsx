import { useEffect, useState } from 'react';

interface CaseRow {
  id: string; status: string; score: number; openedAt: string; updatedAt: string;
  codes: string[]; token: { symbol: string | null; mint: string };
}
interface TraceRow { id: string; kind: string; input: string; title: string | null; createdAt: string }
import ChatPanel from './components/ChatPanel';
import Snowfall from './components/Snowfall';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { FolderSearchIcon, SearchIcon, WaypointsIcon, ZapIcon } from 'lucide-react';
import { fmtTime, short } from '@/lib/api';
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
  cases: 'Rug Cases',
  traces: 'Traces',
  actors: 'Actors',
  watcher: 'Watcher',
  saved: 'Saved',
};

export default function App() {
  const [chatOpen, setChatOpen] = useState(true);
  const [query, setQuery] = useState('');
  const [cases, setCases] = useState<CaseRow[]>([]);
  const [traces, setTraces] = useState<TraceRow[]>([]);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const [cRes, tRes] = await Promise.all([
          fetch('/api/cases').then((r) => (r.ok ? r.json() : null)).catch(() => null),
          fetch('/api/traces').then((r) => (r.ok ? r.json() : null)).catch(() => null),
        ]);
        if (!alive) return;
        if (cRes?.cases) setCases(cRes.cases);
        if (tRes?.traces) setTraces(tRes.traces);
      } catch {}
    };
    load();
    const iv = setInterval(load, 30_000);
    return () => { alive = false; clearInterval(iv); };
  }, []);

  const flaggedCount = cases.filter((c) => c.status === 'flagged').length;
  const investigatingCount = cases.filter((c) => c.status === 'investigating').length;
  const signalsCount = cases.reduce((s, c) => s + (c.codes?.length ?? 0), 0);
  const recentRows = [
    ...cases.map((c) => ({ type: 'Case' as const, id: c.id, name: c.token.symbol ?? short(c.token.mint), detail: `${c.score} · ${c.status.replaceAll('_', ' ')}`, at: c.updatedAt, view: 'cases' as SidebarView })),
    ...traces.map((tr) => ({ type: 'Trace' as const, id: tr.id, name: tr.title ?? short(tr.input), detail: tr.kind, at: tr.createdAt, view: 'traces' as SidebarView })),
  ].sort((a, b) => +new Date(b.at) - +new Date(a.at)).slice(0, 8);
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
                    <BreadcrumbLink href="#" onClick={(e) => { e.preventDefault(); setView('overview'); }}>TRACE</BreadcrumbLink>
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
          <div className="px-4 pt-40">
            <form
              className="relative mx-auto w-full max-w-3xl"
              onSubmit={(e) => e.preventDefault()}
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
                disabled={!query.trim()}
              >
                Investigate
              </Button>
            </form>
            <div className="mx-auto mt-10 grid w-full max-w-5xl gap-4 md:grid-cols-3">
              <Card className="bg-sidebar" onClick={() => setView('cases')}>
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-muted-foreground">Rug cases</span>
                    <div className="flex size-8 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
                      <FolderSearchIcon className="size-4" />
                    </div>
                  </div>
                  <div className="text-3xl font-semibold">{cases.length}</div>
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
                  <div className="text-3xl font-semibold">{signalsCount}</div>
                  <CardDescription>Across all investigated cases</CardDescription>
                </CardHeader>
              </Card>
              <Card className="bg-sidebar" onClick={() => setView('traces')}>
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-muted-foreground">Zach traces</span>
                    <div className="flex size-8 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
                      <WaypointsIcon className="size-4" />
                    </div>
                  </div>
                  <div className="text-3xl font-semibold">{traces.length}</div>
                  <CardDescription>Transactions & wallets traced</CardDescription>
                </CardHeader>
              </Card>
            </div>

            <div className="mx-auto mt-6 flex w-full max-w-5xl flex-col gap-3">
              {recentRows.map((r) => (
                <Card
                  key={`${r.type}-${r.id}`}
                  className="cursor-pointer bg-sidebar transition-colors hover:bg-sidebar-accent"
                  onClick={() => setView(r.view)}
                >
                  <div className="flex items-center gap-3 px-4 py-3">
                    <Badge variant={r.type === 'Case' ? 'outline' : 'secondary'}>{r.type}</Badge>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium">{r.name}</div>
                      <div className="truncate text-sm text-muted-foreground">{r.detail}</div>
                    </div>
                    <span className="shrink-0 text-sm text-muted-foreground">{fmtTime(r.at)}</span>
                  </div>
                </Card>
              ))}
              {recentRows.length === 0 && (
                <Card className="bg-sidebar">
                  <div className="px-4 py-3 text-sm text-muted-foreground">
                    No investigations yet — run one from the input above.
                  </div>
                </Card>
              )}
            </div>
          </div>
        </SidebarInset>
        {chatOpen && <ChatPanel contextLabel="TRACE" onClose={() => setChatOpen(false)} />}
      </SidebarProvider>
    </TooltipProvider>
  );
}
