import {
  LayoutDashboardIcon,
  RadarIcon,
  WaypointsIcon,
  FlagIcon,
  FolderOpenIcon,
  SearchCheckIcon,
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

export type TraceView = 'feed' | 'zach';

export function AppSidebar({
  view,
  onNavigate,
  flaggedCount = 0,
  totalCount = 0,
  investigatingCount = 0,
  ...props
}: React.ComponentProps<typeof Sidebar> & {
  view: TraceView;
  onNavigate: (view: TraceView) => void;
  flaggedCount?: number;
  totalCount?: number;
  investigatingCount?: number;
}) {
  return (
    <Sidebar variant="inset" {...props}>
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" onClick={() => onNavigate('feed')}>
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
          <SidebarGroupLabel>Investigate</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton isActive={view === 'feed'} onClick={() => onNavigate('feed')}>
                  <LayoutDashboardIcon />
                  <span>Rug cases</span>
                </SidebarMenuButton>
                {flaggedCount > 0 && <SidebarMenuBadge>{flaggedCount}</SidebarMenuBadge>}
              </SidebarMenuItem>
              <SidebarMenuItem>
                <SidebarMenuButton isActive={view === 'zach'} onClick={() => onNavigate('zach')}>
                  <WaypointsIcon />
                  <span>Zach mode</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        <SidebarGroup>
          <SidebarGroupLabel>Case status</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton disabled>
                  <FlagIcon />
                  <span>Flagged</span>
                </SidebarMenuButton>
                <SidebarMenuBadge>{flaggedCount}</SidebarMenuBadge>
              </SidebarMenuItem>
              <SidebarMenuItem>
                <SidebarMenuButton disabled>
                  <SearchCheckIcon />
                  <span>Investigating</span>
                </SidebarMenuButton>
                <SidebarMenuBadge>{investigatingCount}</SidebarMenuBadge>
              </SidebarMenuItem>
              <SidebarMenuItem>
                <SidebarMenuButton disabled>
                  <FolderOpenIcon />
                  <span>All cases</span>
                </SidebarMenuButton>
                <SidebarMenuBadge>{totalCount}</SidebarMenuBadge>
              </SidebarMenuItem>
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
