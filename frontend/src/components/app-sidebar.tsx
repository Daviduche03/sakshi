import { useEffect, useState } from 'react';
import {
  BookmarkIcon,
  FolderSearchIcon,
  LayoutDashboardIcon,
  PlusIcon,
  RadarIcon,
  UsersIcon,
  WaypointsIcon,
} from 'lucide-react';

import { Button } from '@/components/ui/button';
import { NavUser } from '@/components/nav-user';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
} from '@/components/ui/sidebar';

export type SidebarView = 'overview' | 'cases' | 'traces' | 'actors' | 'watcher' | 'saved';

const INVESTIGATE_ITEMS: { id: SidebarView; label: string; icon: typeof FolderSearchIcon }[] = [
  { id: 'cases', label: 'Rug Cases', icon: FolderSearchIcon },
  { id: 'traces', label: 'Traces', icon: WaypointsIcon },
  { id: 'actors', label: 'Actors', icon: UsersIcon },
];

const MONITOR_ITEMS: { id: SidebarView; label: string; icon: typeof RadarIcon }[] = [
  { id: 'watcher', label: 'Watcher', icon: RadarIcon },
  { id: 'saved', label: 'Saved', icon: BookmarkIcon },
];

interface RecentCase {
  id: string;
  score: number;
  status: string;
  token: { symbol: string | null; mint: string };
}

export function AppSidebar({
  view,
  onNavigate,
  ...props
}: React.ComponentProps<typeof Sidebar> & {
  view: SidebarView;
  onNavigate: (view: SidebarView) => void;
}) {
  const [recent, setRecent] = useState<RecentCase[]>([]);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const casesRes = await fetch('/api/cases').then((r) => (r.ok ? r.json() : null)).catch(() => null);
        if (!alive) return;
        if (casesRes?.cases) setRecent(casesRes.cases.slice(0, 4));
      } catch {}
    };
    load();
    const iv = setInterval(load, 30_000);
    return () => { alive = false; clearInterval(iv); };
  }, []);
  return (
    <Sidebar variant="inset" collapsible="icon" {...props}>
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" onClick={() => onNavigate('overview')}>
              <div className="flex aspect-square size-8 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
                <RadarIcon className="size-4" />
              </div>
              <div className="grid flex-1 text-left text-sm leading-tight">
                <span className="truncate font-medium">TRACE</span>
                <span className="truncate text-xs">your own ZachXBT</span>
              </div>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent>
        <div className="px-2 pt-1">
          <Button className="w-full justify-start" size="sm" onClick={() => onNavigate('overview')}>
            <PlusIcon /> New investigation
          </Button>
        </div>

        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton isActive={view === 'overview'} onClick={() => onNavigate('overview')}>
                  <LayoutDashboardIcon />
                  <span>Overview</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        <SidebarGroup>
          <SidebarGroupLabel>Investigate</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {INVESTIGATE_ITEMS.map((item) => (
                <SidebarMenuItem key={item.id}>
                  <SidebarMenuButton isActive={view === item.id} onClick={() => onNavigate(item.id)}>
                    <item.icon />
                    <span>{item.label}</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        <SidebarGroup>
          <SidebarGroupLabel>Monitor</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {MONITOR_ITEMS.map((item) => (
                <SidebarMenuItem key={item.id}>
                  <SidebarMenuButton isActive={view === item.id} onClick={() => onNavigate(item.id)}>
                    <item.icon />
                    <span>{item.label}</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        <SidebarGroup>
          <SidebarGroupLabel>Recent cases</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {recent.length === 0 ? (
                <SidebarMenuItem>
                  <SidebarMenuButton disabled>
                    <FolderSearchIcon />
                    <span>No cases yet</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ) : (
                recent.map((c) => (
                  <SidebarMenuItem key={c.id}>
                    <SidebarMenuButton onClick={() => onNavigate('cases')}>
                      <FolderSearchIcon />
                      <span className="truncate">{c.token.symbol ?? `${c.token.mint.slice(0, 6)}…`}</span>
                    </SidebarMenuButton>
                    <SidebarMenuBadge>{c.score}</SidebarMenuBadge>
                  </SidebarMenuItem>
                ))
              )}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

      </SidebarContent>

      <SidebarFooter>
        <NavUser
          user={{ name: 'TRACE Operator', email: 'everyone gets a ZachXBT', avatar: '' }}
          onNavigate={onNavigate}
        />
      </SidebarFooter>
    </Sidebar>
  );
}

