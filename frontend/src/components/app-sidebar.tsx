import {
  BookmarkIcon,
  FolderSearchIcon,
  LayoutDashboardIcon,
  RadarIcon,
  UsersIcon,
  WaypointsIcon,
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

export function AppSidebar({
  view,
  onNavigate,
  ...props
}: React.ComponentProps<typeof Sidebar> & {
  view: SidebarView;
  onNavigate: (view: SidebarView) => void;
}) {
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
