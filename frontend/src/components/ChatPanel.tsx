import { useState } from 'react';
import { MessageSquareIcon, SendHorizonalIcon, XIcon } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Separator } from '@/components/ui/separator';

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

const SUGGESTIONS = ['Summarize this case', 'What are the top risks?', 'What does Zach mode do?'];

/**
 * Chat side panel (design phase) — UI only, no API wired yet.
 * Width matches the sidebar exactly: w-[var(--sidebar-width)].
 */
export default function ChatPanel({
  contextLabel,
  onClose,
}: {
  contextLabel: string;
  onClose: () => void;
}) {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: 'assistant',
      content: 'Ask me anything about the open case. I answer only from stored evidence — every claim links to a transaction.',
    },
  ]);
  const [draft, setDraft] = useState('');

  function send(text: string) {
    const content = text.trim();
    if (!content) return;
    setMessages((m) => [
      ...m,
      { role: 'user', content },
      { role: 'assistant', content: 'Backend chat is not wired yet — this panel is design-only for now.' },
    ]);
    setDraft('');
  }

  return (
    <aside
      aria-label="Chat panel"
      className="fixed inset-y-0 right-0 z-40 flex w-[calc(var(--sidebar-width)+4rem)] shrink-0 flex-col bg-sidebar text-sidebar-foreground lg:sticky lg:top-0 lg:h-svh"
    >
      <div className="flex items-center gap-2 px-3 py-3">
        <MessageSquareIcon className="size-4" />
        <span className="text-sm font-medium">Chat</span>
        <span className="truncate text-xs text-muted-foreground">{contextLabel}</span>
        <Button variant="ghost" size="icon-sm" className="ml-auto" onClick={onClose} aria-label="Close chat panel">
          <XIcon />
        </Button>
      </div>
      <Separator />

      <div className="flex flex-1 flex-col gap-3 overflow-y-auto p-3">
        {messages.map((m, i) => (
          <div
            key={i}
            className={
              m.role === 'user'
                ? 'ml-auto max-w-[85%] rounded-xl bg-primary px-3 py-2 text-sm text-primary-foreground'
                : 'mr-auto max-w-[85%] rounded-xl bg-muted px-3 py-2 text-sm text-foreground'
            }
          >
            {m.content}
          </div>
        ))}
      </div>

      <div className="flex flex-wrap gap-2 px-3 pb-2">
        {SUGGESTIONS.map((s) => (
          <Button key={s} variant="secondary" size="sm" className="h-9 rounded-full border-0 px-3 text-sm" onClick={() => send(s)}>
            {s}
          </Button>
        ))}
      </div>

      <Separator />
      <form
        className="flex items-center gap-2 p-3"
        onSubmit={(e) => {
          e.preventDefault();
          send(draft);
        }}
      >
        <Input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Ask about this case…"
          aria-label="Chat message"
          className="h-11 min-w-0 flex-1 rounded-full border-0 text-sm focus-visible:ring-0"
        />
        <Button type="submit" size="icon" className="size-11 shrink-0 rounded-full bg-[#38bdf8] text-[#04222f] hover:bg-[#38bdf8]/90" disabled={!draft.trim()} aria-label="Send message">
          <SendHorizonalIcon />
        </Button>
      </form>
    </aside>
  );
}
