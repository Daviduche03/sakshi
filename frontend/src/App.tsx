import { useState } from 'react';
import ChatPanel from './components/ChatPanel';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { SearchIcon } from 'lucide-react';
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
          <div className="px-4 pt-4">
            <form
              className="relative mx-auto w-full max-w-2xl"
              onSubmit={(e) => e.preventDefault()}
            >
              <SearchIcon className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Paste a mint, wallet, or transaction signature — or type to ask…"
                aria-label="Investigate a mint, wallet, or transaction"
                className="h-11 rounded-full pr-28 pl-11"
              />
              <Button
                type="submit"
                size="sm"
                className="absolute top-1/2 right-1.5 -translate-y-1/2 rounded-full"
                disabled={!query.trim()}
              >
                Investigate
              </Button>
            </form>
          </div>
        </SidebarInset>
        {chatOpen && <ChatPanel contextLabel="TRACE" onClose={() => setChatOpen(false)} />}
      </SidebarProvider>
    </TooltipProvider>
  );
}
