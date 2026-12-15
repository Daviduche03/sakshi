import { useCaseStore } from '@/lib/store';
import { Link, navigate, useRoute } from '@/lib/router';
import {
  BookmarkIcon,
  FolderSearchIcon,
  LayoutDashboardIcon,
  RadarIcon,
  UsersIcon,
} from 'lucide-react';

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

/**
 * Kept for NavUser compatibility (nav-user.tsx imports this type).
 * AppSidebar itself is URL-driven and no longer takes view/onNavigate.
 */
export type SidebarView = 'overview' | 'cases' | 'traces' | 'actors' | 'watcher' | 'saved' | 'case';

const INVESTIGATE_ITEMS: { to: string; label: string; icon: typeof FolderSearchIcon }[] = [
  { to: '/cases', label: 'Cases', icon: FolderSearchIcon },
  { to: '/actors', label: 'Actors', icon: UsersIcon },
];

const MONITOR_ITEMS: { to: string; label: string; icon: typeof RadarIcon }[] = [
  { to: '/watcher', label: 'Watcher', icon: RadarIcon },
  { to: '/saved', label: 'Saved', icon: BookmarkIcon },
];

function isItemActive(to: string, path: string, params: Record<string, string>): boolean {
  if (to === '/cases') return path === '/cases' || Boolean(params.id);
  return path === to;
}

function handleNavUserNavigate(view: SidebarView) {
  switch (view) {
    case 'overview':
      navigate('/');
      break;
    case 'cases':
    case 'traces':
    case 'case':
      navigate('/cases');
      break;
    case 'actors':
      navigate('/actors');
      break;
    case 'watcher':
      navigate('/watcher');
      break;
    case 'saved':
      navigate('/saved');
      break;
  }
}

export function AppSidebar({ ...props }: React.ComponentProps<typeof Sidebar>) {
  const { path, params } = useRoute();
  const recent = useCaseStore((s) => s.cases).slice(0, 4);

  return (
    <Sidebar variant="inset" collapsible="icon" {...props}>
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton asChild size="lg">
              <Link to="/">
                <div className="flex aspect-square size-8 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
                  <RadarIcon className="size-4" />
                </div>
                <div className="grid flex-1 text-left text-sm leading-tight">
                  <span className="truncate font-medium">sakshi</span>
                  <span className="truncate text-xs">on-chain investigator</span>
                </div>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton asChild isActive={path === '/'}>
                  <Link to="/">
                    <LayoutDashboardIcon />
                    <span>Overview</span>
                  </Link>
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
                <SidebarMenuItem key={item.to}>
                  <SidebarMenuButton asChild isActive={isItemActive(item.to, path, params)}>
                    <Link to={item.to}>
                      <item.icon />
                      <span>{item.label}</span>
                    </Link>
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
                <SidebarMenuItem key={item.to}>
                  <SidebarMenuButton asChild isActive={isItemActive(item.to, path, params)}>
                    <Link to={item.to}>
                      <item.icon />
                      <span>{item.label}</span>
                    </Link>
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
                    <SidebarMenuButton asChild isActive={params.id === c.id}>
                      <Link to={`/cases/${c.id}`}>
                        <FolderSearchIcon />
                        <span className="truncate">{c.token?.symbol ?? `${c.subjectId.slice(0, 6)}…`}</span>
                      </Link>
                    </SidebarMenuButton>
                    <SidebarMenuBadge>{c.subjectType === 'token' ? c.score : '—'}</SidebarMenuBadge>
                  </SidebarMenuItem>
                ))
              )}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

      </SidebarContent>

      <SidebarFooter>
        <NavUser
          user={{ name: 'sakshi Operator', email: 'operator@sakshi', avatar: '' }}
          onNavigate={handleNavUserNavigate}
        />
      </SidebarFooter>
    </Sidebar>
  );
}

