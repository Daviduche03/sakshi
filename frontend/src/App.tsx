import { useEffect, useState } from 'react';

import ChatPanel from './components/ChatPanel';
import CasesPage from './components/CasesPage';
import OverviewPage from './components/OverviewPage';
import CaseDetailPage from './components/CaseDetailPage';
import ActorsPage from './components/ActorsPage';
import ActorDetailPage from './components/ActorDetailPage';
import WatcherPage from './components/WatcherPage';
import SavedPage from './components/SavedPage';
import { navigate, useRoute } from '@/lib/router';
import { useCaseStore } from '@/lib/store';
import Snowfall from './components/Snowfall';
import { AppSidebar } from '@/components/app-sidebar';
import {
  Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator,
} from '@/components/ui/breadcrumb';
import { Separator } from '@/components/ui/separator';
import { SidebarInset, SidebarProvider, SidebarTrigger } from '@/components/ui/sidebar';
import { TooltipProvider } from '@/components/ui/tooltip';
import { AuthProvider } from '@/lib/auth';
import AuthGuard from '@/components/AuthGuard';

const SECTION_LABELS: Record<string, string> = {
  '/': 'Overview',
  '/cases': 'Cases',
  '/actors': 'Actors',
  '/watcher': 'Watcher',
  '/saved': 'Saved',
};

function sectionLabel(path: string): string {
  if (path.startsWith('/cases/')) return 'Case';
  return SECTION_LABELS[path] ?? 'Overview';
}

export default function App() {
  const { path, params } = useRoute();
  const [chatOpen, setChatOpen] = useState(true);
  const cases = useCaseStore((s) => s.cases);
  const loading = useCaseStore((s) => s.loadedAt === null);
  const loadCases = useCaseStore((s) => s.loadCases);

  const knownPath =
    path === '/' ||
    path === '/cases' ||
    Boolean(params.id) ||
    path === '/actors' ||
    path.startsWith('/actors/') ||
    path === '/watcher' ||
    path === '/saved';

  useEffect(() => {
    if (!knownPath) navigate('/', { replace: true });
  }, [knownPath]);

  useEffect(() => {
    loadCases();
    const iv = setInterval(() => loadCases(true), 30_000);
    return () => clearInterval(iv);
  }, [loadCases]);

  const currentCase = params.id ? cases.find((c) => c.id === params.id) : undefined;
  const chatContextLabel = currentCase?.token?.symbol ?? 'sakshi';

  return (
    <AuthProvider>
      <AuthGuard>
    <TooltipProvider>
      <SidebarProvider>
        <AppSidebar />
        <SidebarInset className="min-w-0">
          <Snowfall />
          <header className="sticky top-0 z-40 flex h-16 shrink-0 items-center gap-2 bg-background transition-[width,height] ease-linear group-has-data-[collapsible=icon]/sidebar-wrapper:h-12">
            <div className="flex items-center gap-2 px-4">
              <SidebarTrigger className="-ml-1" />
              <Separator orientation="vertical" className="mr-2 h-4" />
              <Breadcrumb>
                <BreadcrumbList>
                  <BreadcrumbItem className="hidden md:block">
                    <BreadcrumbLink href="/" onClick={(e) => { e.preventDefault(); navigate('/'); }}>sakshi</BreadcrumbLink>
                  </BreadcrumbItem>
                  <BreadcrumbSeparator className="hidden md:block" />
                  <BreadcrumbItem>
                    <BreadcrumbPage>{sectionLabel(path)}</BreadcrumbPage>
                  </BreadcrumbItem>
                </BreadcrumbList>
              </Breadcrumb>
            </div>
            <span className="ml-auto mr-4 hidden items-center gap-2 rounded-full bg-white px-4 py-1.5 text-sm font-semibold text-neutral-900 lg:inline-flex">
              <img src="/coingecko.ico" alt="CoinGecko logo" className="size-5" />
              Data by Coingecko API
            </span>
          </header>
          {path === '/' ? (
            <OverviewPage />
          ) : path === '/cases' ? (
            <CasesPage onOpenCase={(id) => navigate('/cases/' + id)} />
          ) : params.id ? (
            <CaseDetailPage caseId={params.id} onBack={() => navigate('/cases')} />
          ) : path.startsWith('/actors/') ? (
            <ActorDetailPage address={decodeURIComponent(path.slice('/actors/'.length))} />
          ) : path === '/actors' ? (
            <ActorsPage />
          ) : path === '/watcher' ? (
            <WatcherPage />
          ) : path === '/saved' ? (
            <SavedPage />
          ) : null}
        </SidebarInset>
        {chatOpen && <ChatPanel contextLabel={chatContextLabel} onClose={() => setChatOpen(false)} />}
      </SidebarProvider>
    </TooltipProvider>
      </AuthGuard>
    </AuthProvider>
  );
}
