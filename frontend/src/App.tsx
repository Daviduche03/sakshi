import { useState } from 'react';
import ChatPanel from './components/ChatPanel';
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
            <span className="ml-auto mr-4 hidden items-center gap-1.5 rounded-full bg-white px-3 py-1 text-xs font-semibold text-neutral-900 lg:inline-flex">
              <img src="/coingecko.ico" alt="CoinGecko logo" className="size-4" />
              Data by Coingecko API
            </span>
          </header>
        </SidebarInset>
        {chatOpen && <ChatPanel contextLabel="TRACE" onClose={() => setChatOpen(false)} />}
      </SidebarProvider>
    </TooltipProvider>
  );
}
