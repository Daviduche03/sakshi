import { useState } from 'react';
import ChatPanel from './components/ChatPanel';
import { AppSidebar } from '@/components/app-sidebar';
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar';
import { TooltipProvider } from '@/components/ui/tooltip';

export default function App() {
  const [chatOpen, setChatOpen] = useState(true);

  return (
    <TooltipProvider>
      <SidebarProvider>
        <AppSidebar />
        <SidebarInset className="min-w-0" />
        {chatOpen && <ChatPanel contextLabel="TRACE" onClose={() => setChatOpen(false)} />}
      </SidebarProvider>
    </TooltipProvider>
  );
}
