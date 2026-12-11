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

interface SystemStatus {
  db: boolean;
  coingeckoKey: boolean;
  aiEnabled: boolean;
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
  const [system, setSystem] = useState<SystemStatus | null>(null);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const [casesRes, healthRes] = await Promise.all([
          fetch('/api/cases').then((r) => (r.ok ? r.json() : null)).catch(() => null),
          fetch('/api/health').then((r) => (r.ok ? r.json() : null)).catch(() => null),
        ]);
        if (!alive) return;
        if (casesRes?.cases) setRecent(casesRes.cases.slice(0, 4));
        if (healthRes) setSystem({ db: !!healthRes.db, coingeckoKey: !!healthRes.coingeckoKey, aiEnabled: !!healthRes.ai?.enabled });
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

        <SidebarGroup className="mt-auto">
          <SidebarGroupLabel>System</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              <StatusRow label="Database" ok={system ? system.db : null} />
              <StatusRow label="CoinGecko API" ok={system ? system.coingeckoKey : null} />
              <StatusRow label="AI (Muse Ember)" ok={system ? system.aiEnabled : null} detail={system && !system.aiEnabled ? 'key missing' : undefined} />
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

function StatusRow({ label, ok, detail }: { label: string; ok: boolean | null; detail?: string }) {
  return (
    <SidebarMenuItem>
      <div className="flex items-center gap-2 px-2 py-1.5 text-sm">
        <span
          className={
            ok === null
              ? 'size-2 shrink-0 rounded-full bg-muted-foreground/40'
              : ok
                ? 'size-2 shrink-0 rounded-full bg-emerald-500'
                : 'size-2 shrink-0 rounded-full bg-red-500'
          }
        />
        <span className="flex-1 truncate">{label}</span>
        <span className="text-xs text-muted-foreground">
          {ok === null ? '…' : detail ?? (ok ? 'Connected' : 'Off')}
        </span>
      </div>
    </SidebarMenuItem>
  );
}
