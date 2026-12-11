import { useState } from 'react';
import ChatPanel from './components/ChatPanel';
import Snowfall from './components/Snowfall';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { FolderSearchIcon, SearchIcon, UserSearchIcon, WaypointsIcon } from 'lucide-react';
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
              <Card className="cursor-pointer bg-sidebar transition-colors hover:bg-sidebar-accent" onClick={() => setView('cases')}>
                <CardHeader>
                  <div className="mb-1 flex size-9 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
                    <FolderSearchIcon className="size-4" />
                  </div>
                  <CardTitle>Investigate a token</CardTitle>
                  <CardDescription>Full rug case: signals, wallet graph, and an evidence trail for every claim.</CardDescription>
                </CardHeader>
              </Card>
              <Card className="cursor-pointer bg-sidebar transition-colors hover:bg-sidebar-accent" onClick={() => setView('traces')}>
                <CardHeader>
                  <div className="mb-1 flex size-9 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
                    <WaypointsIcon className="size-4" />
                  </div>
                  <CardTitle>Trace a transaction</CardTitle>
                  <CardDescription>Paste a signature and follow the money hop by hop, Zach-style.</CardDescription>
                </CardHeader>
              </Card>
              <Card className="cursor-pointer bg-sidebar transition-colors hover:bg-sidebar-accent" onClick={() => setView('actors')}>
                <CardHeader>
                  <div className="mb-1 flex size-9 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
                    <UserSearchIcon className="size-4" />
                  </div>
                  <CardTitle>Profile a wallet</CardTitle>
                  <CardDescription>Who funded it, who it links to, and every case it appears in.</CardDescription>
                </CardHeader>
              </Card>
            </div>
          </div>
        </SidebarInset>
        {chatOpen && <ChatPanel contextLabel="TRACE" onClose={() => setChatOpen(false)} />}
      </SidebarProvider>
    </TooltipProvider>
  );
}
